import { FileText, Clock, CheckCircle2, XCircle } from "lucide-react";

const cards = [
  { key: "all", label: "Documents", icon: FileText, iconCls: "bg-brand-light text-brand", ringCls: "border-brand ring-2 ring-brand/15" },
  { key: "needs_review", label: "Needs review", icon: Clock, iconCls: "bg-amber-50 text-warn", ringCls: "border-amber-400 ring-2 ring-amber-100" },
  { key: "completed", label: "Completed", icon: CheckCircle2, iconCls: "bg-emerald-50 text-ok", ringCls: "border-emerald-400 ring-2 ring-emerald-100" },
  { key: "failed", label: "Failed", icon: XCircle, iconCls: "bg-red-50 text-danger", ringCls: "border-red-400 ring-2 ring-red-100" },
];

export default function StatsBar({ docs, filter, onFilter }) {
  const count = (key) => (key === "all" ? docs.length : docs.filter((d) => d.status === key).length);
  return (
    <div className="grid shrink-0 grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
      {cards.map(({ key, label, icon: Icon, iconCls, ringCls }) => {
        const active = filter === key;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={active}
            onClick={() => onFilter(key)}
            className={`flex items-center gap-3 rounded-[14px] border bg-white px-3 py-2.5 text-left shadow-card transition-all duration-150 hover:-translate-y-px hover:shadow-float md:px-4 md:py-3 ${active ? ringCls : "border-line"}`}
          >
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl md:h-11 md:w-11 ${iconCls}`}>
              <Icon size={20} strokeWidth={1.9} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-medium text-muted">{label}</span>
              <span className="block text-2xl font-bold leading-tight tabular-nums text-ink">{count(key)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
