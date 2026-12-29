import os, time, tempfile
os.environ["DATA_DIR"] = tempfile.mkdtemp(); os.environ.pop("LLM_BASE_URL",None); os.environ["EMBED"]="off"; os.environ.pop("API_KEY",None); os.environ["ALLOW_NO_AUTH"]="1"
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
    d = core.extract("Invoice\nTotal: 5")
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
    assert core.extract("Invoice\nTotal 3")["total"] == 3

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

def test_taxonomy_and_formats(tmp_path):
    import zipfile, json as _json
    from app import doctypes
    assert len(doctypes.CATEGORIES) == 7
    assert {"invoice","contract","sop","offer_letter","dataset","bank_statement"} <= set(doctypes.TYPES)
    r = core.regex_extract("CONTRACT AGREEMENT\nContract No: C-9\nDate: 2026-01-02\nParty A: A Ltd\nParty B: B Ltd")
    assert r["document_type"] == "contract" and r["contract_number"] == "C-9"
    # DOCX
    dp = tmp_path/"c.docx"
    with zipfile.ZipFile(dp, "w") as z:
        z.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>SOP Procedure</w:t></w:r></w:p><w:p><w:r><w:t>SOP No: SOP-3</w:t></w:r></w:p></w:body></w:document>')
    assert "SOP No: SOP-3" in core.extract_text(str(dp))
    assert core.extract(core.extract_text(str(dp)))["document_type"] == "sop"
    # JSON
    jp = tmp_path/"d.json"; jp.write_text(_json.dumps({"title": "Sales Dataset"}))
    assert "Sales Dataset" in core.extract_text(str(jp))
    # PPTX
    pp = tmp_path/"deck.pptx"
    with zipfile.ZipFile(pp, "w") as z:
        z.writestr("ppt/slides/slide1.xml", '<p:sld xmlns:p="p" xmlns:a="a"><a:p><a:t>Pitch Deck</a:t></a:p></p:sld>')
    assert "Pitch Deck" in core.extract_text(str(pp))
    # uploaded new format accepted
    d = run("notes.docx", dp.read_bytes())
    assert d["status"] != "failed" and d["result"]["document_type"] == "sop"

def test_ai_classifies_type_before_extraction(monkeypatch):
    monkeypatch.setenv("LLM_BASE_URL","http://x"); monkeypatch.setenv("LLM_MODEL","m")
    monkeypatch.setattr(core, "classify", lambda text, images=(): "sop")
    monkeypatch.setattr(core, "ask_llm", lambda t: {"sop_number": "SOP-7", "title": "Safety"})
    d = core.extract("SOP No: SOP-7")
    assert d["document_type"] == "sop" and d["category"] == "operations"
    assert d["sop_number"] == "SOP-7"

def test_classify_unknown_falls_back(monkeypatch):
    monkeypatch.setattr(core, "classify", lambda text, images=(): None)
    monkeypatch.setenv("LLM_BASE_URL","http://x")
    monkeypatch.setattr(core, "ask_llm", lambda t: {"total": 2})
    d = core.extract("Total 2")
    assert d["document_type"] == "other" and d["type_guessed"]

def test_bank_statement_detection_and_fields():
    txt = ("BRAC Bank Limited\nAccount No : 1601202480167001\n"
           "STATEMENT OF ACCOUNT FOR THE PERIOD 11-Nov-2022 TO 10-May-2023\n"
           "DATE PARTICULARS BALANCE\n"
           "15-Nov-2022 EFT/IC/BANK ASIA 42.32 42.32\n"
           "15-Nov-2022 EFT/IC/BANK ASIA .08 42.40\n"
           "21-Nov-2022 IB/FTR/AKASH 10,000.00 10,042.40\n")
    r = core.regex_extract(txt, "bank_State.jpeg")
    assert r["document_type"] == "bank_statement" and r["category"] == "financial"
    assert r["bank_name"] == "BRAC Bank Limited"
    assert r["statement_period"] == "11-Nov-2022 to 10-May-2023"
    assert r["closing_balance"] == 10042.40
    assert len(r["transactions"]) == 3
    assert core.validate(r) == []

def test_reprocess_existing_document():
    d = run("old.csv", b"Invoice No,OLD-1\nTotal,5")
    assert d["status"] == "needs_review"
    r = c.post(f"/documents/{d['id']}/reprocess")
    assert r.status_code == 200
    for _ in range(100):
        out = c.get(f"/documents/{d['id']}").json()
        if out["status"] not in ("queued","processing"): break
        time.sleep(.1)
    assert out["result"]["invoice_number"] == "OLD-1"

def wait_all():
    for _ in range(200):
        if not any(d["status"] in ("queued","processing") for d in c.get("/documents?limit=5000").json()): return
        time.sleep(.1)

def test_reprocess_keeps_split_count():
    p = fitz.open()
    for n in ("R-1","R-2"): p.new_page().insert_text((50,50), TEXT.replace("INV-7",n))
    i = run("re.pdf", p.tobytes())["id"]; wait_all()
    count = lambda: sum(d["name"].startswith("re.pdf") for d in c.get("/documents?limit=5000").json())
    assert count() == 2
    c.post(f"/documents/{i}/reprocess"); wait_all()
    assert count() == 2

def test_other_month_is_not_a_duplicate():
    a = {"document_type":"bank_statement","bank_name":"X","account_number":"1","statement_period":"Jan"}
    assert core.validate({**a,"statement_period":"Feb"}, [a]) == []
    assert "Duplicate invoice" in core.validate(a, [a])

