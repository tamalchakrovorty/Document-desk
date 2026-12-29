import os, json, uuid, sqlite3, secrets, time
import httpx
import numpy as np
from contextlib import asynccontextmanager
from concurrent.futures import ThreadPoolExecutor
from fastapi import FastAPI, UploadFile, HTTPException, Depends, Header, Body, Request
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from . import core, doctypes

DATA = os.getenv("DATA_DIR","data"); os.makedirs(DATA, exist_ok=True)
ALLOWED = set(doctypes.ALL_EXTENSIONS) | {"pdf","jpg","jpeg","png","tif","tiff","webp","xlsx","xls","csv"}
MAX_MB = int(os.getenv("MAX_UPLOAD_MB", "200"))
pool = ThreadPoolExecutor(1)  # one worker keeps duplicate checks consistent

def q(sql, *args):
    url = os.getenv("DATABASE_URL")
    if url:
        import psycopg
        from psycopg.rows import dict_row
        with psycopg.connect(url, row_factory=dict_row) as c:
            cur = c.execute(sql.replace("?", "%s"), args)
            return cur.fetchall() if cur.description else []
    c = sqlite3.connect(f"{DATA}/app.db", timeout=30); c.row_factory = sqlite3.Row
    with c:
        rows = [dict(r) for r in c.execute(sql, args)]
    c.close()
    return rows

def enqueue(i):
    url = os.getenv("REDIS_URL")
    if not url: return pool.submit(process, i)
    from redis import Redis
    from rq import Queue
    Queue(connection=Redis.from_url(url)).enqueue("app.main.process", i, job_timeout=7200)

q("CREATE TABLE IF NOT EXISTS docs(id TEXT PRIMARY KEY,name TEXT,path TEXT,status TEXT,text TEXT,result TEXT,errors TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP)")
q("CREATE TABLE IF NOT EXISTS history(doc_id TEXT,event TEXT,at TEXT DEFAULT CURRENT_TIMESTAMP)")

q("CREATE TABLE IF NOT EXISTS vectors(doc_id TEXT,v TEXT)")

q("CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY,v TEXT)")
KEYS = ("LLM_BASE_URL","LLM_MODEL","LLM_API_KEY","LLM_VISION")

def apply_settings():
    """UI settings override environment variables; API and worker both read them."""
    for r in q("SELECT k,v FROM settings"):
        if r["v"]: os.environ[r["k"]] = r["v"]
        else: os.environ.pop(r["k"], None)

def log(i, e): q("INSERT INTO history(doc_id,event) VALUES(?,?)", i, e)

def add_dkey():
    """Indexed duplicate key, so a check no longer loads every earlier result. Fills old rows once."""
    try: q("SELECT dkey FROM docs LIMIT 1")
    except Exception:
        try: q("ALTER TABLE docs ADD COLUMN dkey TEXT")
        except Exception: pass  # the API and a worker can start at the same time
        for r in q("SELECT id,result FROM docs WHERE result IS NOT NULL"):
            q("UPDATE docs SET dkey=? WHERE id=?", core.dup_key(json.loads(r["result"]) or {}), r["id"])
    q("CREATE INDEX IF NOT EXISTS docs_dkey ON docs(dkey)")

add_dkey()

def check(i, result, text=None, notes=()):
    notes = list(notes)
    if result.pop("type_guessed", False):
        notes.append("AI could not identify the type, so it was guessed from keywords")
    if result.get("document_type") == "other":
        notes.append("Unknown document type, choose the right one")
    dkey = core.dup_key(result)
    others = [json.loads(r["result"]) for r in q("SELECT result FROM docs WHERE dkey=? AND id!=? AND result IS NOT NULL", dkey, i)] if dkey else []
    errors = core.validate(result, others)
    if text and os.getenv("LLM_BASE_URL"): errors += core.ungrounded(result, text)
    if text and core.LOW in text: errors.append("Scan quality is low, check the values against the original")
    errors += notes
    status = "needs_review" if errors else "completed"
    q("UPDATE docs SET status=?,result=?,errors=?,dkey=? WHERE id=?", status, json.dumps(result), json.dumps(errors), dkey, i)
    log(i, status)

