import { cn } from "@/lib/utils";

/** KedaiOS mark: a stitched brain made of connected nodes (the Frankenstein idea). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden>
      <defs>
        <linearGradient id="kg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#6d28d9" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#kg)" />
      <path d="M10 11.5c0-2 1.6-3.5 3.6-3.5 1 0 1.8.4 2.4 1 .6-.6 1.4-1 2.4-1 2 0 3.6 1.5 3.6 3.5 1.3.5 2 1.6 2 3 0 1.1-.5 2-1.3 2.6.3.5.4 1 .4 1.5 0 1.9-1.5 3.4-3.4 3.4-.6 1.2-1.9 2-3.3 2-.9 0-1.7-.3-2.4-.9-.6.6-1.5.9-2.4.9-1.4 0-2.7-.8-3.3-2C6.5 22 5 20.5 5 18.6c0-.5.1-1 .4-1.5-.8-.6-1.3-1.5-1.3-2.6 0-1.4.8-2.5 2-3z" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" transform="translate(2.9 0)" />
      <path d="M16 9v15" stroke="#fff" strokeWidth="1.4" strokeDasharray="1.6 1.6" />
      <circle cx="12" cy="15" r="1.3" fill="#fff" />
      <circle cx="20" cy="13" r="1.3" fill="#fff" />
      <circle cx="20.5" cy="19" r="1.3" fill="#fff" />
      <path d="M12 15l4 -2M16 13l4 0M16 18l4.5 1" stroke="#fff" strokeWidth="1" opacity=".85" />
    </svg>
  );
}

export function Logo({ collapsed }: { collapsed?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark />
      {!collapsed ? (
        <div className="leading-tight">
          <div className="text-[15px] font-semibold tracking-tight text-white">KedaiOS</div>
          <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-400">Business Brain</div>
        </div>
      ) : null}
    </div>
  );
}
