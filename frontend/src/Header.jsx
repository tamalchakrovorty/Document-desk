import { Settings, Sparkles, PanelLeft } from "lucide-react";
import { Button, IconButton } from "./ui";

function Logo() {
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="6" y="3" width="17" height="22" rx="4" fill="#4f46e5" />
      <rect x="12" y="9" width="15" height="20" rx="4" fill="#c7d2fe" />
      <path d="M16 15h7M16 19h5" stroke="#4f46e5" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export default function Header({ cfg, onConnectAI, onOpenSettings, onOpenDocs, showMenu }) {
  const connected = !!cfg?.base_url;
  const health = cfg?.health;
  const status = !connected ? "basic" : health?.status === "ok" ? "ok" : health?.status === "error" ? "error" : "unverified";
  const dot = { ok: "bg-ok", error: "bg-danger", unverified: "bg-warn", basic: "bg-slate-400" }[status];
  const label = { ok: `AI: ${cfg?.model || ""}`, error: "AI: connection issue", unverified: "AI: not verified", basic: "Basic mode" }[status];
  const title = {
    ok: `AI provider connected — ${cfg?.model || ""}`,
    error: `Connection issue: ${health?.message || "Connection test failed"}${health?.instruction ? " — " + health.instruction : ""}`,
    unverified: health?.instruction ? `AI connection not verified — ${health.instruction}` : "AI provider saved but the connection hasn't been tested yet",
    basic: "No AI provider connected — using basic extraction",
  }[status];
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-white px-3 md:px-5">
      <div className="flex min-w-0 items-center gap-2.5">
        {showMenu && (
          <IconButton aria-label="Open documents" title="Open documents" onClick={onOpenDocs} className="-ml-1">
            <PanelLeft size={18} />
          </IconButton>
        )}
        <Logo />
        <span className="truncate text-[17px] font-bold tracking-tight text-ink">Care Guide</span>
        <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden="true" />
        <span className="hidden truncate text-[15px] text-slate-600 sm:block">Intelligent Document desk</span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 md:gap-2.5">
        <div className="flex min-w-0 items-center gap-2 text-sm" title={title}>
          <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
          <span className={`hidden max-w-[10rem] truncate sm:block lg:max-w-[16rem] ${status === "error" ? "font-medium text-red-600" : status === "unverified" ? "font-medium text-amber-700" : "text-slate-600"}`}>{label}</span>
        </div>
        {cfg && !connected && (
          <Button variant="outline" size="md" onClick={onConnectAI} aria-label="Connect AI provider" className="h-9 rounded-[9px] border-brand/40 px-3 text-brand hover:bg-brand-light">
            <Sparkles size={15} />
            <span className="hidden sm:inline">Connect AI</span>
            <span className="sm:hidden">AI</span>
          </Button>
        )}
        <IconButton aria-label="Settings" title="Settings" onClick={onOpenSettings}>
          <Settings size={19} />
        </IconButton>
        <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-full bg-brand-light text-xs font-semibold text-brand">CG</span>
      </div>
    </header>
  );
}