def process(i):
    try:
        apply_settings()
        q("UPDATE docs SET status='processing' WHERE id=?", i)
        d = q("SELECT * FROM docs WHERE id=?", i)[0]
        text = d["text"]
        if not text:
            raw = core.extract_text(d["path"])
            kind = core.detect_type(raw, d["name"])
            if kind in ("invoice", "receipt"):
                text, *rest = core.split_invoices(raw)
            else:
                text, rest = raw, []
            q("UPDATE docs SET text=? WHERE id=?", text, i)
            # on reprocess, reuse the earlier split records instead of adding copies
            old = {r["name"]: r["id"] for r in q("SELECT id,name FROM docs WHERE path=? AND id!=?", d["path"], i)}
            for n, part in enumerate(rest, 2):
                name = f"{d['name']} #{n}"
                child = old.pop(name, None)
                if child:
                    q("UPDATE docs SET status='queued',text=?,result=NULL,errors=NULL,dkey=NULL WHERE id=?", part, child)
                else:
                    child = uuid.uuid4().hex
                    q("INSERT INTO docs(id,name,path,status,text) VALUES(?,?,?,'queued',?)", child, name, d["path"], part)
                    log(child, "split from "+i)
                enqueue(child)
            for stale in old.values():
                for table, column in (("docs","id"), ("history","doc_id"), ("vectors","doc_id")):
                    q(f"DELETE FROM {table} WHERE {column}=?", stale)
        d = q("SELECT * FROM docs WHERE id=?", i)[0]
        single = len(q("SELECT id FROM docs WHERE path=?", d["path"])) == 1
        scan = d["path"].rsplit(".",1)[-1] in ("pdf","jpg","jpeg","png","tif","tiff","webp")
        # poor OCR (including most handwriting): let a vision model read the pages
        imgs = []
        # tables in bank statements are lost in OCR text, so read those from the image too
        wanted = core.LOW in text or core.detect_type(text, d["name"]) == "bank_statement"
        if wanted and scan and single and os.getenv("LLM_BASE_URL") and os.getenv("LLM_VISION") == "on":
            try: imgs = core.page_images(d["path"])
            except ValueError: log(i, "too many pages to read as images, used text")
        if imgs:
            tid = core.classify("", imgs) or core.detect_type(text, d["name"])
            result = core.merge([core.ask_llm("", imgs, type_id=tid)], tid)
            check(i, result, None, ["Read from the image by AI, verify against the original"])
        else:
            check(i, core.extract(text, d["name"]), text)
        try:
            vecs = core.embed(text)
            q("DELETE FROM vectors WHERE doc_id=?", i)
            for v in vecs or []: q("INSERT INTO vectors VALUES(?,?)", i, json.dumps(v))
        except Exception:
            log(i, "semantic indexing failed")
    except Exception as e:
        err = str(e)[:200]
        try:
            if isinstance(e, httpx.HTTPStatusError) and e.response is not None:
                g = _guide(e.response.status_code, e.response.text)
                _mark_ai_failure(g)
                err = (g["message"] + " " + g["instruction"]).strip()[:300]
            elif isinstance(e, httpx.HTTPError) and os.getenv("LLM_BASE_URL"):
                g = _network_guide(os.getenv("LLM_BASE_URL",""), e)
                _mark_ai_failure(g)
                err = (g["message"] + " " + g["instruction"]).strip()[:300]
        except Exception:
            pass
        q("UPDATE docs SET status='failed',errors=? WHERE id=?", json.dumps([err]), i)
        log(i, "failed")

def auth(request: Request, x_api_key: str = Header("")):
    k = os.getenv("API_KEY")
    local = request.client and request.client.host in ("127.0.0.1", "::1")
    if not k and not local and os.getenv("ALLOW_NO_AUTH") != "1":
        raise HTTPException(401, "Set API_KEY on the server to use it from another computer")
    if k and not secrets.compare_digest(x_api_key.encode(), k.encode()):
        raise HTTPException(401, "Wrong API key")

