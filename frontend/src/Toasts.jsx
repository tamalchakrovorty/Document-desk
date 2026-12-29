import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

const styles = {
  success: { icon: CheckCircle2, cls: "border-emerald-200 bg-white text-ink", iconCls: "text-ok" },
  error: { icon: AlertCircle, cls: "border-red-200 bg-white text-ink", iconCls: "text-danger" },
  info: { icon: Info, cls: "border-line bg-white text-ink", iconCls: "text-brand" },
};

export default function Toasts({ toasts, onDismiss }) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex w-[min(26rem,92vw)] -translate-x-1/2 flex-col gap-2 md:left-auto md:right-4 md:translate-x-0">
      {toasts.map((t) => {
        const m = styles[t.kind] || styles.info;
        const Icon = m.icon;
        return (
          <div key={t.id} className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm shadow-float ${m.cls}`} role="status">
            <Icon size={17} className={`mt-0.5 shrink-0 ${m.iconCls}`} />
            <p className="flex-1 break-words leading-snug">{t.text}</p>
            <button type="button" aria-label="Dismiss notification" onClick={() => onDismiss(t.id)} className="-mr-1 rounded-md p-0.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-ink">
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
