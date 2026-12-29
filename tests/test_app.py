import os, time, tempfile
os.environ["DATA_DIR"] = tempfile.mkdtemp(); os.environ.pop("LLM_BASE_URL",None); os.environ["EMBED"]="off"; os.environ.pop("API_KEY",None)
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont
import fitz, pandas as pd
from app.main import app
from app import core
c = TestClient(app)
TEXT = "Supplier: Acme Ltd\nCustomer: Beta Co\nInvoice No: INV-7\nDate: 2026-12-01\nSubtotal: 100.00\nTax: 15.00\nTotal: 115.00\nCurrency: USD"

def run(name, data):
    i = c.post("/documents", files={"files":(name,data)}).json()[0]["id"]
    for _ in range(100):
        d = c.get(f"/documents/{i}").json()
        if d["status"] not in ("queued","processing"): return d
        time.sleep(.1)

def test_pdf_then_duplicate():
    p = fitz.open(); p.new_page().insert_text((50,50), TEXT); b = p.tobytes()
    assert run("a.pdf", b)["status"] == "completed"
    assert "Duplicate invoice" in run("b.pdf", b)["errors"]

def test_corrupt_and_retry():
    d = run("bad.pdf", b"nope")
    assert d["status"] == "failed"
    assert c.post(f"/documents/{d['id']}/retry").status_code == 200

def test_spreadsheets(tmp_path):
    p = tmp_path/"a.xlsx"; pd.DataFrame([["Invoice No","X1"],["Total",50]]).to_excel(p,index=False,header=False)
    r = core.extract(core.extract_text(str(p)))
    assert (r["invoice_number"], r["total"]) == ("X1", 50)

def test_ocr(tmp_path):
    im = Image.new("RGB",(900,200),"white")
    ImageDraw.Draw(im).text((30,60),"Invoice No: OCR-42",fill="black",font=ImageFont.load_default(size=48))
    im.save(tmp_path/"a.png")
    assert "OCR" in core.extract_text(str(tmp_path/"a.png"))

def test_validation():
    e = core.validate({"subtotal":100,"tax":10,"total":200})
    assert "Subtotal + tax does not equal total" in e and "Missing currency" in e

def test_reject_type():
    assert "error" in c.post("/documents", files={"files":("a.exe",b"x")}).json()[0]

def test_ai_extraction_merges_and_flags(monkeypatch):
    monkeypatch.setenv("LLM_BASE_URL","x")
    monkeypatch.setattr(core,"ask_llm",lambda t:{"invoice_number":"FAKE-1","total":5,"line_items":[]})
    d = core.extract("Total: 5")
    assert d["total"] == 5 and d["currency"] is None
    assert any("invoice_number" in e for e in core.ungrounded(d,"Total: 5"))

def test_cross_verification():
    r = {"invoice_number":"A1","total":10}
    assert core.compare(r,None,"Invoice,Total\nA1,10.00","x.csv")["status"] == "match"
    assert core.compare(r,None,"A1,12","x.csv")["status"] == "mismatch"
    assert core.compare(r,None,"A10,10","x.csv")["status"] == "not_found"

def test_multi_invoice_pdf():
    p = fitz.open()
    for n in ("M-1","M-2"): p.new_page().insert_text((50,50), TEXT.replace("INV-7",n))
    run("multi.pdf", p.tobytes())
    assert any(d["name"]=="multi.pdf #2" for d in c.get("/documents").json())

def test_api_correction_and_errors(monkeypatch):
    d = run("fix.csv", b"Invoice No,F-1\nTotal,9")
    assert d["status"] == "needs_review"
    good = {"invoice_number":"F-1","invoice_date":"2026-01-01","supplier_name":"S","customer_name":"C","subtotal":9,"tax":0,"total":9,"currency":"USD","line_items":[]}
    assert c.put(f"/documents/{d['id']}", json=good).json()["status"] == "completed"
    assert c.post(f"/documents/{d['id']}/retry").status_code == 409
    assert c.get("/documents/none").status_code == 404
    monkeypatch.setenv("API_KEY","k")
    assert c.get("/documents").status_code == 401