@asynccontextmanager
async def lifespan(app):
    if not os.getenv("REDIS_URL"):  # Redis keeps its own queue
        for r in q("SELECT id FROM docs WHERE status IN ('queued','processing')"): enqueue(r["id"])
    yield

app = FastAPI(title="Document Intelligence", lifespan=lifespan)
api = [Depends(auth)]

def get(i):
    r = q("SELECT * FROM docs WHERE id=?", i)
    if not r: raise HTTPException(404, "Not found")
    d = r[0]; d.pop("path")
    d["result"] = json.loads(d["result"] or "null"); d["errors"] = json.loads(d["errors"] or "[]")
    d["history"] = q("SELECT event,at FROM history WHERE doc_id=?", i)
    d["cross_checks"] = []
    res = d["result"] or {}
    tid = res.get("document_type") if res.get("document_type") in doctypes.TYPES else "invoice"
    sch = core.schema(tid)
    ident_key = sch.get("identifier") or "invoice_number"
    inv = str(res.get(ident_key) or res.get("invoice_number") or res.get("reference_number") or "").lower()
    if inv:  # computed on read, so upload order does not matter
        for o in q("SELECT id,name,text,result FROM docs WHERE id!=? AND (lower(text) LIKE ? OR lower(coalesce(result,'')) LIKE ?)", i, f"%{inv}%", f"%{inv}%"):
            other = json.loads(o["result"] or "null")
            period = core.PERIOD.get(tid)
            if period and other and core.norm(period, other.get(period)) != core.norm(period, res.get(period)):
                continue  # a different month or year is not the same document
            sheet = o["name"].lower().endswith(("csv","xlsx","xls","ods"))
            if sheet or core.norm(ident_key, (other or {}).get(ident_key)) == inv:
                out = core.compare(d["result"], other, o["text"], o["name"])
                if out["status"] != "not_found": d["cross_checks"].append({"name":o["name"],**out})
    return d

app.mount("/assets", StaticFiles(directory="static/assets"), name="assets")

@app.get("/")
def home(): return FileResponse("static/index.html")

@app.post("/documents", dependencies=api)
def upload(files: list[UploadFile]):
    out = []
    for f in files:
        name = os.path.basename(f.filename or "file"); ext = name.rsplit(".",1)[-1].lower()
        if ext not in ALLOWED:
            out.append({"name":name,"error":"Unsupported type"}); continue
        i = uuid.uuid4().hex; path = f"{DATA}/{i}.{ext}"
        size, limit = 0, MAX_MB*1024*1024
        with open(path,"wb") as h:
            while size <= limit and (chunk := f.file.read(1024*1024)):
                size += len(chunk); h.write(chunk)
        if size > limit:
            os.remove(path)
            out.append({"name":name,"error":f"Over {MAX_MB} MB"}); continue
        q("INSERT INTO docs(id,name,path,status) VALUES(?,?,?,'queued')", i, name, path)
        log(i,"uploaded"); enqueue(i)
        out.append({"id":i,"name":name})
    return out

HEALTH_KEY = "_ai_health"
DASHBOARD = "https://tokenharbor.ai/dashboard"
UNVERIFIED = {
    "status":"unverified", "message":"Connection hasn't been tested yet",
    "instruction":"Click “Test & save” to verify your AI provider.",
    "action_label":"", "action_url":"", "at":None,
}

