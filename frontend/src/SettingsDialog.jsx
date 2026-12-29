import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Loader2, RefreshCw, CheckCircle2, AlertCircle, Info, Download, FileSpreadsheet, FileJson, FileText } from "lucide-react";
import { Button, Input, Select } from "./ui";

const PROVIDERS = {
  "Basic mode (no AI)": "",
  TokenHarbor: "https://tokenharbor.ai/v1",
  OpenRouter: "https://openrouter.ai/api/v1",
  OpenAI: "https://api.openai.com/v1",
  Claude: "https://api.anthropic.com/v1",
  DeepSeek: "https://api.deepseek.com",
  "Ollama (local)": "http://localhost:11434/v1",
  Custom: "custom",
};

const cacheKey = (url) => "cg:models:" + String(url || "").trim().replace(/\/+$/, "");
const readCache = (url) => {
  try {
    const v = JSON.parse(localStorage.getItem(cacheKey(url)) || "[]");
    return Array.isArray(v) ? v : [];
  } catch { return []; }
};
const writeCache = (url, list) => {
  try { if (String(url || "").trim()) localStorage.setItem(cacheKey(url), JSON.stringify(list)); } catch {}
};

const EMPTY_NOTE = { text: "", kind: "success" };
const healthNote = (health) => {
  if (!health) return EMPTY_NOTE;
  if (health.status === "error") {
    return {
      text: health.message || "Connection test failed",
      detail: health.instruction || "",
      action_label: health.action_label || "",
      action_url: health.action_url || "",
      kind: "error",
    };
  }
  if (health.status === "unverified") return { text: "Connection hasn't been tested yet. Click “Test & save” to verify your AI provider.", kind: "info" };
  return EMPTY_NOTE;
};
const noteStyles = {
  success: { box: "border-emerald-200 bg-emerald-50 text-emerald-800", icon: "text-ok", Icon: CheckCircle2 },
  error: { box: "border-red-200 bg-red-50 text-red-700", icon: "text-danger", Icon: AlertCircle },
  info: { box: "border-amber-200 bg-amber-50 text-amber-800", icon: "text-warn", Icon: Info },
};
const healthPills = {
  ok: { cls: "bg-emerald-50 text-emerald-700", dot: "bg-ok", label: "API connected" },
  error: { cls: "bg-red-50 text-red-700", dot: "bg-danger", label: "Connection issue" },
  unverified: { cls: "bg-amber-50 text-amber-800", dot: "bg-warn", label: "Not verified" },
  none: { cls: "bg-slate-100 text-slate-600", dot: "bg-slate-400", label: "Not connected" },
};

