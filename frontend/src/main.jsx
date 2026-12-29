import {useState,useEffect} from "react"; import {createRoot} from "react-dom/client"
import {Button,Input,Card,Badge} from "./ui"; import "./index.css"
const FIELDS=["invoice_number","invoice_date","supplier_name","customer_name","currency","subtotal","tax","total"], COLS=["description","quantity","unit_price","amount"]
const label=s=>s[0].toUpperCase()+s.slice(1).replaceAll("_"," ")
function App(){
 const [key,setKey]=useState(""),[docs,setDocs]=useState([]),[s,setS]=useState(""),[sem,setSem]=useState(false),[doc,setDoc]=useState(null),[form,setForm]=useState(null),[file,setFile]=useState(null),[msg,setMsg]=useState("")
 const req=async(url,o={})=>{const r=await fetch(url,{...o,headers:{"x-api-key":key,...o.headers}});if(!r.ok){const e=(await r.json().catch(()=>({}))).detail||"Request failed";setMsg(e);throw Error(e)}return r}
 const api=(u,o)=>req(u,o).then(r=>r.json())
 const load=()=>api(sem&&s?"/semantic?query="+encodeURIComponent(s):"/documents?search="+encodeURIComponent(s)).then(setDocs).catch(()=>{})
 useEffect(()=>{load();const t=setInterval(load,2500);return()=>clearInterval(t)},[s,sem,key])
 const show=d=>{setDoc(d);setForm(d.result&&{...d.result,line_items:d.result.line_items||[]})}
 const open=async id=>{setMsg("");show(await api("/documents/"+id));setFile(null);const b=await(await req(`/documents/${id}/file`)).blob();setFile({url:URL.createObjectURL(b),type:b.type})}
 const upload=async list=>{const f=new FormData();[...list].forEach(x=>f.append("files",x));setMsg("Uploading…");const r=await api("/documents",{method:"POST",body:f});setMsg(r.filter(x=>x.error).map(x=>x.name+": "+x.error).join(", ")||"Uploaded");load()}
 const save=async()=>{show(await api("/documents/"+doc.id,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(form)}));setMsg("Saved");load()}
 const check=async id=>{const r=await api(`/compare?a=${doc.id}&b=${id}`);setMsg(`Cross-check: ${r.status} ${r.mismatches.join(", ")}`)}
 const item=(n,c,v)=>setForm({...form,line_items:form.line_items.map((r,i)=>i===n?{...r,[c]:v}:r)})
 return <div><nav className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between p-4"><span className="text-xl font-bold text-brand">Care Guide</span><span className="text-sm text-slate-500">Assessment project</span></div></nav>
  <div className="bg-brand text-white"><div className="mx-auto max-w-7xl px-4 py-8"><h1 className="text-3xl font-bold">Document desk</h1><p className="mt-1">Back-office document processing and verification</p></div></div>
  <div className="mx-auto max-w-7xl p-4">
  <header className="mb-4 flex justify-end"><Input type="password" placeholder="API key" className="max-w-56" onChange={e=>setKey(e.target.value)}/></header>
  <div className="mb-4 grid grid-cols-3 gap-3">{[["Documents",docs.length],["Need review",docs.filter(d=>d.status==="needs_review").length],["Failed",docs.filter(d=>d.status==="failed").length]].map(([a,b])=><Card key={a}><p className="text-sm text-slate-500">{a}</p><p className="text-2xl font-semibold tabular-nums">{b}</p></Card>)}</div>
  <p role="status" className="mb-2 min-h-5 text-sm text-brand">{msg}</p>
  <main className="grid gap-4 lg:grid-cols-[22rem_1fr]">
   <aside className="space-y-3">
    <label onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();upload(e.dataTransfer.files)}} className="block cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-white p-6 text-center text-sm hover:border-brand"><b>Upload documents</b><br/>Drop files or click to choose<input type="file" multiple className="sr-only" onChange={e=>upload(e.target.files)}/></label>
    <Input placeholder="Search documents" onChange={e=>setS(e.target.value)}/><label className="flex gap-2 text-sm"><input type="checkbox" onChange={e=>setSem(e.target.checked)}/>Search by meaning</label>
    <Card className="max-h-[32rem] overflow-auto p-1">{docs.length?docs.map(d=><button key={d.id} onClick={()=>open(d.id)} className={"flex w-full items-center justify-between gap-2 rounded-md p-3 text-left text-sm hover:bg-slate-100 "+(doc?.id===d.id?"bg-slate-100":"")}><span className="truncate">{d.name}</span><Badge status={d.status}/></button>):<p className="p-3 text-sm text-slate-500">No documents found. Upload one to start.</p>}</Card>
   </aside>
   {!doc?<Card className="grid min-h-64 place-items-center text-slate-500">Select a document to review it.</Card>:<Card className="min-w-0 space-y-4">
    <div className="flex items-center justify-between gap-2"><h2 className="truncate text-lg font-semibold">{doc.name}</h2><Badge status={doc.status}/></div>
    {doc.errors.length>0&&<ul className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{doc.errors.map(e=><li key={e}>{label(e)}</li>)}</ul>}
    <div className="grid gap-4 xl:grid-cols-2">
     <div className="min-w-0">{file&&(file.type.startsWith("image/")&&!file.type.includes("tif")?<img src={file.url} alt={doc.name} className="w-full rounded-md border"/>:file.type==="application/pdf"?<iframe src={file.url} title={doc.name} className="h-96 w-full rounded-md border"/>:<a href={file.url} download={doc.name} className="text-sm underline">Download original</a>)}</div>
     {form?<div className="min-w-0 space-y-3"><div className="grid grid-cols-2 gap-3">{FIELDS.map(f=><label key={f} className="text-sm text-slate-600">{label(f)}<Input value={form[f]??""} placeholder="Not found" onChange={e=>setForm({...form,[f]:e.target.value||null})}/></label>)}</div>
      <div className="overflow-x-auto"><table className="w-full min-w-96 text-sm"><thead><tr>{COLS.map(c=><th key={c} className="text-left font-medium">{label(c)}</th>)}</tr></thead><tbody>{form.line_items.map((r,n)=><tr key={n}>{COLS.map(c=><td key={c} className="pr-1 pt-1"><Input aria-label={label(c)} value={r[c]??""} onChange={e=>item(n,c,e.target.value)}/></td>)}</tr>)}</tbody></table></div>
      <div className="flex flex-wrap gap-2"><Button onClick={save}>Save corrections</Button><Button variant="outline" onClick={()=>setForm({...form,line_items:[...form.line_items,{}]})}>Add line item</Button></div>
      <select value="" onChange={e=>check(e.target.value)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"><option value="">Cross-check against…</option>{docs.filter(d=>d.id!==doc.id).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
     :doc.status==="failed"?<div><Button onClick={()=>api(`/documents/${doc.id}/retry`,{method:"POST"}).then(()=>{setDoc(null);load()})}>Retry processing</Button></div>:<p className="text-sm">Processing. Select it again in a moment.</p>}
    </div></Card>}
  </main></div></div>
}
createRoot(document.getElementById("root")).render(<App/>)
