"""Synthetic bad scans in varied layouts. Measures whether key values survive OCR."""
import random, time, numpy as np, pytesseract
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps
from app import core

def old(img):
    g = ImageOps.autocontrast(ImageOps.grayscale(img))
    if g.width < 1500: g = g.resize((g.width*2, g.height*2))
    return pytesseract.image_to_string(g)

def page(n):
    random.seed(n); im = Image.new("L",(1000,700),240); d = ImageDraw.Draw(im); f = ImageFont.load_default(size=26)
    vals = [f"INV-{4000+n*7}", f"{1200+n*13}.00", f"{180+n}.50", f"{1380+n*14}.50"]
    for k,(label,v) in enumerate(zip(["Invoice No","Subtotal","VAT","Amount Due"],vals)):
        if n%3==0: d.text((60,80+k*70),f"{label}: {v}",fill=50,font=f)
        elif n%3==1: d.text((60,80+k*70),label,fill=50,font=f); d.text((650,80+k*70),v,fill=50,font=f)
        else: d.text((60+k%2*450,80+k//2*150),label,fill=50,font=f); d.text((60+k%2*450,120+k//2*150),v,fill=50,font=f)
    kind = ["tilt","noise","blur","sideways"][n%4]
    if kind=="tilt": im = im.rotate(4.5,fillcolor=240)
    if kind=="noise": a = np.array(im,float)+np.random.default_rng(n).normal(0,35,(700,1000)); im = Image.fromarray(a.clip(0,255).astype("uint8"))
    if kind=="blur": im = im.filter(ImageFilter.GaussianBlur(1.6))
    if kind=="sideways": im = im.rotate(90,expand=True)
    return im, vals, kind

if __name__ == "__main__":
 for name, fn in (("old",old),("new",core.ocr)):
    hit = {}; t = time.time()
    for n in range(24):
        im, vals, kind = page(n); text = fn(im)
        h = hit.setdefault(kind,[0,0]); h[0] += sum(v in text for v in vals); h[1] += 4
    print(name, f"{sum(a for a,_ in hit.values())}/96", {k:f"{a}/{b}" for k,(a,b) in hit.items()}, f"{(time.time()-t)/24:.1f}s/page")
