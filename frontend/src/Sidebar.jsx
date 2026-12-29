import { useEffect, useMemo, useRef, useState } from "react";
import { PanelLeftClose, PanelLeftOpen, Upload, Search, X, Loader2, ChevronDown, Check } from "lucide-react";
import { Button, FileIcon, StatusDot, Skeleton, cn } from "./ui";

function CategoryFilter({ schema, value, onChange }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => { if (!boxRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const cats = (schema?.categories || []).filter((c) => (c.types || []).length > 0);
  const selected = value ? (cats.find((c) => c.id === value)?.label || value) : "All categories";
  const pick = (v) => { onChange(v); setOpen(false); };

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Filter by category"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex h-9 w-full items-center justify-between gap-2 rounded-[9px] border bg-white px-3 text-sm transition-colors duration-150",
          open ? "border-brand ring-2 ring-brand/20" : "border-line hover:bg-slate-50",
          value ? "text-ink" : "text-slate-500"
        )}
      >
        <span className="truncate">{selected}</span>
        <span className="flex shrink-0 items-center gap-1">
          {value && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear category filter"
              title="Clear category filter"
              onClick={(e) => { e.stopPropagation(); pick(""); }}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
            >
              <X size={13} />
            </span>
          )}
          <ChevronDown size={14} className={cn("text-slate-400 transition-transform", open && "rotate-180")} />
        </span>
      </button>
      {open && (
        <div role="listbox" aria-label="Categories" className="scroll-thin absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-xl border border-line bg-white p-1 shadow-float">
          <button
            type="button"
            role="option"
            aria-selected={!value}
            onClick={() => pick("")}
            className={cn("flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs", !value ? "bg-brand-light font-semibold text-brand" : "text-slate-600 hover:bg-slate-50")}
          >
            All categories {!value && <Check size={13} />}
          </button>
          {cats.map((c) => (
            <button
              key={c.id}
              type="button"
              role="option"
              aria-selected={value === c.id}
              onClick={() => pick(c.id)}
              className={cn("flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs", value === c.id ? "bg-brand-light font-semibold text-brand" : "text-slate-700 hover:bg-slate-50")}
            >
              <span className="truncate">{c.label}</span>
              {value === c.id && <Check size={13} className="shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function TypeFilter({ schema, value, onChange, category }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const boxRef = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => { if (!boxRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    setTimeout(() => searchRef.current?.focus(), 0);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (schema?.categories || [])
      .filter((c) => (c.types || []).length > 0 && (!category || c.id === category))
      .map((c) => ({
        ...c,
        types: (c.types || []).map((tid) => ({ tid, label: schema?.types?.[tid]?.label || tid }))
          .filter((t) => !q || t.label.toLowerCase().includes(q) || t.tid.includes(q) || c.label.toLowerCase().includes(q)),
      }))
      .filter((c) => c.types.length > 0);
  }, [schema, query, category]);

  const selectedLabel = value ? (schema?.types?.[value]?.label || value) : "All document types";
  const pick = (v) => { onChange(v); setOpen(false); setQuery(""); };

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Filter by document type"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex h-9 w-full items-center justify-between gap-2 rounded-[9px] border bg-white px-3 text-sm transition-colors duration-150",
          open ? "border-brand ring-2 ring-brand/20" : "border-line hover:bg-slate-50",
          value ? "text-ink" : "text-slate-500"
        )}
      >
        <span className="truncate">{selectedLabel}</span>
        <span className="flex shrink-0 items-center gap-1">
          {value && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear type filter"
              title="Clear type filter"
              onClick={(e) => { e.stopPropagation(); pick(""); }}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
            >
              <X size={13} />
            </span>
          )}
          <ChevronDown size={14} className={cn("text-slate-400 transition-transform", open && "rotate-180")} />
        </span>
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-line bg-white shadow-float">
          <div className="border-b border-line p-1.5">
            <div className="relative">
              <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search types…"
                aria-label="Search document types"
                className="h-8 w-full rounded-lg border border-line bg-white pl-8 pr-2 text-xs text-ink placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              />
            </div>
          </div>
          <div role="listbox" aria-label="Document types" className="scroll-thin max-h-64 overflow-y-auto p-1">
            <button
              type="button"
              role="option"
              aria-selected={!value}
              onClick={() => pick("")}
              className={cn("flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs", !value ? "bg-brand-light font-semibold text-brand" : "text-slate-600 hover:bg-slate-50")}
            >
              All document types {!value && <Check size={13} />}
            </button>
            {groups.length === 0 && <p className="px-2 py-3 text-center text-xs text-muted">No types match.</p>}
            {groups.map((c) => (
              <div key={c.id} className="mt-1">
                <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{c.label}</p>
                {c.types.map((t) => (
                  <button
                    key={t.tid}
                    type="button"
                    role="option"
                    aria-selected={value === t.tid}
                    onClick={() => pick(t.tid)}
                    className={cn("flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs", value === t.tid ? "bg-brand-light font-semibold text-brand" : "text-slate-700 hover:bg-slate-50")}
                  >
                    <span className="truncate">{t.label}</span>
                    {value === t.tid && <Check size={13} className="shrink-0" />}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Sidebar({ docs, totalDocs, filter, loading, uploading, search, onSearch, sem, onSem, onUpload, onOpen, selectedId, collapsed, onToggleCollapse, onMore, schema, typeFilter, onTypeFilter, categoryFilter, onCategoryFilter }) {
  const inputRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);

  const pick = () => inputRef.current?.click();
  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) onUpload(e.dataTransfer.files);
  };
  const dragProps = {
    onDragOver: (e) => { e.preventDefault(); setDragOver(true); },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false); },
    onDrop,
  };

  if (collapsed) {
    return (
      <div className="flex w-14 shrink-0 flex-col items-center gap-1.5 rounded-[14px] border border-line bg-white py-2 shadow-card">
        <Button variant="ghost" size="icon" aria-label="Expand document sidebar" title="Expand documents" onClick={onToggleCollapse}>
          <PanelLeftOpen size={18} />
        </Button>
        <Button variant="primary" size="icon" aria-label="Upload documents" title="Upload documents" onClick={pick}>
          <Upload size={17} />
        </Button>
        <input ref={inputRef} type="file" multiple className="sr-only" onChange={(e) => { if (e.target.files?.length) onUpload(e.target.files); e.target.value = ""; }} />
      </div>
    );
  }

  return (
    <div
      {...dragProps}
      className={cn(
        "relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[14px] border bg-white shadow-card transition-colors duration-150",
        dragOver ? "border-brand ring-2 ring-brand/20" : "border-line"
      )}
    >
      {dragOver && (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-[14px] bg-brand-light/80">
          <div className="flex flex-col items-center gap-1.5 text-sm font-semibold text-brand">
            <Upload size={26} />
            Drop files to upload
          </div>
        </div>
      )}

      <div className="flex shrink-0 items-center justify-between px-4 pb-2 pt-3.5">
        <h2 className="text-[17px] font-semibold tracking-tight text-ink">Documents</h2>
        <Button variant="ghost" size="iconSm" aria-label="Collapse document sidebar" title="Collapse sidebar" onClick={onToggleCollapse}>
          <PanelLeftClose size={18} />
        </Button>
      </div>

      <div className="shrink-0 space-y-2 px-3 pb-2">
        <Button onClick={pick} disabled={uploading} className="h-10 w-full">
          {uploading ? <Loader2 size={17} className="animate-spin" /> : <Upload size={17} />}
          {uploading ? "Uploading…" : "Upload documents"}
        </Button>
        <input ref={inputRef} type="file" multiple className="sr-only" onChange={(e) => { if (e.target.files?.length) onUpload(e.target.files); e.target.value = ""; }} />

        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Search documents"
            aria-label="Search documents"
            className="h-9 w-full rounded-[9px] border border-line bg-white pl-9 pr-8 text-sm text-ink placeholder:text-slate-400 transition-colors duration-150 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
          {search && (
            <button type="button" aria-label="Clear search" title="Clear search" onClick={() => onSearch("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-ink">
              <X size={14} />
            </button>
          )}
        </div>

        <CategoryFilter schema={schema} value={categoryFilter || ""} onChange={onCategoryFilter} />

        <TypeFilter schema={schema} value={typeFilter} onChange={onTypeFilter} category={categoryFilter} />

        <label className="flex items-center gap-2 px-0.5 text-xs font-medium text-muted">
          <input type="checkbox" checked={sem} onChange={(e) => onSem(e.target.checked)} className="h-3.5 w-3.5 rounded border-line accent-[#4f46e5]" />
          Search by meaning
        </label>
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {loading ? (
          <div className="space-y-2 p-1.5">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-2.5 px-1 py-1">
                <Skeleton className="h-5 w-5" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3 w-3/4" />
                  <Skeleton className="h-2.5 w-1/3" />
                </div>
              </div>
            ))}
          </div>
        ) : docs.length === 0 ? (
          <div className="px-3 py-8 text-center">
            {(() => {
              const empty = totalDocs === 0 && !search && !typeFilter && !categoryFilter && (filter || "all") === "all";
              return (
                <>
                  <p className="text-sm font-medium text-slate-600">{empty ? "No documents yet" : "No matching documents"}</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    {empty ? "Upload a PDF, image or spreadsheet to start extracting details." : "Try a different search or filter."}
                  </p>
                </>
              );
            })()}
          </div>
        ) : (
          <ul className="space-y-0.5" role="listbox" aria-label="Documents">
            {docs.map((d) => {
              const active = d.id === selectedId;
              return (
                <li key={d.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    title={d.name}
                    onClick={() => onOpen(d.id)}
                    className={cn(
                      "relative flex w-full items-start gap-2.5 rounded-[10px] px-2.5 py-2 text-left transition-colors duration-150",
                      active ? "bg-brand-light before:absolute before:bottom-1.5 before:left-0 before:top-1.5 before:w-[3px] before:rounded-r before:bg-brand" : "hover:bg-slate-50"
                    )}
                  >
                    <FileIcon name={d.name} size={20} className="mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-sm text-ink", active ? "font-semibold" : "font-medium")}>{d.name}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <StatusDot status={d.status} />
                        {d.document_type && (
                          <span className="max-w-full truncate rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500" title={d.document_type}>
                            {schema?.types?.[d.document_type]?.label || d.document_type.replaceAll("_", " ")}
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {!loading && onMore && (
          <Button variant="outline" size="sm" className="mt-2 w-full" onClick={onMore}>Load more</Button>
        )}
      </div>
    </div>
  );
}
