import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle, ArrowRight, CheckCircle2, Download, Save, Check, Plus, Trash2, Loader2,
  RefreshCw, CalendarDays, FileSearch,
} from "lucide-react";
import { Button, Input, Select, StatusBadge, Card, Skeleton, cn } from "./ui";

const FIELD_KEYS = ["document_type", "invoice_number", "invoice_date", "supplier_name", "customer_name", "currency", "subtotal", "tax", "discount", "shipping", "total", "line_items"];

const pretty = (s) => {
  const str = String(s ?? "");
  return str.charAt(0).toUpperCase() + str.slice(1).replaceAll("_", " ");
};

function computeHighlights(doc) {
  const fields = new Set();
  const lines = new Set();
  const addFromText = (text) => {
    const low = String(text).toLowerCase();
    for (const k of FIELD_KEYS) {
      if (k === "line_items") {
        if (low.includes("line item") || low.includes("line_items")) fields.add(k);
        continue;
      }
      if (low.includes(k.replaceAll("_", " ")) || low.includes(k)) fields.add(k);
    }
  };
  for (const e of doc?.errors || []) {
    const low = String(e).toLowerCase();
    if (low.includes("subtotal + tax")) ["subtotal", "tax", "total"].forEach((f) => fields.add(f));
    const m = low.match(/^line (\d+)/);
    if (m) { lines.add(Number(m[1]) - 1); fields.add("line_items"); }
    addFromText(e);
  }
  for (const c of doc?.cross_checks || []) {
    for (const m of c.mismatches || []) {
      if (m === "line_items") fields.add("line_items");
      else addFromText(m);
    }
  }
  return { fields, lines };
}

function Field({ label, k, form, setForm, highlights, icon: Icon, placeholder = "Not found" }) {
  const invalid = highlights.fields.has(k);
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[13px] font-medium text-slate-600">{label}</span>
      <div className="relative">
        <Input
          value={form[k] ?? ""}
          invalid={invalid}
          placeholder={placeholder}
          onChange={(e) => setForm({ ...form, [k]: e.target.value || null })}
          className={Icon ? "pr-9" : ""}
        />
        {Icon && <Icon size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />}
      </div>
    </label>
  );
}

function NumField({ label, k, form, setForm, highlights, strong }) {
  const invalid = highlights.fields.has(k);
  return (
    <div className={cn("flex items-center justify-between gap-3", strong && "rounded-xl bg-brand-light px-3 py-2.5")}>
      <label htmlFor={`f-${k}`} className={cn("text-sm", strong ? "font-semibold text-ink" : "text-slate-600")}>{label}</label>
      <Input
        id={`f-${k}`}
        inputMode="decimal"
        value={form[k] ?? ""}
        invalid={invalid}
        placeholder="—"
        onChange={(e) => setForm({ ...form, [k]: e.target.value || null })}
        className={cn("w-40 text-right tabular-nums", strong && "h-10 border-brand/30 bg-white text-base font-bold")}
      />
    </div>
  );
}