def test_detect_whole_words():
    from app import doctypes
    assert doctypes.detect("Please release the payment") == "other"
    assert doctypes.detect("Agenda for the standard calendar") == "other"
    assert doctypes.detect("Two invoices attached") == "invoice"

def test_statement_balance_check():
    txt = ("BRAC Bank Limited\nStatement of account\nBalance Forward 0.00 0.00 100.00\n"
           "01-01-2026 Cash 50.00 150.00\n02-01-2026 DPS $000.00 100.00\n")
    r = core.regex_extract(txt)
    assert r["transactions"][0]["deposit"] == 50
    assert "Transaction 2: balance does not match" in core.validate(r)

def test_no_key_blocks_other_computers(monkeypatch):
    monkeypatch.delenv("ALLOW_NO_AUTH")
    assert c.get("/documents").status_code == 401

def test_list_pages():
    assert len(c.get("/documents?limit=2").json()) == 2
    assert c.get("/documents?limit=2&offset=2").json() != c.get("/documents?limit=2").json()

def test_webp_upload_and_ocr(tmp_path):
    im = Image.new("RGB", (900, 200), "white")
    ImageDraw.Draw(im).text((30, 60), "Invoice No: WEBP-1", fill="black", font=ImageFont.load_default(size=48))
    p = tmp_path / "scan.webp"; im.save(p, "WEBP")
    assert "WEBP-1" in core.extract_text(str(p))
    d = run("scan.webp", p.read_bytes())
    assert d["status"] not in ("failed",) and d["result"]["invoice_number"] == "WEBP-1"

def test_export_all_formats():
    d = run("exp.csv", b"Invoice No,EXP-1\nTotal,12")
    for fmt in ("json", "csv", "xlsx"):
        r = c.get(f"/export?format={fmt}")
        assert r.status_code == 200
        assert "attachment" in r.headers.get("content-disposition", "")
        if fmt == "json":
            data = r.json()
            assert any(x["name"] == "exp.csv" and x["data"]["invoice_number"] == "EXP-1" for x in data)
        elif fmt == "csv":
            assert "exp.csv" in r.content.decode("utf-8-sig") and "EXP-1" in r.content.decode("utf-8-sig")
        else:
            import io
            df = pd.read_excel(io.BytesIO(r.content), sheet_name="Documents")
            assert any(df["name"] == "exp.csv")
    assert c.get("/export?format=pdf").status_code == 422

def test_export_filters():
    d = run("filt.csv", b"CONTRACT AGREEMENT\nContract No: C-77\nDate: 2026-01-02\nParty A: A\nParty B: B")
    j = c.get("/export?format=json&category=legal").json()
    assert any(x["name"] == "filt.csv" for x in j)
    assert all(x["category"] == "legal" for x in j)
    j2 = c.get("/export?format=json&document_type=contract").json()
    assert any(x["name"] == "filt.csv" for x in j2)
    j3 = c.get(f"/export?format=json&ids={d['id']}").json()
    assert [x["name"] for x in j3] == ["filt.csv"]
    assert c.get("/export?format=json&category=doesnotexist").json() == []

def test_due_date_and_amount_due_no_ai():
    txt = ("Supplier: Acme Ltd\nCustomer: Beta Co\nInvoice No: DUE-1\nDate: 2026-12-01\n"
           "Due Date: 2026-12-31\nSubtotal: 100.00\nTax: 15.00\nTotal: 115.00\n"
           "Amount Due: 115.00\nCurrency: USD")
    r = core.regex_extract(txt)
    assert r["due_date"] == "2026-12-31"
    assert r["amount_due"] == 115.0
    assert r["total"] == 115.0
    assert core.validate(r) == []
    po = core.regex_extract("Purchase Order\nPO Number: PO-9\nDate: 2026-01-01\nSupplier: A\n"
                            "Payment Due: 30 days\nTotal: 50\nBalance Due: 50")
    assert po["document_type"] == "purchase_order" and po["due_date"] == "30 days"
    assert po["amount_due"] == 50.0
    from app import doctypes
    for tid in ("invoice", "receipt", "purchase_order", "debit_note", "credit_note", "tax_filing"):
        assert "due_date" in doctypes.TYPES[tid]["fields"]
    for tid in ("invoice", "receipt", "purchase_order", "debit_note", "credit_note"):
        assert "amount_due" in doctypes.TYPES[tid]["fields"]
    assert core.compare({"document_type": "invoice", "invoice_number": "X1", "amount_due": 10, "due_date": "2026-01-01"},
                        {"document_type": "invoice", "invoice_number": "X1", "amount_due": "10.00", "due_date": "2026-01-01"}, "", "b.pdf")["status"] == "match"

def test_document_list_filters():
    d1 = run("tf_inv.csv", b"Invoice No,TF-1\nTotal,10")
    d2 = run("tf_con.csv", b"CONTRACT AGREEMENT\nContract No: TF-2\nDate: 2026-01-02\nParty A: A\nParty B: B")
    inv = c.get("/documents?search=TF-&document_type=invoice").json()
    assert [x["name"] for x in inv] == ["tf_inv.csv"]
    assert inv[0]["document_type"] == "invoice" and inv[0]["category"] == "financial"
    con = c.get("/documents?search=TF-&document_type=contract").json()
    assert [x["name"] for x in con] == ["tf_con.csv"]
    legal = c.get("/documents?search=TF-&category=legal").json()
    assert [x["name"] for x in legal] == ["tf_con.csv"]
