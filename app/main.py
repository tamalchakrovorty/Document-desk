import os, json, uuid, sqlite3, secrets
import numpy as np
from contextlib import asynccontextmanager
from concurrent.futures import ThreadPoolExecutor
from fastapi import FastAPI, UploadFile, HTTPException, Depends, Header, Body
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from . import core

DATA = os.getenv("DATA_DIR","data"); os.makedirs(DATA, exist_ok=True)
ALLOWED = {"pdf","jpg","jpeg","png","tif","tiff","xlsx","xls","csv"}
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

def check(i, result, text=None, notes=()):
    others = [json.loads(r["result"]) for r in q("SELECT result FROM docs WHERE id!=? AND result IS NOT NULL", i)]
    errors = core.validate(result, others)
    if text and os.getenv("LLM_BASE_URL"): errors += core.ungrounded(result, text)
    if text and core.LOW in text: errors.append("Scan quality is low, check the values against the original")
    errors += list(notes)
    status = "needs_review" if errors else "completed"
    q("UPDATE docs SET status=?,result=?,errors=? WHERE id=?", status, json.dumps(result), json.dumps(errors), i)
    log(i, status)

def process(i):
    try:
        apply_settings()
        q("UPDATE docs SET status='processing' WHERE id=?", i)
        d = q("SELECT * FROM docs WHERE id=?", i)[0]
        text = d["text"]
        if not text:
            text, *rest = core.split_invoices(core.extract_text(d["path"]))
            q("UPDATE docs SET text=? WHERE id=?", text, i)
            for n, part in enumerate(rest, 2):
                child = uuid.uuid4().hex
                q("INSERT INTO docs(id,name,path,status,text) VALUES(?,?,?,'queued',?)", child, f"{d['name']} #{n}", d["path"], part)
                log(child, "split from "+i); enqueue(child)
        d = q("SELECT * FROM docs WHERE id=?", i)[0]
        single = len(q("SELECT id FROM docs WHERE path=?", d["path"])) == 1
        scan = d["path"].rsplit(".",1)[-1] in ("pdf","jpg","jpeg","png","tif","tiff")
        # poor OCR (including most handwriting): let a vision model read the pages
        if core.LOW in text and scan and single and os.getenv("LLM_BASE_URL") and os.getenv("LLM_VISION") == "on":
            result = core.merge([core.ask_llm("", core.page_images(d["path"]))])
            check(i, result, None, ["Read from the image by AI, verify against the original"])
        else:
            check(i, core.extract(text), text)
        try:
            vecs = core.embed(text)
            q("DELETE FROM vectors WHERE doc_id=?", i)
            for v in vecs or []: q("INSERT INTO vectors VALUES(?,?)", i, json.dumps(v))
        except Exception:
            log(i, "semantic indexing failed")
    except Exception as e:
        q("UPDATE docs SET status='failed',errors=? WHERE id=?", json.dumps([str(e)[:200]]), i)
        log(i, "failed")

def auth(x_api_key: str = Header("")):
    k = os.getenv("API_KEY")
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
    inv = str((d["result"] or {}).get("invoice_number") or "").lower()
    if inv:  # computed on read, so upload order does not matter
        for o in q("SELECT id,name,text,result FROM docs WHERE id!=? AND lower(text) LIKE ?", i, f"%{inv}%"):
            other = json.loads(o["result"] or "null")
            sheet = o["name"].lower().endswith(("csv","xlsx","xls"))
            if sheet or core.norm("invoice_number",(other or {}).get("invoice_number")) == inv:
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
        data = f.file.read(50*1024*1024+1)
        if ext not in ALLOWED or len(data) > 50*1024*1024:
            out.append({"name":name,"error":"Unsupported type or over 50 MB"}); continue
        i = uuid.uuid4().hex; path = f"{DATA}/{i}.{ext}"
        with open(path,"wb") as h: h.write(data)
        q("INSERT INTO docs(id,name,path,status) VALUES(?,?,?,'queued')", i, name, path)
        log(i,"uploaded"); enqueue(i)
        out.append({"id":i,"name":name})
    return out

@app.get("/settings", dependencies=api)
def read_settings():
    apply_settings()
    return {"base_url":os.getenv("LLM_BASE_URL",""),"model":os.getenv("LLM_MODEL",""),"has_key":bool(os.getenv("LLM_API_KEY")),"vision":os.getenv("LLM_VISION")=="on"}

@app.put("/settings", dependencies=api)
def save_settings(body: dict = Body(...)):
    apply_settings()
    url, model, key = (str(body.get(k) or "").strip() for k in ("base_url","model","api_key"))
    if url and (not url.startswith(("http://","https://")) or not model):
        raise HTTPException(422, "Enter a full http(s) URL and a model name")
    # never send a stored key to a different server
    if not key and url == os.getenv("LLM_BASE_URL",""): key = os.getenv("LLM_API_KEY","")
    for k, v in zip(KEYS, (url, model, key, "on" if body.get("vision") else "")):
        q("INSERT INTO settings VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", k, v)
    return read_settings()

@app.post("/settings/test", dependencies=api)
def test_settings():
    apply_settings()
    if not os.getenv("LLM_BASE_URL"): raise HTTPException(409, "No AI provider is set")
    try: core.ask_llm("Invoice No: TEST-1\nTotal: 1")
    except Exception as e: raise HTTPException(502, f"Connection failed: {str(e)[:160]}")
    return {"ok":True}

@app.get("/documents", dependencies=api)
def search(search: str = ""):
    like = f"%{search}%"
    return q("SELECT id,name,status,created FROM docs WHERE lower(name) LIKE lower(?) OR lower(text) LIKE lower(?) OR lower(result) LIKE lower(?) ORDER BY created DESC LIMIT 100", like, like, like)

@app.get("/semantic", dependencies=api)
def semantic(query: str):
    try: qv = core.embed(query)
    except Exception: qv = None
    if not qv: raise HTTPException(503, "Semantic search model unavailable")
    a = np.array(qv[0]); best = {}
    for r in q("SELECT * FROM vectors"):
        b = np.array(json.loads(r["v"]))
        sc = float(a@b/(np.linalg.norm(a)*np.linalg.norm(b)+1e-9))
        best[r["doc_id"]] = max(sc, best.get(r["doc_id"], -1))
    top = sorted(best, key=best.get, reverse=True)[:10]
    return [{**q("SELECT id,name,status,created FROM docs WHERE id=?", i)[0], "score":round(best[i],3)} for i in top]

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
    get(i); log(i,"corrected"); check(i, result); return get(i)

@app.post("/documents/{i}/retry", dependencies=api)
def retry(i: str):
    if get(i)["status"] != "failed": raise HTTPException(409, "Only failed jobs can be retried")
    q("UPDATE docs SET status='queued' WHERE id=?", i); enqueue(i); return {"ok":True}

