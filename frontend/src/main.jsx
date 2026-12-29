import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Files, Eye, FileText, AlertTriangle } from "lucide-react";
import "./index.css";
import Header from "./Header";
import StatsBar from "./StatsBar";
import Sidebar from "./Sidebar";
import DocumentViewer from "./DocumentViewer";
import DetailsPanel from "./DetailsPanel";
import SettingsDialog from "./SettingsDialog";
import Toasts from "./Toasts";
import { cn, Button } from "./ui";

const useMedia = (query) => {
  const [matches, setMatches] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return matches;
};

function App() {
  const [key, setKey] = useState(() => sessionStorage.getItem("key") || "");
  const [cfg, setCfg] = useState(null);
  const [schema, setSchema] = useState(null);
  const [filter, setFilter] = useState("all");
  const dialog = useRef();
  const [dialogMode, setDialogMode] = useState("settings");
  const [dialogSeq, setDialogSeq] = useState(0);
  const openDialog = (mode) => {
    setDialogMode(mode);
    setDialogSeq((n) => n + 1);
    dialog.current?.showModal();
  };
  const [docs, setDocs] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [s, setS] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [limit, setLimit] = useState(100);
  const [sem, setSem] = useState(false);
  const [doc, setDoc] = useState(null);
  const [form, setForm] = useState(null);
  const [file, setFile] = useState(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem("cg:sidebar") === "1");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState("documents");
  const [cols, setCols] = useState(() => {
    try {
      const v = JSON.parse(localStorage.getItem("cg:cols"));
      if (v && v.p1 && v.p2) return v;
    } catch {}
    return { p1: 22, p2: 38 };
  });
  const [dragging, setDragging] = useState(null);
  const wsRef = useRef(null);
  const openSeq = useRef(0);

  const isDesktop = useMedia("(min-width: 1024px)");
  const isTablet = useMedia("(min-width: 768px)");

  const notify = useCallback((text, kind = "success") => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);
  const dismissToast = (id) => setToasts((t) => t.filter((x) => x.id !== id));

  const req = async (url, o = {}) => {
    const r = await fetch(url, { ...o, headers: { "x-api-key": key, ...o.headers } });
    if (!r.ok) {
      const e = (await r.json().catch(() => ({}))).detail || "Request failed";
      throw Error(typeof e === "string" ? e : "Request failed");
    }
    return r;
  };
  const api = (u, o) => req(u, o).then((r) => r.json());

  const listUrl = () => {
    const tf = typeFilter ? "&document_type=" + encodeURIComponent(typeFilter) : "";
    const cf = categoryFilter ? "&category=" + encodeURIComponent(categoryFilter) : "";
    return sem && s
      ? "/semantic?query=" + encodeURIComponent(s) + tf + cf
      : "/documents?search=" + encodeURIComponent(s) + "&limit=" + limit + tf + cf;
  };

  // Poll the document list
  useEffect(() => {
    let alive = true;
    const load = () =>
      api(listUrl())
        .then((d) => { if (alive) { setDocs(d); setLoadingDocs(false); } })
        .catch(() => { if (alive) setLoadingDocs(false); });
    load();
    const t = setInterval(load, 2500);
    return () => { alive = false; clearInterval(t); };
  }, [s, sem, key, limit, typeFilter, categoryFilter]);

  // Load the document-type schema once per session
  useEffect(() => {
    let alive = true;
    api("/doctypes").then((s) => { if (alive && s?.types) setSchema(s); }).catch(() => {});
    return () => { alive = false; };
  }, [key]);

  // Load settings and keep connection health fresh (e.g. after AI failures during extraction)
  useEffect(() => {
    sessionStorage.setItem("key", key);
    let alive = true;
    const loadCfg = () => api("/settings").then((c) => { if (alive) setCfg(c); }).catch(() => {});
    loadCfg();
    const t = setInterval(loadCfg, 5000);
    return () => { alive = false; clearInterval(t); };
  }, [key]);

  // Persist layout preferences
  useEffect(() => { localStorage.setItem("cg:sidebar", sidebarCollapsed ? "1" : "0"); }, [sidebarCollapsed]);
  useEffect(() => { localStorage.setItem("cg:cols", JSON.stringify(cols)); }, [cols]);

  // Close tablet drawer with Escape
  useEffect(() => {
    if (!drawerOpen) return;
    const h = (e) => { if (e.key === "Escape") setDrawerOpen(false); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [drawerOpen]);

  // Revoke blob URLs when replaced
  useEffect(() => () => { if (file?.url) URL.revokeObjectURL(file.url); }, [file?.url]);

  const show = (d) => {
    setDoc(d);
    setForm(d.result ? { ...d.result } : null);
  };

  // Poll the selected document while it is queued/processing
  useEffect(() => {
    if (!doc || form || !["queued", "processing"].includes(doc.status)) return;
    const id = doc.id;
    const t = setInterval(async () => {
      try {
        const d = await api("/documents/" + id);
        if (d.id === id) show(d);
      } catch {}
    }, 2000);
    return () => clearInterval(t);
  }, [doc?.id, doc?.status, form, key]);

  const open = async (id) => {
    const seq = ++openSeq.current;
    setDrawerOpen(false);
    if (!isDesktop) setMobileTab("preview");
    setLoadingDoc(true);
    setFile(null);
    try {
      const d = await api("/documents/" + id);
      if (seq !== openSeq.current) return;
      show(d);
    } catch (e) {
      if (seq === openSeq.current) notify(e.message, "error");
    }
    if (seq === openSeq.current) setLoadingDoc(false);

    setLoadingFile(true);
    try {
      const b = await (await req(`/documents/${id}/file`)).blob();
      if (seq !== openSeq.current) return;
      setFile({ url: URL.createObjectURL(b), type: b.type });
    } catch (e) {
      if (seq === openSeq.current) notify("Could not load the original file.", "error");
    }
    if (seq === openSeq.current) setLoadingFile(false);
  };

  const upload = async (list) => {
    const fd = new FormData();
    [...list].forEach((x) => fd.append("files", x));
    setUploading(true);
    try {
      const r = await api("/documents", { method: "POST", body: fd });
      const bad = r.filter((x) => x.error);
      if (bad.length) notify(bad.map((x) => `${x.name}: ${x.error}`).join(", "), "error");
      const ok = r.filter((x) => !x.error).length;
      if (ok) notify(`${ok} document${ok === 1 ? "" : "s"} uploaded`, "success");
      api(listUrl()).then(setDocs).catch(() => {});
    } catch (e) { notify(e.message, "error"); }
    setUploading(false);
  };

  const baseline = useMemo(
    () => (doc?.result ? JSON.stringify({ ...doc.result }) : null),
    [doc?.result]
  );
  const dirty = !!(form && baseline && JSON.stringify(form) !== baseline);

  const save = async (kind = "save") => {
    if (!doc || !form) return;
    setSaving(true);
    try {
      const d = await api("/documents/" + doc.id, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      show(d);
      if (kind === "draft") notify("Draft saved", "success");
      else if (kind === "approve") notify("Corrections saved. Approval status isn't stored by the backend yet.", "info");
      else notify("Corrections saved", "success");
      api(listUrl()).then(setDocs).catch(() => {});
    } catch (e) { notify(e.message, "error"); }
    setSaving(false);
  };

  const retry = async () => {
    if (!doc) return;
    try {
      await api(`/documents/${doc.id}/retry`, { method: "POST" });
      const d = await api("/documents/" + doc.id);
      show(d);
      notify("Retrying processing…", "info");
    } catch (e) { notify(e.message, "error"); }
  };

  const reprocess = async () => {
    if (!doc) return;
    try {
      await api(`/documents/${doc.id}/reprocess`, { method: "POST" });
      setForm(null);
      const d = await api("/documents/" + doc.id);
      show(d);
      notify("Reprocessing with the latest detectors…", "info");
    } catch (e) { notify(e.message, "error"); }
  };

  const download = () => {
    if (!form) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(form, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = (doc?.name || "document") + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify("Exported JSON", "success");
  };

  const check = async (id) => {
    if (!doc) return;
    try {
      const r = await api(`/compare?a=${doc.id}&b=${id}`);
      const msg = `Cross-check: ${r.status}${r.mismatches?.length ? " (" + r.mismatches.map((x) => String(x).replaceAll("_", " ")).join(", ") + ")" : ""}`;
      notify(msg, r.status === "match" ? "success" : "info");
      const d = await api("/documents/" + doc.id);
      setDoc(d); // refresh computed cross_checks without discarding unsaved edits
    } catch (e) { notify(e.message, "error"); }
  };

  const visibleDocs = useMemo(
    () => docs.filter((d) => filter === "all" || d.status === filter),
    [docs, filter]
  );
  const processing = docs.filter((d) => ["queued", "processing"].includes(d.status)).length;
  const processedCount = docs.length - processing;
  const aiHealth = cfg?.base_url ? cfg?.health : null;
  const aiProblem = aiHealth && ["error", "unverified"].includes(aiHealth.status) ? aiHealth : null;

  // Resizable panels
  const startDrag = (which, e) => {
    e.preventDefault();
    const rect = wsRef.current?.getBoundingClientRect();
    if (!rect) return;
    setDragging({ which, startX: e.clientX, startP1: cols.p1, startP2: cols.p2, w: rect.width });
  };
  const nudge = (which, delta) =>
    setCols((c) => {
      if (which === "left") return { ...c, p1: Math.min(34, Math.max(15, +(c.p1 + delta).toFixed(1))) };
      const max = Math.min(58, 100 - c.p1 - 28);
      return { ...c, p2: Math.min(max, Math.max(24, +(c.p2 + delta).toFixed(1))) };
    });
  useEffect(() => {
    if (!dragging) return;
    const move = (e) => {
      const dx = ((e.clientX - dragging.startX) / dragging.w) * 100;
      if (dragging.which === "left") {
        setCols((c) => ({ ...c, p1: Math.min(34, Math.max(15, +(dragging.startP1 + dx).toFixed(1))) }));
      } else {
        setCols((c) => {
          const max = Math.min(58, 100 - c.p1 - 28);
          return { ...c, p2: Math.min(max, Math.max(24, +(dragging.startP2 + dx).toFixed(1))) };
        });
      }
    };
    const up = () => setDragging(null);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [dragging]);

  const Resizer = ({ which }) => (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={which === "left" ? "Resize documents sidebar" : "Resize document viewer"}
      tabIndex={0}
      onPointerDown={(e) => startDrag(which, e)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") { e.preventDefault(); nudge(which, -1); }
        if (e.key === "ArrowRight") { e.preventDefault(); nudge(which, 1); }
      }}
      className={cn(
        "group flex w-2 shrink-0 touch-none items-center justify-center rounded-full transition-colors duration-150",
        dragging?.which === which ? "bg-brand-light" : "hover:bg-brand-light"
      )}
      style={{ cursor: "col-resize" }}
    >
      <span className={cn("h-10 w-1 rounded-full bg-slate-300 transition-colors group-hover:bg-brand group-focus-visible:bg-brand", dragging?.which === which && "bg-brand")} />
    </div>
  );

  const sidebar = (collapsed) => (
    <Sidebar
      docs={visibleDocs}
      totalDocs={docs.length}
      filter={filter}
      loading={loadingDocs}
      uploading={uploading}
      search={s}
      onSearch={setS}
      sem={sem}
      onSem={setSem}
      onUpload={upload}
      schema={schema}
      typeFilter={typeFilter}
      onTypeFilter={(v) => { setTypeFilter(v); setLimit(100); }}
      categoryFilter={categoryFilter}
      onCategoryFilter={(v) => {
        setCategoryFilter(v); setLimit(100);
        if (v && typeFilter && schema?.types?.[typeFilter]?.category !== v) setTypeFilter("");
      }}
      onMore={!sem && docs.length >= limit && limit < 5000 ? () => setLimit((n) => n + 100) : null}
      onOpen={open}
      selectedId={doc?.id}
      collapsed={collapsed}
      onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
    />
  );
  const viewer = <DocumentViewer doc={doc} file={file} loadingFile={loadingFile} />;
  const details = (
    <DetailsPanel
      doc={doc}
      form={form}
      setForm={setForm}
      dirty={dirty}
      saving={saving}
      loadingDoc={loadingDoc}
      docs={docs}
      schema={schema}
      onSave={save}
      onExport={download}
      onCompare={check}
      onRetry={retry}
      onReprocess={reprocess}
    />
  );

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <Header
        cfg={cfg}
        onConnectAI={() => openDialog("connect")}
        onOpenSettings={() => openDialog("settings")}
        onOpenDocs={() => setDrawerOpen(true)}
        showMenu={isTablet && !isDesktop}
      />

      {aiProblem && (
        <div className={`shrink-0 border-b ${aiProblem.status === "error" ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50"}`}>
          <div className={`mx-auto flex max-w-[1800px] flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs md:px-4 ${aiProblem.status === "error" ? "text-red-800" : "text-amber-900"}`}>
            <div className="flex min-w-0 items-start gap-2">
              <AlertTriangle size={14} className={`mt-0.5 shrink-0 ${aiProblem.status === "error" ? "text-danger" : "text-warn"}`} />
              <span className="min-w-0 break-words">
                <b>{aiProblem.status === "error" ? "AI connection issue:" : "AI connection not verified:"}</b>{" "}
                {aiProblem.message || (aiProblem.status === "error" ? "The connection test failed." : "Your AI provider is saved but hasn't been tested yet.")}{" "}
                <span className="font-medium">{aiProblem.instruction || (aiProblem.status === "error" ? "Open Settings and run “Test & save” to check the connection." : "Open Settings and click “Test & save” to verify your AI provider.")}</span>
                {(aiProblem.action_url || /dashboard|free-model data sharing/i.test(aiProblem.message || "")) && (
                  <> <a className="font-semibold underline" href={aiProblem.action_url || "https://tokenharbor.ai/dashboard"} target="_blank" rel="noopener noreferrer">{aiProblem.action_label || "Open dashboard"} →</a></>
                )}
              </span>
            </div>
            <Button variant="outline" size="sm" className="h-7 shrink-0 px-2.5 text-xs" onClick={() => openDialog("settings")}>
              {aiProblem.status === "error" ? "Fix in settings" : "Test connection"}
            </Button>
          </div>
        </div>
      )}

      <div className="mx-auto flex min-h-0 w-full max-w-[1800px] flex-1 flex-col gap-3 p-3 md:p-4">
        <SettingsDialog dialog={dialog} api={api} access={key} setAccess={setKey} cfg={cfg} setCfg={setCfg} mode={dialogMode} openSeq={dialogSeq} />

        <StatsBar docs={docs} filter={filter} onFilter={(k) => { setFilter(k); if (!isDesktop) setMobileTab("documents"); }} />

        {processing > 0 && (
          <div className="shrink-0">
            <p className="mb-1 text-xs text-muted">{processedCount} of {docs.length} documents processed</p>
            <progress className="h-1.5 w-full overflow-hidden rounded-full accent-brand" value={processedCount} max={docs.length} />
          </div>
        )}

        <main className="flex min-h-0 flex-1 flex-col">
          {isDesktop ? (
            <div ref={wsRef} className="flex min-h-0 flex-1 gap-2">
              {sidebarCollapsed ? (
                sidebar(true)
              ) : (
                <>
                  <div style={{ width: `${cols.p1}%` }} className="flex min-h-0 min-w-0 shrink-0 flex-col">{sidebar(false)}</div>
                  <Resizer which="left" />
                </>
              )}
              <div style={{ width: `${cols.p2}%` }} className="flex min-h-0 min-w-0 shrink-0 flex-col">{viewer}</div>
              <Resizer which="right" />
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">{details}</div>
            </div>
          ) : isTablet ? (
            <div className="flex min-h-0 flex-1 gap-2">
              <div className="flex min-h-0 min-w-[44%] flex-1 flex-col">{viewer}</div>
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">{details}</div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              <div role="tablist" aria-label="Workspace views" className="flex shrink-0 gap-1 rounded-xl border border-line bg-white p-1 shadow-card">
                {[["documents", "Documents", Files], ["preview", "Preview", Eye], ["details", "Details", FileText]].map(([k, lbl, Icon]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={mobileTab === k}
                    onClick={() => setMobileTab(k)}
                    className={cn(
                      "flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-[13px] font-medium transition-colors duration-150",
                      mobileTab === k ? "bg-brand-light text-brand" : "text-slate-600 hover:bg-slate-50"
                    )}
                  >
                    <Icon size={15} /> {lbl}
                  </button>
                ))}
              </div>
              <div className="flex min-h-0 flex-1 flex-col">
                {mobileTab === "documents" ? sidebar(false) : mobileTab === "preview" ? viewer : details}
              </div>
            </div>
          )}
        </main>
      </div>

      {isTablet && !isDesktop && drawerOpen && (
        <div className="fixed inset-0 z-40 flex bg-slate-900/35 p-3" onMouseDown={() => setDrawerOpen(false)}>
          <div className="flex min-h-0 w-[320px] max-w-[86vw] flex-col" onMouseDown={(e) => e.stopPropagation()}>
            {sidebar(false)}
          </div>
        </div>
      )}

      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