def _guide(status, text):
    """Turn a provider error response into message + actionable instruction (+ optional link)."""
    try:
        j = json.loads(text)
        e = j.get("error") or j.get("detail") or j.get("message")
        msg = e.get("message") if isinstance(e, dict) else e
        code = str(e.get("code") or "") if isinstance(e, dict) else ""
        typ = str(e.get("type") or "") if isinstance(e, dict) else ""
    except Exception:
        msg, code, typ = text, "", ""
    msg = str(msg or "")[:240]
    low = (msg + " " + code + " " + typ).lower()
    if status == 401:
        return {"message":"API key is invalid or expired","instruction":"Update your API key in Settings → Change API key, then test again.","action_label":"","action_url":""}
    if status == 404:
        return {"message":"Model not found. Use the exact model ID from the list.","instruction":"Click “Reload models from provider” and pick a valid model ID.","action_label":"","action_url":""}
    if status == 429:
        return {"message":"Rate limited by the provider. Try again shortly.","instruction":"Wait a moment, then click “Test & save” again.","action_label":"","action_url":""}
    if "free-model data sharing" in low or "free_models_disabled" in low:
        return {"message":msg or "Free-model data sharing isn't enabled for this account.","instruction":"Confirm free-model data sharing in your dashboard, then test again — or switch to a paid model ID.","action_label":"Open TokenHarbor dashboard","action_url":DASHBOARD}
    if status == 402 or "balance_zero" in low or "no active plan" in low:
        return {"message":msg or "The provider account has no balance or active plan.","instruction":"Add credit or a Pass, or switch to a free model ID (ending in :free).","action_label":"Open TokenHarbor dashboard","action_url":DASHBOARD}
    m = msg or (f"Provider error {status}" if status >= 400 else "Provider error")
    return {"message":m,"instruction":"Check the provider settings and retry the connection test.","action_label":"","action_url":""}

def _network_guide(url, err=""):
    return {"message":f"Could not reach {url}: {str(err)[:120]}","instruction":"Check the API address and your internet connection, then test again.","action_label":"","action_url":""}

def _get_health(url, model):
    if not url: return None
    rows = q("SELECT v FROM settings WHERE k=?", HEALTH_KEY)
    h = None
    if rows and rows[0]["v"]:
        try: h = json.loads(rows[0]["v"])
        except Exception: h = None
    if not isinstance(h, dict) or h.get("status") not in ("ok","error"):
        return dict(UNVERIFIED)
    # a stored result for a different provider/model no longer applies
    if h.get("base_url") != url or h.get("model") != model:
        return dict(UNVERIFIED)
    out = {"status":h["status"],"message":h.get("message",""),"instruction":h.get("instruction",""),
           "action_label":h.get("action_label",""),"action_url":h.get("action_url",""),"at":h.get("at")}
    if out["status"] == "error" and not out["instruction"]:
        # backfill guidance for errors stored before instructions were recorded
        g = _guide(0, out["message"])
        out.update({k: g[k] for k in ("instruction","action_label","action_url")})
    return out

def _set_health(status, url, model, guide=None, message=""):
    g = guide or {}
    q("INSERT INTO settings VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", HEALTH_KEY, json.dumps({
        "status":status, "message":str(g.get("message", message) or "")[:240],
        "instruction":str(g.get("instruction","") or "")[:300],
        "action_label":str(g.get("action_label","") or "")[:80],
        "action_url":str(g.get("action_url","") or "")[:300],
        "at":time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "base_url":url, "model":model}))

def _clear_health():
    q("DELETE FROM settings WHERE k=?", HEALTH_KEY)

def _mark_ai_failure(guide):
    """Record an AI failure that happened outside the settings dialog (e.g. during extraction)."""
    url, model, _ = _saved_cfg()
    if url and model:
        _set_health("error", url, model, guide)

def _saved_cfg():
    apply_settings()
    return os.getenv("LLM_BASE_URL","").strip().rstrip("/"), os.getenv("LLM_MODEL","").strip(), os.getenv("LLM_API_KEY","")

def _matches_saved(url=None, model=None, key=None):
    s_url, s_model, s_key = _saved_cfg()
    if not s_url: return False
    if url is not None and url != s_url: return False
    if model is not None and model != s_model: return False
    if key is not None and (key or "") != s_key: return False
    return True