export default function SettingsDialog({ dialog, api, access, setAccess, cfg, setCfg, mode = "settings", openSeq = 0 }) {
  const [f, setF] = useState({ base_url: "", model: "", api_key: "", vision: false });
  const [note, setNote] = useState(EMPTY_NOTE);
  const [busy, setBusy] = useState(false);
  const [models, setModels] = useState([]);
  const [showKey, setShowKey] = useState(false);
  const [changingKey, setChangingKey] = useState(false);
  const [exporting, setExporting] = useState("");
  const [exportNote, setExportNote] = useState({ text: "", kind: "success" });
  const [exportView, setExportView] = useState(false);
  const [exportFmt, setExportFmt] = useState("xlsx");
  const [exportScope, setExportScope] = useState("all");
  const [exportCategory, setExportCategory] = useState("");
  const [exportType, setExportType] = useState("");
  const [exportIds, setExportIds] = useState([]);
  const [exportDocs, setExportDocs] = useState([]);
  const [exportSchema, setExportSchema] = useState(null);
  const [exportSearch, setExportSearch] = useState("");
  const providerRef = useRef(null);
  const isConnect = mode === "connect";
  // Only reset the editable form when the saved provider settings change — not when only health changes
  const cfgSig = cfg ? [cfg.base_url, cfg.model, cfg.has_key, cfg.vision].join("|") : "";

  useEffect(() => {
    if (cfg) {
      setF({ base_url: cfg.base_url, model: cfg.model, api_key: "", vision: !!cfg.vision });
      setModels(readCache(cfg.base_url));
    }
    setChangingKey(false);
    setShowKey(false);
  }, [cfgSig]);

  // On open: show the persisted connection state, and focus the provider selector in Connect mode
  useEffect(() => {
    if (!openSeq) return;
    setExportView(false);
    setExportNote({ text: "", kind: "success" });
    setNote(healthNote(cfg?.base_url ? cfg.health : null));
    if (isConnect) setTimeout(() => providerRef.current?.focus(), 0);
  }, [openSeq]);

  // Load schema + document list when the export view opens
  useEffect(() => {
    if (!exportView) return;
    let alive = true;
    Promise.all([
      api("/doctypes").catch(() => null),
      api("/documents?limit=5000").catch(() => []),
    ]).then(([sch, docs]) => {
      if (!alive) return;
      setExportSchema(sch);
      setExportDocs(Array.isArray(docs) ? docs : []);
    });
    return () => { alive = false; };
  }, [exportView]);

  const normalize = (url) => String(url || "").trim().replace(/\/+$/, "");
  const preset = Object.keys(PROVIDERS).find((k) => PROVIDERS[k] === f.base_url) || "Custom";
  const connected = !!(cfg?.base_url && cfg?.has_key);
  const healthStatus = !connected ? "none" : cfg?.health?.status === "ok" ? "ok" : cfg?.health?.status === "error" ? "error" : "unverified";
  const pill = healthPills[healthStatus];
  const sameServer = !!cfg?.base_url && normalize(f.base_url) === normalize(cfg.base_url);
  const keySaved = !!(cfg?.has_key && sameServer && !changingKey);
  const say = (text, kind = "success") => setNote({ text, kind });
  const payload = (o, method = "PUT") => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(o) });
  // Pull the latest persisted health without touching the editable form
  const refreshCfg = async () => { try { const next = await api("/settings"); setCfg(next); return next; } catch { return null; } };
  const noteForFailure = async (e) => {
    const next = await refreshCfg();
    if (next?.health?.status === "error" && next.health.message === e.message) setNote(healthNote(next.health));
    else say(e.message, "error");
  };

  const loadModels = async () => {
    setBusy(true); say("");
    try {
      const r = await api("/settings/models", payload(f, "POST"));
      setModels(r.models);
      writeCache(f.base_url, r.models);
      say(`Loaded ${r.models.length} models${models.length ? " (refreshed)" : ""}. Choose one below.`);
    } catch (e) { await noteForFailure(e); }
    setBusy(false);
  };

  const save = async (test) => {
    setBusy(true); say("");
    try {
      const o = { ...f, base_url: normalize(f.base_url), model: (f.model || "").trim(), api_key: (f.api_key || "").trim() };
      if (test && o.base_url) {
        await api("/settings/test", payload(o, "POST"));
        setCfg(await api("/settings", payload({ ...o, tested: true })));
        setChangingKey(false); setShowKey(false); setF((prev) => ({ ...prev, api_key: "" }));
        say("API connected — settings saved");
      } else {
        const next = await api("/settings", payload(o));
        setCfg(next);
        setChangingKey(false); setShowKey(false); setF((prev) => ({ ...prev, api_key: "" }));
        if (!o.base_url) say("Basic mode saved — no AI provider");
        else if (next.health?.status === "unverified") say("Settings saved. Connection not verified yet — click “Test & save” to check it.", "info");
        else if (next.health?.status === "error") say(next.health.message || "Connection test failed", "error");
        else say("Settings saved");
      }
    } catch (e) {
      // Nothing new was typed for the key, so restore the saved (masked) key state
      if (changingKey && !(f.api_key || "").trim()) { setChangingKey(false); setShowKey(false); }
      await noteForFailure(e); // a failed test of the saved config is stored as a connection issue + instruction
    }
    setBusy(false);
  };

  const exportData = async () => {
    const fmt = exportFmt;
    const params = new URLSearchParams({ format: fmt });
    if (exportScope === "category") {
      if (!exportCategory) { setExportNote({ text: "Choose a category first.", kind: "error" }); return; }
      params.set("category", exportCategory);
    } else if (exportScope === "type") {
      if (!exportType) { setExportNote({ text: "Choose a document type first.", kind: "error" }); return; }
      params.set("document_type", exportType);
    } else if (exportScope === "individual") {
      if (!exportIds.length) { setExportNote({ text: "Select at least one document.", kind: "error" }); return; }
      params.set("ids", exportIds.join(","));
    }
    setExporting(fmt);
    setExportNote({ text: "", kind: "success" });
    try {
      const r = await fetch(`/export?${params.toString()}`, { headers: { "x-api-key": access } });
      if (!r.ok) {
        const e = (await r.json().catch(() => ({}))).detail || "Export failed";
        throw Error(typeof e === "string" ? e : "Export failed");
      }
      const blob = await r.blob();
      const cd = r.headers.get("Content-Disposition") || "";
      const m = cd.match(/filename="?([^"]+)"?/i);
      const name = m?.[1] || `document-desk-export.${fmt}`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportNote({ text: `Downloaded ${name}`, kind: "success" });
    } catch (e) {
      setExportNote({ text: e.message, kind: "error" });
    }
    setExporting("");
  };
  const exportCats = (exportSchema?.categories || []).filter((c) => c.types?.length);
  const exportTypes = exportCats.flatMap((c) => c.types.map((tid) => ({ tid, label: exportSchema.types[tid]?.label || tid, cat: c.label })));
  const visibleExportDocs = exportDocs.filter((d) => !exportSearch || d.name.toLowerCase().includes(exportSearch.toLowerCase()));
  const toggleExportId = (id) => setExportIds((cur) => cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);

  const custom = !models.length || !models.includes(f.model);
  const labelCls = "mb-1 block text-[13px] font-medium text-slate-600";

  if (exportView) {
    return (
      <dialog ref={dialog} className="m-auto max-h-[calc(100dvh-2rem)] w-[min(34rem,94vw)] overflow-y-auto rounded-2xl border border-line bg-white p-5 shadow-xl backdrop:bg-slate-900/40">
        <div className="space-y-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-ink">Export data</h2>
            <p className="mt-0.5 text-xs text-muted">Choose a format and which documents to include.</p>
          </div>

          <div className="block">
            <span className={labelCls}>Format</span>
            <div className="flex flex-wrap gap-2">
              {[
                ["xlsx", "Excel (.xlsx)", FileSpreadsheet],
                ["csv", "CSV (.csv)", FileText],
                ["json", "JSON (.json)", FileJson],
              ].map(([fmt, label, Icon]) => (
                <Button key={fmt} variant={exportFmt === fmt ? "primary" : "outline"} size="sm" onClick={() => setExportFmt(fmt)}>
                  <Icon size={13} /> {label}
                </Button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className={labelCls}>Include</span>
            <Select value={exportScope} onChange={(e) => setExportScope(e.target.value)}>
              <option value="all">All documents</option>
              <option value="category">By category</option>
              <option value="type">By document type</option>
              <option value="individual">Individual documents</option>
            </Select>
          </label>

          {exportScope === "category" && (
            <label className="block">
              <span className={labelCls}>Category</span>
              <Select value={exportCategory} onChange={(e) => setExportCategory(e.target.value)}>
                <option value="">Choose category…</option>
                {exportCats.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </Select>
            </label>
          )}

          {exportScope === "type" && (
            <label className="block">
              <span className={labelCls}>Document type</span>
              <Select value={exportType} onChange={(e) => setExportType(e.target.value)}>
                <option value="">Choose document type…</option>
                {exportCats.map((c) => (
                  <optgroup key={c.id} label={c.label}>
                    {c.types.map((tid) => <option key={tid} value={tid}>{exportSchema?.types?.[tid]?.label || tid}</option>)}
                  </optgroup>
                ))}
              </Select>
            </label>
          )}

          {exportScope === "individual" && (
            <div className="rounded-xl border border-line">
              <div className="flex items-center gap-2 border-b border-line p-2">
                <Input value={exportSearch} onChange={(e) => setExportSearch(e.target.value)} placeholder="Search documents" className="h-8 text-xs" />
                <Button variant="outline" size="sm" onClick={() => setExportIds(visibleExportDocs.map((d) => d.id))}>All</Button>
                <Button variant="outline" size="sm" onClick={() => setExportIds([])}>None</Button>
              </div>
              <div className="scroll-thin max-h-48 overflow-y-auto p-1">
                {visibleExportDocs.length === 0 ? (
                  <p className="p-3 text-center text-xs text-muted">No documents found.</p>
                ) : visibleExportDocs.map((d) => (
                  <label key={d.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
                    <input type="checkbox" checked={exportIds.includes(d.id)} onChange={() => toggleExportId(d.id)} className="h-4 w-4 rounded border-line accent-[#4f46e5]" />
                    <span className="min-w-0 flex-1 truncate" title={d.name}>{d.name}</span>
                    <span className="shrink-0 text-[11px] text-muted">{String(d.status || "").replaceAll("_", " ")}</span>
                  </label>
                ))}
              </div>
              <p className="border-t border-line px-3 py-1.5 text-xs text-muted">{exportIds.length} selected</p>
            </div>
          )}

          {exportScope !== "individual" && (
            <p className="text-xs text-muted">
              {exportScope === "all" ? "All uploaded documents will be exported." : "Only documents matching this selection will be exported."}
            </p>
          )}

          {exportNote.text && (
            <p className={`text-xs ${exportNote.kind === "error" ? "text-danger" : "text-emerald-700"}`} role="status">{exportNote.text}</p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="outline" onClick={() => { setExportView(false); setExportNote({ text: "", kind: "success" }); }}>Back</Button>
            <Button disabled={!!exporting} onClick={exportData}>
              {exporting ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} Download
            </Button>
          </div>
        </div>
      </dialog>
    );
  }

  return (
    <dialog ref={dialog} className="m-auto max-h-[calc(100dvh-2rem)] w-[min(34rem,94vw)] overflow-y-auto rounded-2xl border border-line bg-white p-5 shadow-xl backdrop:bg-slate-900/40">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-ink">{isConnect ? "Connect AI" : "Settings"}</h2>
            {isConnect && <p className="mt-0.5 text-xs text-muted">Choose a provider, paste your key, load models and test the connection.</p>}
          </div>
          <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${pill.cls}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${pill.dot}`} /> {pill.label}
          </span>
        </div>

        <label className="block">
          <span className={labelCls}>AI provider</span>
          <Select
            ref={providerRef}
            value={preset}
            onChange={(e) => {
              const url = PROVIDERS[e.target.value] === "custom" ? "https://" : PROVIDERS[e.target.value];
              setF({ ...f, base_url: url });
              setModels(readCache(url));
            }}
          >
            {Object.keys(PROVIDERS).map((k) => <option key={k}>{k}</option>)}
          </Select>
        </label>

        {f.base_url && (
          <>
            <label className="block">
              <span className={labelCls}>API address</span>
              <Input
                value={f.base_url}
                onChange={(e) => {
                  const url = e.target.value;
                  setF({ ...f, base_url: url });
                  setModels(readCache(url));
                }}
                placeholder="https://provider.example/v1"
              />
            </label>

            <div className="block">
              <span className={labelCls}>API key</span>
              {keySaved ? (
                <div className="flex items-center gap-2">
                  <div className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-[9px] border border-line bg-slate-50 px-3 text-sm text-slate-500" title="API key saved">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-ok" />
                    <span className="truncate tracking-widest text-slate-400">••••••••••••••••</span>
                    <span className="ml-auto shrink-0 text-xs text-slate-400">Saved</span>
                  </div>
                  <Button
                    variant="outline"
                    size="md"
                    className="shrink-0"
                    onClick={() => { setChangingKey(true); setShowKey(false); setF({ ...f, api_key: "" }); }}
                  >
                    Change API key
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Input
                    type={showKey ? "text" : "password"}
                    value={f.api_key}
                    onChange={(e) => setF({ ...f, api_key: e.target.value })}
                    placeholder={cfg?.has_key && sameServer ? "Paste a new API key" : "Paste your API key"}
                    autoComplete="off"
                    autoFocus={changingKey}
                    className="min-w-0 flex-1"
                  />
                  <Button variant="outline" size="md" className="shrink-0" onClick={() => setShowKey(!showKey)} aria-label={showKey ? "Hide API key" : "Show API key"}>
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </Button>
                  {changingKey && cfg?.has_key && sameServer && (
                    <Button
                      variant="outline"
                      size="md"
                      className="shrink-0"
                      onClick={() => { setChangingKey(false); setShowKey(false); setF({ ...f, api_key: "" }); }}
                    >
                      Keep saved key
                    </Button>
                  )}
                </div>
              )}
            </div>

            <div className="block">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-slate-600">Model</span>
                <button type="button" className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-brand underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:opacity-50" disabled={busy} onClick={loadModels}>
                  {busy ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} {models.length ? "Reload models from provider" : "Load models from provider"}
                </button>
              </div>
              {models.length > 0 && (
                <Select
                  className="mb-1"
                  value={models.includes(f.model) ? f.model : "__custom__"}
                  onChange={(e) => setF({ ...f, model: e.target.value === "__custom__" ? "" : e.target.value })}
                >
                  <option value="__custom__">Custom model ID…</option>
                  {models.map((m) => <option key={m} value={m}>{m}</option>)}
                </Select>
              )}
              {(custom || !models.length) && (
                <Input value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} placeholder="Exact model ID, e.g. deepseek-v4.1-flash:free" />
              )}
              <p className="mt-1 text-xs text-muted">
                {models.length ? `Loaded ${models.length} models from this provider. Pick one, or reload to refresh the list.` : "Paste your key above, then click “Load models” and pick one. Use the exact model ID, not the display name."}
              </p>
            </div>

            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={!!f.vision} onChange={(e) => setF({ ...f, vision: e.target.checked })} className="mt-0.5 h-4 w-4 rounded border-line accent-[#4f46e5]" />
              Model can read images (use for handwriting and poor scans)
            </label>
            <p className="text-xs leading-relaxed text-muted">Document text and page images are sent to this provider. Use only a service your company has approved.</p>
          </>
        )}

        {!isConnect && (
          <div className="rounded-xl border border-line p-3">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <Download size={15} className="text-brand" /> Data export
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted">Download documents and their extracted fields, filtered by category, type, or individual files.</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={() => { setExportView(true); setExportNote({ text: "", kind: "success" }); }}>
              <Download size={13} /> Export data…
            </Button>
          </div>
        )}

        {!isConnect && (
          <details className="rounded-xl border border-line p-3 text-sm">
            <summary className="cursor-pointer font-medium text-slate-700">Advanced</summary>
            <div className="mt-2 space-y-1">
              <label className="block">
                <span className={labelCls}>App access key</span>
                <Input type="password" value={access} onChange={(e) => setAccess(e.target.value)} placeholder="Leave empty unless your server sets API_KEY" />
              </label>
              <p className="text-xs leading-relaxed text-muted">Only needed if the server was started with the API_KEY environment variable. This is not your AI provider key.</p>
            </div>
          </details>
        )}

        <div role="status" aria-live="polite">
          {note.text && (() => {
            const ns = noteStyles[note.kind] || noteStyles.success;
            const NoteIcon = ns.Icon;
            return (
              <div className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-sm font-semibold shadow-sm ${ns.box}`}>
                <NoteIcon size={18} className={`mt-0.5 shrink-0 ${ns.icon}`} />
                <span className="min-w-0 break-words font-semibold leading-relaxed">
                  {note.text}
                  {note.detail && <span className="mt-1 block font-normal opacity-90">{note.detail}</span>}
                  {note.kind === "error" && (note.action_url || /dashboard|free-model data sharing/i.test(note.text)) && (
                    <> <a className="font-semibold underline" href={note.action_url || "https://tokenharbor.ai/dashboard"} target="_blank" rel="noopener noreferrer">{note.action_label || "Open TokenHarbor dashboard"} →</a></>
                  )}
                </span>
              </div>
            );
          })()}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="outline" onClick={() => dialog.current.close()}>Close</Button>
          {f.base_url && <Button variant="outline" disabled={busy} onClick={() => save(false)}>Save without testing</Button>}
          <Button disabled={busy} onClick={() => save(!!f.base_url)}>
            {busy && <Loader2 size={15} className="animate-spin" />}
            {f.base_url ? "Test & save" : "Save"}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
