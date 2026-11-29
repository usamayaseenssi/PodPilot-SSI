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

