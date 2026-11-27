import type { ReactNode } from "react";
import type { Rag } from "@/lib/types";

export const money = (n: number) =>
  n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `$${Math.round(n / 1_000)}K` : `$${n}`;

export const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function Card({ title, aside, children, className = "" }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-5 ${className}`}>
      {(title || aside) && (
        <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          {title && <h2 className="text-sm font-semibold text-ink">{title}</h2>}
          {aside && <div className="text-xs text-ink-2">{aside}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

const ragStyle: Record<Rag, { color: string; icon: ReactNode }> = {
  Green: {
    color: "var(--good)",
    icon: <path d="M3.5 6.2 5.2 8 8.6 4.2" fill="none" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />,
  },
  Amber: { color: "var(--warn)", icon: <path d="M6 3.2v3.3M6 8.4v.1" stroke="#0b0b0b" strokeWidth="1.6" strokeLinecap="round" /> },
  Red: { color: "var(--crit)", icon: <path d="M4 4l4 4M8 4 4 8" stroke="white" strokeWidth="1.6" strokeLinecap="round" /> },
};

/** Status never relies on colour alone: icon + text label. */
export function StatusBadge({ status, prefix }: { status: Rag; prefix?: string }) {
  const s = ragStyle[status];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink">
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
        <circle cx="6" cy="6" r="6" fill={s.color} />
        {s.icon}
      </svg>
      {prefix && <span className="text-ink-2">{prefix}</span>}
      {status}
    </span>
  );
}

export function StatTile({ label, value, note, tone }: { label: string; value: ReactNode; note?: ReactNode; tone?: "bad" | "good" }) {
  return (
    <div className="card p-5">
      <div className="text-xs text-ink-2">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-ink">{value}</div>
      {note && <div className={`mt-1 text-xs ${tone === "bad" ? "text-crit-ink" : tone === "good" ? "text-good-ink" : "text-ink-2"}`}>{note}</div>}
    </div>
  );
}

export function HeroFigure({ label, value, note }: { label: string; value: string; note?: ReactNode }) {
  return (
    <div className="card p-5">
      <div className="text-sm text-ink-2">{label}</div>
      <div className="mt-1 text-5xl font-semibold tracking-tight text-ink">{value}</div>
      {note && <div className="mt-2 text-sm text-ink-2">{note}</div>}
    </div>
  );
}

/** Progress meter with a "planned by today" marker: plan vs actual at a glance. */
export function PlanMeter({
  actual,
  planned,
  label,
  words = ["done", "planned"],
  overIsBad = false,
}: {
  actual: number;
  planned: number;
  label: string;
  words?: [string, string];
  overIsBad?: boolean;
}) {
  const bad = overIsBad ? actual > planned : actual < planned;
  const text = `${actual}% ${words[0]} · ${planned}% ${words[1]}`;
  return (
    <div>
      <div className="mb-1 flex justify-between gap-2 text-xs text-ink-2">
        <span>{label}</span>
        <span className="tabular shrink-0">
          <span className="font-semibold text-ink">{actual}%</span> {words[0]} · {planned}% {words[1]}
        </span>
      </div>
      <div className="relative h-2 rounded-full bg-accent-wash" role="img" aria-label={`${label}: ${text}`} title={text}>
        <div className="h-2 rounded-full" style={{ width: `${actual}%`, background: bad ? "var(--serious)" : "var(--accent)" }} />
        <div className="absolute -top-1 h-4 w-0.5 rounded bg-ink" style={{ left: `calc(${planned}% - 1px)` }} />
      </div>
    </div>
  );
}

export function UtilMeter({ pct }: { pct: number }) {
  const over = pct > 100;
  return (
    <div className="flex items-center gap-2" title={`${pct}% allocated`}>
      <div className="h-1.5 w-20 rounded-full bg-accent-wash">
        <div className="h-1.5 rounded-full" style={{ width: `${Math.min(pct, 100)}%`, background: over ? "var(--crit)" : "var(--accent)" }} />
      </div>
      <span className="tabular text-xs text-ink-2">{pct}%</span>
    </div>
  );
}

export function Pill({ children }: { children: ReactNode }) {
  return <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-xs text-ink-2">{children}</span>;
}