def test_line_math():
    assert any("Line 1" in e for e in core.validate({"line_items":[{"quantity":2,"unit_price":5,"amount":11}]}))

def test_llm_response_parsing(monkeypatch):
    monkeypatch.setenv("LLM_BASE_URL","http://x"); monkeypatch.setenv("LLM_MODEL","m")
    class R:
        def raise_for_status(self): pass
        def json(self): return {"choices":[{"message":{"content":'```json\n{"total": 3}\n```'}}]}
    monkeypatch.setattr(core.httpx,"post",lambda *a,**k:R())
    assert core.extract("Total 3")["total"] == 3

def test_multipage_tiff(tmp_path):
    pages = []
    for word in ("ALPHA","BRAVO"):
        im = Image.new("RGB",(800,200),"white"); ImageDraw.Draw(im).text((30,60),word,fill="black",font=ImageFont.load_default(size=60)); pages.append(im)
    pages[0].save(tmp_path/"a.tiff", save_all=True, append_images=pages[1:])
    t = core.extract_text(str(tmp_path/"a.tiff"))
    assert "ALPHA" in t and "BRAVO" in t

def test_settings_never_leak_key():
    from app.main import q
    try:
        c.put("/settings", json={"base_url":"http://a","model":"m","api_key":"secret"})
        assert "secret" not in c.get("/settings").text
        assert c.put("/settings", json={"base_url":"http://b","model":"m"}).json()["has_key"] is False
        assert c.put("/settings", json={"base_url":"ftp://x"}).status_code == 422
    finally:
        q("DELETE FROM settings")
        for k in ("LLM_BASE_URL","LLM_MODEL","LLM_API_KEY"): os.environ.pop(k,None)

def test_bangla_receipt():
    r = core.regex_extract("ক্যাশ মেমো\nবিক্রেতা: করিম স্টোর\nতারিখ: ০১/১২/২০২৬\nমোট: ৫০০ টাকা")
    assert (r["document_type"], r["total"], r["currency"]) == ("receipt", 500, "BDT")
    assert core.validate(r) == []

def test_bangla_ocr(tmp_path):
    f = ImageFont.truetype("/usr/share/fonts/truetype/lohit-bengali/Lohit-Bengali.ttf", 44)
    im = Image.new("RGB",(900,300),"white")
    ImageDraw.Draw(im).multiline_text((40,40),"ক্যাশ মেমো\nমোট: ৫০০ টাকা",fill="black",font=f,spacing=30)
    im.save(tmp_path/"b.png")
    t = core.extract_text(str(tmp_path/"b.png"))
    assert "500" in t and "মোট" in t

def test_discount_receipt_duplicate_and_dates():
    r = {"document_type":"receipt","supplier_name":"S","invoice_date":"01/12/2026","total":105,"subtotal":100,"tax":10,"discount":10,"shipping":5,"currency":"BDT"}
    assert core.validate(r) == []
    assert "Duplicate invoice" in core.validate(r, [{**r,"invoice_date":"2026-12-01"}])

def test_cross_check_columns_and_auto():
    sheet = "Invoice No,Date,Supplier,Tax,Total\nZ9,2026-12-01,Acme Ltd,15,115"
    r = {"invoice_number":"Z9","invoice_date":"01/12/2026","supplier_name":"Acme Ltd","tax":10,"total":115}
    assert core.compare(r,None,sheet,"r.csv")["mismatches"] == ["tax"]
    a = run("z9.csv", b"Invoice No,Z9\nTotal,200")
    run("reg.csv", sheet.encode())
    assert c.get(f"/documents/{a['id']}").json()["cross_checks"][0]["status"] == "mismatch"