export default function DetailsPanel({ doc, form, setForm, dirty, saving, loadingDoc, docs, onSave, onExport, onCompare, onRetry }) {
  const [showCompare, setShowCompare] = useState(false);
  const compareRef = useRef(null);
  const highlights = useMemo(() => computeHighlights(doc), [doc]);
  const errors = doc?.errors || [];

  const focusCompare = () => {
    setShowCompare(true);
    setTimeout(() => { compareRef.current?.focus(); compareRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, 30);
  };

  const item = (n, c, v) => setForm({ ...form, line_items: form.line_items.map((r, i) => (i === n ? { ...r, [c]: v } : r)) });
  const addItem = () => setForm({ ...form, line_items: [...form.line_items, {}] });
  const removeItem = (n) => setForm({ ...form, line_items: form.line_items.filter((_, i) => i !== n) });

  const header = (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-3">
      <div className="flex min-w-0 items-center gap-2">
        <h2 className="truncate text-[17px] font-semibold tracking-tight text-ink">Extracted details</h2>
        {dirty && form && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800" title="You have unsaved changes">
            <span className="h-1.5 w-1.5 rounded-full bg-warn" /> Unsaved
          </span>
        )}
      </div>
      {doc && <StatusBadge status={doc.status} />}
    </div>
  );

  return (
    <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {header}

      {!doc ? (
        <div className="grid min-h-0 flex-1 place-items-center p-6">
          <div className="max-w-xs text-center">
            <span className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-brand-light text-brand">
              <FileSearch size={26} strokeWidth={1.8} />
            </span>
            <h3 className="text-base font-semibold text-ink">Nothing to review yet</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted">Select a document to see and edit its extracted information.</p>
          </div>
        </div>
      ) : loadingDoc && !form && !["failed"].includes(doc.status) ? (
        <div className="min-h-0 flex-1 space-y-4 p-4" aria-label="Loading document">
          <Skeleton className="h-16 w-full rounded-xl" />
          <div className="grid grid-cols-2 gap-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
      ) : doc.status === "failed" && !form ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="rounded-xl border border-red-200 bg-red-50 p-4">
            <div className="flex items-start gap-2.5">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-danger" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-red-800">Processing failed</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs leading-relaxed text-red-700">
                  {(errors.length ? errors : ["Unknown error"]).map((e, i) => <li key={i}>{pretty(e)}</li>)}
                </ul>
              </div>
            </div>
            <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
              <RefreshCw size={14} /> Retry processing
            </Button>
          </div>
        </div>
      ) : !form ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="flex items-center gap-2 rounded-xl border border-line bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
            <Loader2 size={16} className="animate-spin text-brand" />
            Processing document — results appear here automatically.
          </div>
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
            <Skeleton className="h-32 w-full rounded-xl" />
            <Skeleton className="h-28 w-full rounded-xl" />
          </div>
        </div>
      ) : (
        <>
          <div className="scroll-thin min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
            {errors.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 gap-2">
                    <AlertTriangle size={17} className="mt-0.5 shrink-0 text-warn" />
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-amber-900">{errors.length === 1 ? "1 item needs review" : `${errors.length} items need review`}</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs leading-relaxed text-amber-900/90">
                        {errors.map((e, i) => <li key={i}>{pretty(e)}</li>)}
                      </ul>
                    </div>
                  </div>
                  {docs.length > 1 && (
                    <button type="button" onClick={focusCompare} className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-brand hover:underline">
                      Compare <ArrowRight size={13} />
                    </button>
                  )}
                </div>
              </div>
            )}

            {(doc.cross_checks || []).map((c, i) => {
              const match = c.status === "match";
              return (
                <div key={i} className={cn("flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed", match ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900")}>
                  {match ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <AlertTriangle size={15} className="mt-0.5 shrink-0" />}
                  <span>
                    Compared with <b>{c.name}</b>: {pretty(c.status)}
                    {c.mismatches?.length > 0 && ` (${c.mismatches.map(pretty).join(", ")})`}
                  </span>
                </div>
              );
            })}

            <section>
              <h3 className="mb-2 text-sm font-semibold text-ink">Document information</h3>
              <div className="grid grid-cols-2 gap-3">
                <label className="block min-w-0">
                  <span className="mb-1 block text-[13px] font-medium text-slate-600">Document type</span>
                  <Select value={form.document_type || "invoice"} invalid={highlights.fields.has("document_type")} onChange={(e) => setForm({ ...form, document_type: e.target.value })}>
                    <option value="invoice">Invoice</option>
                    <option value="receipt">Receipt</option>
                  </Select>
                </label>
                <Field label={form.document_type === "receipt" ? "Receipt number" : "Invoice number"} k="invoice_number" form={form} setForm={setForm} highlights={highlights} />
                <Field label="Invoice date" k="invoice_date" form={form} setForm={setForm} highlights={highlights} icon={CalendarDays} />
                <Field label="Currency" k="currency" form={form} setForm={setForm} highlights={highlights} placeholder="e.g. USD" />
              </div>
            </section>

            <section>
              <h3 className="mb-2 text-sm font-semibold text-ink">Supplier & customer</h3>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Supplier name" k="supplier_name" form={form} setForm={setForm} highlights={highlights} />
                <Field label="Customer name" k="customer_name" form={form} setForm={setForm} highlights={highlights} />
              </div>
            </section>

            <section>
              <h3 className="mb-2 text-sm font-semibold text-ink">Line items</h3>
              <div className={cn("scroll-thin relative overflow-x-auto rounded-xl border", highlights.fields.has("line_items") ? "border-amber-200" : "border-line")}>
                <table className="w-full min-w-[320px] table-fixed border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-line bg-slate-50/80 text-left text-xs font-medium text-muted">
                      <th className="w-auto px-2 py-2 font-medium">Description</th>
                      <th className="w-[52px] px-1.5 py-2 text-right font-medium">Qty</th>
                      <th className="w-[80px] px-1.5 py-2 text-right font-medium">Unit price</th>
                      <th className="w-[78px] px-1.5 py-2 text-right font-medium">Amount</th>
                      <th className="w-[30px] px-1 py-2"><span className="sr-only">Remove</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.line_items.length === 0 && (
                      <tr><td colSpan={5} className="px-3 py-4 text-center text-xs text-muted">No line items extracted.</td></tr>
                    )}
                    {form.line_items.map((r, n) => {
                      const rowInvalid = highlights.lines.has(n);
                      return (
                        <tr key={n} className={cn("border-b border-slate-100 last:border-0 transition-colors", rowInvalid ? "bg-amber-50/70" : "hover:bg-slate-50/60")}>
                          <td className="px-1.5 py-1">
                            <Input aria-label={`Description row ${n + 1}`} value={r.description ?? ""} invalid={rowInvalid} placeholder="Description"
                              onChange={(e) => item(n, "description", e.target.value)}
                              className="h-8 border-transparent bg-transparent px-1.5 shadow-none focus:border-brand focus:bg-white" />
                          </td>
                          <td className="px-1.5 py-1">
                            <Input aria-label={`Quantity row ${n + 1}`} inputMode="decimal" value={r.quantity ?? ""} invalid={rowInvalid} placeholder="0"
                              onChange={(e) => item(n, "quantity", e.target.value)}
                              className="h-8 border-transparent bg-transparent px-1.5 text-right tabular-nums shadow-none focus:border-brand focus:bg-white" />
                          </td>
                          <td className="px-1.5 py-1">
                            <Input aria-label={`Unit price row ${n + 1}`} inputMode="decimal" value={r.unit_price ?? ""} invalid={rowInvalid} placeholder="0"
                              onChange={(e) => item(n, "unit_price", e.target.value)}
                              className="h-8 border-transparent bg-transparent px-1.5 text-right tabular-nums shadow-none focus:border-brand focus:bg-white" />
                          </td>
                          <td className="px-1.5 py-1">
                            <Input aria-label={`Amount row ${n + 1}`} inputMode="decimal" value={r.amount ?? ""} invalid={rowInvalid} placeholder="0"
                              onChange={(e) => item(n, "amount", e.target.value)}
                              className="h-8 border-transparent bg-transparent px-1.5 text-right font-medium tabular-nums shadow-none focus:border-brand focus:bg-white" />
                          </td>
                          <td className="px-1 py-1">
                            <button type="button" aria-label={`Remove line item ${n + 1}`} title="Remove line item" onClick={() => removeItem(n)}
                              className="grid h-7 w-7 place-items-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-danger">
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Button variant="outline" size="sm" className="mt-2" onClick={addItem}>
                <Plus size={14} /> Add line item
              </Button>
            </section>

            <section>
              <h3 className="mb-1.5 text-sm font-semibold text-ink">Financial summary</h3>
              <div className="space-y-1.5">
                <NumField label="Subtotal" k="subtotal" form={form} setForm={setForm} highlights={highlights} />
                <NumField label="Tax" k="tax" form={form} setForm={setForm} highlights={highlights} />
                <NumField label="Discount" k="discount" form={form} setForm={setForm} highlights={highlights} />
                <NumField label="Shipping" k="shipping" form={form} setForm={setForm} highlights={highlights} />
                <div className="pt-1"><NumField label="Grand total" k="total" form={form} setForm={setForm} highlights={highlights} strong /></div>
              </div>
            </section>

            {docs.length > 1 && (
              <section>
                <label htmlFor="cross-select" className="mb-1 block text-[13px] font-medium text-slate-600">Cross-check against another document</label>
                <Select
                  id="cross-select"
                  ref={compareRef}
                  value=""
                  onChange={(e) => { if (e.target.value) onCompare(e.target.value); }}
                >
                  <option value="">{showCompare ? "Choose a document to compare…" : "Choose a document…"}</option>
                  {docs.filter((d) => d.id !== doc.id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </section>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2 border-t border-line bg-white px-3 py-2.5">
            <Button variant="outline" className="flex-1 px-2 text-[13px]" onClick={onExport} title="Export extracted data as JSON">
              <Download size={15} /> Export
            </Button>
            <Button variant="outline" className="flex-1 px-2 text-[13px]" disabled={saving || !dirty} onClick={() => onSave("draft")} title={dirty ? "Save your corrections" : "No unsaved changes"}>
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save draft
            </Button>
            <Button className="flex-1 px-2 text-[13px]" disabled={saving} onClick={() => onSave("approve")} title="Save corrections and approve (approval status isn't persisted by the backend yet)">
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Check size={16} />} Approve
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}
