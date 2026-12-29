import {useState,useEffect,useRef} from "react"; import {Settings,Loader2,Download} from "lucide-react"; import {createRoot} from "react-dom/client"
import {Button,Input,Card,Badge} from "./ui"; import "./index.css"
const FIELDS=["invoice_number","invoice_date","supplier_name","customer_name","currency","subtotal","tax","discount","shipping","total"], COLS=["description","quantity","unit_price","amount"]
const label=s=>s[0].toUpperCase()+s.slice(1).replaceAll("_"," ")
const PROVIDERS={"Basic mode (no AI)":"","OpenRouter":"https://openrouter.ai/api/v1","OpenAI":"https://api.openai.com/v1","Claude":"https://api.anthropic.com/v1","DeepSeek":"https://api.deepseek.com","Ollama (local)":"http://localhost:11434/v1","Custom":"custom"}
function SettingsDialog({dialog,api,access,setAccess,cfg,setCfg}){
 const [f,setF]=useState({base_url:"",model:"",api_key:""}),[note,setNote]=useState(""),[busy,setBusy]=useState(false)
 useEffect(()=>{if(cfg)setF({base_url:cfg.base_url,model:cfg.model,api_key:"",vision:cfg.vision})},[cfg])
 const preset=Object.keys(PROVIDERS).find(k=>PROVIDERS[k]===f.base_url)||"Custom"
 const save=async test=>{setBusy(true);setNote("");try{setCfg(await api("/settings",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(f)}));if(test){await api("/settings/test",{method:"POST"});setNote("Connection works")}else setNote("Settings saved")}catch(e){setNote(e.message)}setBusy(false)}
 const field=(label,k,extra)=><label className="block text-sm">{label}<Input value={f[k]} onChange={e=>setF({...f,[k]:e.target.value})} {...extra}/></label>
 return <dialog ref={dialog} className="m-auto w-[min(30rem,94vw)] rounded-xl p-5 backdrop:bg-slate-900/40"><div className="space-y-3">
  <h2 className="text-lg font-semibold">Settings</h2>
  <label className="block text-sm">Access key for this app<Input type="password" value={access} onChange={e=>setAccess(e.target.value)}/></label>
  <label className="block text-sm">AI provider<select className="h-9 w-full rounded-md border border-slate-300 px-2" value={preset} onChange={e=>setF({...f,base_url:PROVIDERS[e.target.value]==="custom"?"https://":PROVIDERS[e.target.value]})}>{Object.keys(PROVIDERS).map(k=><option key={k}>{k}</option>)}</select></label>
  {f.base_url&&<>{field("API address","base_url")}{field("Model name","model",{placeholder:"Copy it from your provider"})}{field("API key","api_key",{type:"password",placeholder:cfg?.has_key?"Saved. Leave empty to keep it":""})}<label className="flex gap-2 text-sm"><input type="checkbox" checked={!!f.vision} onChange={e=>setF({...f,vision:e.target.checked})}/>Model can read images (use for handwriting and poor scans)</label><p className="text-xs text-slate-500">Document text and page images is sent to this provider. Use only a service your company has approved.</p></>}
  <p role="status" className="min-h-5 break-words text-sm text-brand">{note}</p>
  <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={()=>dialog.current.close()}>Close</Button>{f.base_url&&<Button variant="outline" disabled={busy} onClick={()=>save(true)}>Save and test</Button>}<Button disabled={busy} onClick={()=>save(false)}>Save</Button></div>
 </div></dialog>
}
function App(){
 const [key,setKey]=useState(()=>sessionStorage.getItem("key")||""),[cfg,setCfg]=useState(null),[filter,setFilter]=useState("all"),dialog=useRef(),[docs,setDocs]=useState([]),[s,setS]=useState(""),[sem,setSem]=useState(false),[doc,setDoc]=useState(null),[form,setForm]=useState(null),[file,setFile]=useState(null),[msg,setMsg]=useState("")
 const req=async(url,o={})=>{const r=await fetch(url,{...o,headers:{"x-api-key":key,...o.headers}});if(!r.ok){const e=(await r.json().catch(()=>({}))).detail||"Request failed";setMsg(e);throw Error(typeof e==="string"?e:"Request failed")}return r}
 const api=(u,o)=>req(u,o).then(r=>r.json())
 const load=()=>api(sem&&s?"/semantic?query="+encodeURIComponent(s):"/documents?search="+encodeURIComponent(s)).then(setDocs).catch(()=>{})
 useEffect(()=>{load();const t=setInterval(load,2500);return()=>clearInterval(t)},[s,sem,key])
 useEffect(()=>{sessionStorage.setItem("key",key);api("/settings").then(setCfg).catch(()=>{})},[key])
 useEffect(()=>{if(doc&&!form&&["queued","processing"].includes(doc.status)){const t=setInterval(async()=>show(await api("/documents/"+doc.id)),2000);return()=>clearInterval(t)}},[doc,form,key])
 const download=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(form,null,2)],{type:"application/json"}));a.download=doc.name+".json";a.click()}
 const show=d=>{setDoc(d);setForm(d.result&&{...d.result,line_items:d.result.line_items||[]})}
 const open=async id=>{setMsg("");show(await api("/documents/"+id));setFile(null);const b=await(await req(`/documents/${id}/file`)).blob();setFile({url:URL.createObjectURL(b),type:b.type})}
 const upload=async list=>{const f=new FormData();[...list].forEach(x=>f.append("files",x));setMsg("Uploading…");const r=await api("/documents",{method:"POST",body:f});setMsg(r.filter(x=>x.error).map(x=>x.name+": "+x.error).join(", ")||"Uploaded");load()}
 const save=async()=>{show(await api("/documents/"+doc.id,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(form)}));setMsg("Saved");load()}
 const check=async id=>{const r=await api(`/compare?a=${doc.id}&b=${id}`);setMsg(`Cross-check: ${r.status} ${r.mismatches.join(", ")}`)}
 const item=(n,c,v)=>setForm({...form,line_items:form.line_items.map((r,i)=>i===n?{...r,[c]:v}:r)})
 return <div><nav className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between p-4"><h1 className="text-xl font-bold text-brand">Care Guide <span className="font-medium text-slate-700">Document desk</span></h1><div className="flex items-center gap-3"><span className="text-sm text-slate-500">{cfg?.base_url?"AI: "+cfg.model:"Basic mode, no AI"}</span><button aria-label="Settings" className="cursor-pointer rounded-full p-2 hover:bg-slate-100" onClick={()=>dialog.current.showModal()}><Settings size={20}/></button></div></div></nav>
  <div className="mx-auto max-w-7xl p-4">
  <SettingsDialog dialog={dialog} api={api} access={key} setAccess={setKey} cfg={cfg} setCfg={setCfg}/>
  <div className="mb-4 grid grid-cols-3 gap-3">{[["Documents","all"],["Need review","needs_review"],["Failed","failed"]].map(([a,x])=><button key={x} aria-pressed={filter===x} onClick={()=>setFilter(x)} className={"cursor-pointer rounded-xl border bg-white p-4 text-left "+(filter===x?"border-brand":"border-slate-200")}><p className="text-sm text-slate-500">{a}</p><p className="text-2xl font-semibold tabular-nums">{x==="all"?docs.length:docs.filter(d=>d.status===x).length}</p></button>)}</div>
  {docs.some(d=>["queued","processing"].includes(d.status))&&(()=>{const done=docs.filter(d=>!["queued","processing"].includes(d.status)).length;return <div className="mb-3"><p className="mb-1 text-sm text-slate-600">{done} of {docs.length} listed documents processed</p><progress className="h-2 w-full accent-brand" value={done} max={docs.length}/></div>})()}
  <p role="status" className="mb-2 min-h-5 text-sm text-brand">{msg}</p>
  <main className="grid gap-4 lg:grid-cols-[22rem_1fr]">
   <aside className="space-y-3">
    <label onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();upload(e.dataTransfer.files)}} className="block cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-white p-6 text-center text-sm hover:border-brand"><b>Upload documents</b><br/>Drop files or click to choose<input type="file" multiple className="sr-only" onChange={e=>upload(e.target.files)}/></label>
    <Input placeholder="Search documents" onChange={e=>setS(e.target.value)}/><label className="flex gap-2 text-sm"><input type="checkbox" onChange={e=>setSem(e.target.checked)}/>Search by meaning</label>
    <Card className="max-h-[32rem] overflow-auto p-1">{docs.length?docs.filter(d=>filter==="all"||d.status===filter).map(d=><button key={d.id} onClick={()=>open(d.id)} className={"flex w-full items-center justify-between gap-2 rounded-md p-3 text-left text-sm hover:bg-slate-100 "+(doc?.id===d.id?"bg-slate-100":"")}><span className="truncate">{d.name}</span><Badge status={d.status}/></button>):<p className="p-3 text-sm text-slate-500">No documents found. Upload one to start.</p>}</Card>
   </aside>
   {!doc?<Card className="grid min-h-64 place-items-center text-slate-500">Select a document to review it.</Card>:<Card className="min-w-0 space-y-4">
    <div className="flex items-center justify-between gap-2"><h2 className="truncate text-lg font-semibold">{doc.name}</h2><Badge status={doc.status}/></div>
    {doc.errors.length>0&&<ul className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{doc.errors.map(e=><li key={e}>{label(e)}</li>)}</ul>}
    {doc.cross_checks?.map((c,n)=><p key={n} className={"rounded-md p-3 text-sm "+(c.status==="match"?"bg-emerald-50 text-emerald-900":"bg-amber-50 text-amber-900")}>Compared with {c.name}: {label(c.status)}{c.mismatches.length>0&&" ("+c.mismatches.map(label).join(", ")+")"}</p>)}
    <div className="grid gap-4 xl:grid-cols-2">
     <div className="min-w-0">{file&&(file.type.startsWith("image/")&&!file.type.includes("tif")?<img src={file.url} alt={doc.name} className="w-full rounded-md border"/>:file.type==="application/pdf"?<iframe src={file.url} title={doc.name} className="h-96 w-full rounded-md border"/>:<a href={file.url} download={doc.name} className="text-sm underline">Download original</a>)}</div>
     {form?<div className="min-w-0 space-y-3"><label className="block text-sm text-slate-600">Document type<select className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-slate-900" value={form.document_type||"invoice"} onChange={e=>setForm({...form,document_type:e.target.value})}><option value="invoice">Invoice</option><option value="receipt">Receipt</option></select></label><div className="grid grid-cols-2 gap-3">{FIELDS.map(f=><label key={f} className="text-sm text-slate-600">{f==="invoice_number"&&form.document_type==="receipt"?"Receipt number":label(f)}<Input value={form[f]??""} placeholder="Not found" onChange={e=>setForm({...form,[f]:e.target.value||null})}/></label>)}</div>
      <div className="overflow-x-auto"><table className="w-full min-w-96 text-sm"><thead><tr>{COLS.map(c=><th key={c} className="text-left font-medium">{label(c)}</th>)}</tr></thead><tbody>{form.line_items.map((r,n)=><tr key={n}>{COLS.map(c=><td key={c} className="pr-1 pt-1"><Input aria-label={label(c)} value={r[c]??""} onChange={e=>item(n,c,e.target.value)}/></td>)}</tr>)}</tbody></table></div>
      <div className="flex flex-wrap gap-2"><Button onClick={save}>Save corrections</Button><Button variant="outline" onClick={()=>setForm({...form,line_items:[...form.line_items,{}]})}>Add line item</Button><Button variant="outline" onClick={download}><Download size={16} className="mr-1"/>Export JSON</Button></div>
      <select value="" onChange={e=>check(e.target.value)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"><option value="">Cross-check against…</option>{docs.filter(d=>d.id!==doc.id).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
     :doc.status==="failed"?<div><Button onClick={()=>api(`/documents/${doc.id}/retry`,{method:"POST"}).then(()=>{setDoc(null);load()})}>Retry processing</Button></div>:<p className="flex items-center gap-2 text-sm"><Loader2 size={16} className="animate-spin"/>Processing. Results appear here automatically.</p>}
    </div></Card>}
  </main></div></div>
}
createRoot(document.getElementById("root")).render(<App/>)