@app.get("/settings", dependencies=api)
def read_settings():
    apply_settings()
    url = os.getenv("LLM_BASE_URL","").strip().rstrip("/")
    model = os.getenv("LLM_MODEL","").strip()
    return {"base_url":url,"model":model,"has_key":bool(os.getenv("LLM_API_KEY")),"vision":os.getenv("LLM_VISION")=="on","health":_get_health(url,model)}

@app.put("/settings", dependencies=api)
def save_settings(body: dict = Body(...)):
    old_url, old_model, old_key = _saved_cfg()
    url, model, key = (str(body.get(k) or "").strip() for k in ("base_url","model","api_key"))
    url = url.rstrip("/")
    if url and (not url.startswith(("http://","https://")) or not model):
        raise HTTPException(422, "Enter a full http(s) URL and a model name")
    # never send a stored key to a different server
    if not key and url == old_url: key = old_key
    for k, v in zip(KEYS, (url, model, key, "on" if body.get("vision") else "")):
        q("INSERT INTO settings VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", k, v)
    if not url:
        _clear_health()
    elif body.get("tested"):
        _set_health("ok", url, model)
    elif (url, model, key) != (old_url, old_model, old_key):
        _set_health("unverified", url, model)
    return read_settings()

def _candidate(body):
    """Effective URL/model/key: request body overrides saved settings (empty key reuses the stored key for the same server)."""
    apply_settings()
    b = body or {}
    url = str(b.get("base_url") or os.getenv("LLM_BASE_URL","")).strip().rstrip("/")
    model = str(b.get("model") or os.getenv("LLM_MODEL","")).strip()
    key = str(b.get("api_key") or "").strip()
    if not key and url == os.getenv("LLM_BASE_URL","").strip().rstrip("/"): key = os.getenv("LLM_API_KEY","")
    return url, model, key

def _explain(status, text):
    try:
        j = json.loads(text)
        e = j.get("error") or j.get("detail") or j.get("message")
        msg = e.get("message") if isinstance(e, dict) else e
    except Exception:
        msg = text
    msg = str(msg or "")[:240]
    if status == 401: return "API key is invalid or expired"
    if status == 404: return "Model not found. Use the exact model ID from the list."
    if status == 429: return "Rate limited by the provider. Try again shortly."
    if msg: return msg  # providers like TokenHarbor explain 402/403 (balance, free-model opt-in) here
    if status == 403: return "This API key is not allowed to use that model"
    if status == 402: return "The provider account has no balance or active plan"
    return f"Provider error {status}"

def _check(resp):
    if resp.status_code >= 400:
        raise HTTPException(502, _explain(resp.status_code, resp.text))
    try: return resp.json()
    except Exception:
        raise HTTPException(502, "Provider returned a response that is not JSON")

@app.post("/settings/test", dependencies=api)
def test_settings(body: dict = Body(None)):
    url, model, key = _candidate(body)
    if not url: raise HTTPException(409, "No AI provider is set")
    if not model: raise HTTPException(422, "Enter a model name")
    matches = _matches_saved(url, model, key)
    def fail(guide):
        if matches: _set_health("error", url, model, guide)
        raise HTTPException(502, guide["message"])
    try:
        r = httpx.post(url+"/chat/completions", timeout=60,
            headers={"Authorization":"Bearer "+(key or "local")},
            json={"model":model,"messages":[{"role":"user","content":"Reply with only OK"}]})
    except httpx.HTTPError as e:
        fail(_network_guide(url, e))
    if r.status_code >= 400:
        fail(_guide(r.status_code, r.text))
    try: r.json()
    except Exception:
        fail({"message":"Provider returned a response that is not JSON","instruction":"Check that the API address points to an OpenAI-compatible endpoint.","action_label":"","action_url":""})
    if matches: _set_health("ok", url, model)
    return {"ok":True,"model":model}

