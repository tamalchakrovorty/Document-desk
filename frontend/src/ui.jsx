// Shared UI primitives (Tailwind)
import { forwardRef } from "react";
import { cva } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
import { CheckCircle2, Clock, XCircle, Loader2, FileText, FileImage, FileSpreadsheet } from "lucide-react";

export const cn = (...a) => twMerge(...a);

const button = cva(
  "inline-flex items-center justify-center gap-1.5 rounded-[9px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "bg-brand text-white hover:bg-brand-hover",
        outline: "border border-line bg-white text-ink hover:bg-slate-50",
        ghost: "text-slate-600 hover:bg-slate-100 hover:text-ink",
        danger: "border border-red-200 bg-white text-red-600 hover:bg-red-50",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-9 px-3.5 text-sm",
        lg: "h-10 px-4 text-sm",
        icon: "h-9 w-9 p-0",
        iconSm: "h-8 w-8 p-0",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  }
);
export const Button = ({ variant, size, className, type = "button", ...p }) => (
  <button type={type} className={twMerge(button({ variant, size }), className)} {...p} />
);

export const IconButton = ({ className, ...p }) => (
  <Button variant="ghost" size="icon" className={cn("rounded-[9px]", className)} {...p} />
);

const fieldCls = (invalid) =>
  cn(
    "h-9 w-full rounded-[9px] border bg-white px-3 text-sm text-ink placeholder:text-slate-400 transition-colors duration-150",
    "focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20",
    "disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500",
    invalid ? "border-amber-300 bg-amber-50/70 focus:border-amber-400 focus:ring-amber-200" : "border-line"
  );

export const Input = forwardRef(({ className, invalid, ...p }, ref) => (
  <input ref={ref} className={twMerge(fieldCls(invalid), className)} {...p} />
));

export const Select = forwardRef(({ className, invalid, ...p }, ref) => (
  <select ref={ref} className={twMerge(fieldCls(invalid), "pr-8", className)} {...p} />
));

export const Card = forwardRef(({ className, ...p }, ref) => (
  <div ref={ref} className={cn("rounded-[14px] border border-line bg-white shadow-card", className)} {...p} />
));

export const Skeleton = ({ className }) => (
  <div className={cn("animate-pulse rounded-md bg-slate-200/70", className)} aria-hidden="true" />
);

export const statusMeta = {
  completed: { dot: "bg-ok", label: "Completed", text: "text-emerald-700", pill: "bg-emerald-50 text-emerald-700", icon: CheckCircle2 },
  needs_review: { dot: "bg-warn", label: "Needs review", text: "text-amber-700", pill: "bg-amber-50 text-amber-800", icon: Clock },
  failed: { dot: "bg-danger", label: "Failed", text: "text-red-600", pill: "bg-red-50 text-red-700", icon: XCircle },
  queued: { dot: "bg-slate-400", label: "Queued", text: "text-slate-500", pill: "bg-slate-100 text-slate-600", icon: Clock },
  processing: { dot: "bg-sky-500 animate-pulse", label: "Processing", text: "text-sky-700", pill: "bg-sky-50 text-sky-700", icon: Loader2 },
};

export const StatusDot = ({ status }) => {
  const m = statusMeta[status] || statusMeta.queued;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("h-2 w-2 shrink-0 rounded-full", m.dot)} />
      <span className={cn("text-xs font-medium", m.text)}>{m.label}</span>
    </span>
  );
};

export const StatusBadge = ({ status }) => {
  const m = statusMeta[status] || statusMeta.queued;
  const Icon = m.icon;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", m.pill)}>
      <Icon size={13} className={status === "processing" ? "animate-spin" : ""} />
      {m.label}
    </span>
  );
};

export const fileKind = (name = "") => {
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "pdf") return { kind: "pdf", color: "text-red-500" };
  if (["jpg", "jpeg", "png", "tif", "tiff", "webp"].includes(ext)) return { kind: "image", color: "text-violet-500" };
  if (["csv", "xlsx", "xls", "ods"].includes(ext)) return { kind: "sheet", color: "text-emerald-600" };
  return { kind: "other", color: "text-slate-500" };
};

export const FileIcon = ({ name, size = 20, className }) => {
  const { kind, color } = fileKind(name);
  const Icon = kind === "pdf" ? FileText : kind === "image" ? FileImage : kind === "sheet" ? FileSpreadsheet : FileText;
  return <Icon size={size} className={cn("shrink-0", color, className)} strokeWidth={1.8} />;
};
