"""python evaluate.py [folder with labels.json]. Without a folder, builds a synthetic set."""
import sys, os, json, time, random, tempfile, pathlib
import fitz, pandas as pd
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from app import core

def synth(d):
    random.seed(1); labels = {}
    for n in range(24):
        s = random.randint(100,9000); t = round(s*.15,2)
        v = {"invoice_number":f"INV-{1000+n}","invoice_date":"2026-11-%02d"%(n+1),"supplier_name":"Acme Traders",
             "customer_name":"Beta Foods","subtotal":s,"tax":t,"total":round(s+t,2),"currency":"BDT"}
        names = [["Supplier","Customer","Invoice No","Date","Subtotal","Tax","Total","Currency"],
                 ["Vendor","Bill To","Invoice #","Invoice Date","Sub Total","VAT","Grand Total","Currency"]][n%2]
        rows = list(zip(names,[v[k] for k in ("supplier_name","customer_name","invoice_number","invoice_date","subtotal","tax","total","currency")]))
        text = "\n".join(f"{a}: {b}" for a,b in rows)
        kind = ["pdf","png","xlsx","csv"][n%4]; name = f"{n}.{kind}"; p = d/name
        if kind=="pdf":
            doc = fitz.open(); doc.new_page().insert_text((50,60),text); doc.save(p)
        elif kind=="png":
            im = Image.new("L",(900,600),235); ImageDraw.Draw(im).multiline_text((40,30),text,fill=40,font=ImageFont.load_default(size=30),spacing=20)
            im.rotate(random.uniform(-2,2),fillcolor=235).filter(ImageFilter.GaussianBlur(.8)).save(p)
        elif kind=="xlsx": pd.DataFrame(rows).to_excel(p,index=False,header=False)
        else: pd.DataFrame(rows).to_csv(p,index=False,header=False)
        labels[name] = v
    (d/"bad.pdf").write_bytes(b"corrupt"); labels["bad.pdf"] = {}
    (d/"labels.json").write_text(json.dumps(labels))

d = pathlib.Path(sys.argv[1] if len(sys.argv)>1 else tempfile.mkdtemp())
if len(sys.argv)<2: synth(d)
labels = json.loads((d/"labels.json").read_text()); ok = 0; times = []; hits = {f:[0,0] for f in core.FIELDS}
for name, truth in labels.items():
    start = time.time()
    try: got = core.extract(core.extract_text(str(d/name))); ok += 1
    except Exception: got = {}
    times.append(time.time()-start)
    for f, v in truth.items():
        g = got.get(f)
        same = core.num(g)==core.num(v) if f in ("subtotal","tax","total") else str(g).strip().lower()==str(v).strip().lower()
        hits[f][0] += same; hits[f][1] += 1
c = sum(a for a,_ in hits.values()); t = sum(b for _,b in hits.values())
report = [f"Mode: {os.getenv('LLM_MODEL') if os.getenv('LLM_BASE_URL') else 'regex fallback, no AI'}",
  f"Dataset: {'synthetic' if len(sys.argv)<2 else d.name}, {len(labels)} files",
  f"Success rate: {ok/len(labels):.1%}   Failure rate: {1-ok/len(labels):.1%}",
  f"Average time: {sum(times)/len(times):.2f}s", f"Field accuracy: {c/t:.1%}"] + [f"  {f}: {a}/{b}" for f,(a,b) in hits.items()]
print("\n".join(report)); pathlib.Path("EVALUATION.md").write_text("    "+"\n    ".join(report)+"\n")