@app.post("/settings/models", dependencies=api)
def list_models(body: dict = Body(None)):
    url, _, key = _candidate(body)
    if not url: raise HTTPException(409, "No AI provider is set")
    saved_model = _saved_cfg()[1]
    matches = _matches_saved(url, None, key)
    def fail(guide):
        if matches: _set_health("error", url, saved_model, guide)
        raise HTTPException(502, guide["message"])
    try:
        r = httpx.get(url+"/models", timeout=30, headers={"Authorization":"Bearer "+(key or "local")})
    except httpx.HTTPError as e:
        fail(_network_guide(url, e))
    if r.status_code >= 400:
        fail(_guide(r.status_code, r.text))
    try: j = r.json()
    except Exception:
        fail({"message":"Provider returned a response that is not JSON","instruction":"Check that the API address points to an OpenAI-compatible endpoint.","action_label":"","action_url":""})
    data = j.get("data") if isinstance(j, dict) else j
    if not isinstance(data, list):
        fail({"message":"This provider did not return a model list","instruction":"Check that the API address points to an OpenAI-compatible endpoint.","action_label":"","action_url":""})
    models = sorted({str(m.get("id") if isinstance(m, dict) else m) for m in data if m}, key=lambda m: (not m.endswith(":free"), m))
    if not models:
        fail({"message":"This provider returned no models","instruction":"Check the API key and provider account, then reload models.","action_label":"","action_url":""})
    return {"models":models}

@app.get("/doctypes", dependencies=api)
def doctype_schema():
    return doctypes.public_schema()

@app.get("/export", dependencies=api)
def export_data(format: str = "json", category: str = "", document_type: str = "", ids: str = ""):
    """Export documents (extracted data + errors) as JSON, CSV or Excel, optionally filtered."""
    fmt = (format or "json").lower()
    if fmt not in ("json", "csv", "xlsx"):
        raise HTTPException(422, "Format must be json, csv or xlsx")
    rows = q("SELECT id,name,status,created,result,errors FROM docs ORDER BY created, id")
    id_set = {x.strip() for x in ids.split(",") if x.strip()} if ids else None
    records, flat = [], []
    for d in rows:
        res = json.loads(d["result"] or "{}") or {}
        doc_type = res.get("document_type", "")
        doc_cat = res.get("category", "") or doctypes.TYPES.get(doc_type, {}).get("category", "")
        if id_set is not None and d["id"] not in id_set: continue
        if category and doc_cat != category: continue
        if document_type and doc_type != document_type: continue
        errs = json.loads(d["errors"] or "[]")
        records.append({
            "name": d["name"], "status": d["status"], "created": d["created"],
            "category": doc_cat, "document_type": doc_type,
            "errors": errs, "data": res,
        })
        row = {"name": d["name"], "status": d["status"], "category": doc_cat,
               "document_type": doc_type, "created": d["created"]}
        for k, v in res.items():
            if k in ("category", "document_type"): continue
            row[k] = json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else v
        row["errors"] = "; ".join(errs)
        flat.append(row)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    filename = f"document-desk-export-{stamp}"
    if fmt == "json":
        body = json.dumps(records, indent=2, ensure_ascii=False).encode("utf-8")
        media = "application/json"
    elif fmt == "csv":
        import csv, io
        first = ["name", "status", "category", "document_type", "created"]
        keys = []
        for row in flat:
            for k in row:
                if k not in first and k != "errors" and k not in keys:
                    keys.append(k)
        cols = first + keys + ["errors"]
        buf = io.StringIO()
        w = csv.DictWriter(buf, fieldnames=cols, extrasaction="ignore")
        w.writeheader(); w.writerows(flat)
        body = buf.getvalue().encode("utf-8-sig")
        media = "text/csv"
    else:
        import io, pandas as pd
        first = ["name", "status", "category", "document_type", "created"]
        keys = []
        for row in flat:
            for k in row:
                if k not in first and k != "errors" and k not in keys:
                    keys.append(k)
        cols = first + keys + ["errors"]
        buf = io.BytesIO()
        pd.DataFrame(flat, columns=cols).to_excel(buf, index=False, sheet_name="Documents", engine="openpyxl")
        body = buf.getvalue()
        media = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    return Response(content=body, media_type=media,
                    headers={"Content-Disposition": f'attachment; filename="{filename}.{fmt}"'})

def _doc_type_meta(result_json):
    res = json.loads(result_json or "{}") or {}
    dtype = res.get("document_type") or ""
    cat = res.get("category") or doctypes.TYPES.get(dtype, {}).get("category", "")
    return dtype, cat

@app.get("/documents", dependencies=api)
def search(search: str = "", document_type: str = "", category: str = "", limit: int = 100, offset: int = 0):
    like = f"%{search}%"
    rows = q("SELECT id,name,status,created,result FROM docs WHERE lower(name) LIKE lower(?) OR lower(text) LIKE lower(?) OR lower(result) LIKE lower(?) ORDER BY created DESC, id", like, like, like)
    out = []
    for r in rows:
        dtype, cat = _doc_type_meta(r["result"])
        if document_type and dtype != document_type: continue
        if category and cat != category: continue
        out.append({"id": r["id"], "name": r["name"], "status": r["status"], "created": r["created"],
                    "document_type": dtype, "category": cat})
    start = max(0, offset)
    return out[start:start + max(1, min(limit, 5000))]

@app.get("/semantic", dependencies=api)
def semantic(query: str, document_type: str = "", category: str = ""):
    try: qv = core.embed(query)
    except Exception: qv = None
    if not qv: raise HTTPException(503, "Semantic search model unavailable")
    a = np.array(qv[0]); best = {}
    for r in q("SELECT * FROM vectors"):
        b = np.array(json.loads(r["v"]))
        sc = float(a@b/(np.linalg.norm(a)*np.linalg.norm(b)+1e-9))
        best[r["doc_id"]] = max(sc, best.get(r["doc_id"], -1))
    top = sorted(best, key=best.get, reverse=True)
    out = []
    for i in top:
        rows = q("SELECT id,name,status,created,result FROM docs WHERE id=?", i)
        if not rows: continue
        d = rows[0]
        dtype, cat = _doc_type_meta(d["result"])
        if document_type and dtype != document_type: continue
        if category and cat != category: continue
        out.append({"id": d["id"], "name": d["name"], "status": d["status"], "created": d["created"],
                    "document_type": dtype, "category": cat, "score": round(best[i], 3)})
        if len(out) >= 10: break
    return out

@app.get("/compare", dependencies=api)
def compare(a: str, b: str):
    x, y = get(a), get(b)
    if not x["result"] or not y["text"]: raise HTTPException(409, "Both documents must be processed")
    out = core.compare(x["result"], y["result"], y["text"], y["name"])
    log(a, f"compared with {y['name']}: {out['status']}")
    return out

@app.get("/documents/{i}/file", dependencies=api)
def original(i: str):
    r = q("SELECT path FROM docs WHERE id=?", i)
    if not r: raise HTTPException(404, "Not found")
    return FileResponse(r[0]["path"])

@app.get("/documents/{i}", dependencies=api)
def detail(i: str): return get(i)

@app.put("/documents/{i}", dependencies=api)
def correct(i: str, result: dict = Body(...)):
    get(i); result.pop("unread_rows", None)  # the person has reviewed the rows
    log(i,"corrected"); check(i, result); return get(i)

@app.post("/documents/{i}/retry", dependencies=api)
def retry(i: str):
    if get(i)["status"] != "failed": raise HTTPException(409, "Only failed jobs can be retried")
    q("UPDATE docs SET status='queued' WHERE id=?", i); enqueue(i); return {"ok":True}

@app.post("/documents/{i}/reprocess", dependencies=api)
def reprocess(i: str):
    get(i)
    if q("SELECT 1 AS x FROM history WHERE doc_id=? AND event LIKE ?", i, "split from%"):
        q("UPDATE docs SET status='queued', result=NULL, errors=NULL, dkey=NULL WHERE id=?", i)  # keep its own pages
    else:
        q("UPDATE docs SET status='queued', text=NULL, result=NULL, errors=NULL, dkey=NULL WHERE id=?", i)
    log(i, "reprocess requested"); enqueue(i)
    return {"ok":True}

