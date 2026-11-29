import Link from "next/link";
// Shared building blocks for the SaaS-style pages: page header, cards, KPI cards and tiny charts.
// The tiny charts are plain SVG so they render on the server with no client JavaScript.
import type { ReactNode } from "react";

export function PageHeader({ eyebrow, title, subtitle, actions }: { eyebrow?: ReactNode; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-sm text-ink-2">{eyebrow}</div>}
        <h1 className="text-2xl font-semibold tracking-tight text-balance text-ink sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-pretty text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({ title, subtitle, action, children, className = "", pad = true }: { title?: ReactNode; subtitle?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`card min-w-0 ${pad ? "p-5" : ""} ${className}`}>
      {(title || action) && (
        <div className={`mb-4 flex items-start justify-between gap-3 ${pad ? "" : "px-5 pt-5"}`}>
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-ink-2">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

type Tone = "neutral" | "bad" | "good" | "warn";
const TONE_TEXT: Record<Tone, string> = { neutral: "text-ink", bad: "text-crit-ink", good: "text-good-ink", warn: "text-warn-ink" };
const TONE_CHIP: Record<Tone, string> = {
  neutral: "bg-surface-2 text-ink-2",
  bad: "bg-crit/10 text-crit-ink",
  good: "bg-good/10 text-good-ink",
  warn: "bg-warn/15 text-warn-ink",
};

/** KPI card: label, big value, a status chip, and a small visual underneath. */
export function KpiCard({ label, value, tone = "neutral", chip, visual, foot, href }: { label: string; value: ReactNode; tone?: Tone; chip?: ReactNode; visual?: ReactNode; foot?: ReactNode; href?: string }) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-ink-2">{label}</span>
        {chip && <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${TONE_CHIP[tone]}`}>{chip}</span>}
      </div>
      <div className={`tabular mt-2 text-[30px] leading-none font-semibold tracking-tight ${TONE_TEXT[tone]}`}>{value}</div>
      {visual && <div className="mt-4">{visual}</div>}
      {foot && <div className="mt-3 text-xs text-ink-2">{foot}</div>}
    </>
  );
  return href ? (
    <Link href={href} className="card flex min-w-0 flex-col p-5 transition hover:border-accent">
      {body}
    </Link>
  ) : (
    <div className="card flex min-w-0 flex-col p-5">{body}</div>
  );
}

/** Done vs planned on one track: the bar is done, the tick is where the plan says we should be by today. */
export function ProgressTrack({ done, planned, label }: { done: number; planned: number; label?: string }) {
  return (
    <div className="relative h-2 rounded-full bg-surface-2" role="img" aria-label={label ?? `${done}% done, ${planned}% planned by today`}>
      <div className={`h-2 rounded-full ${done < planned ? "bg-warn" : "bg-good"}`} style={{ width: `${Math.min(100, Math.max(0, done))}%` }} />
      <div className="absolute -top-1 h-4 w-0.5 rounded bg-ink" style={{ left: `calc(${Math.min(100, Math.max(0, planned))}% - 1px)` }} title={`Planned by today: ${planned}%`} />
    </div>
  );
}

/** Small horizontal bars for a handful of values against a threshold line (e.g. days waiting). */
export function ThresholdBars({ items, threshold, max, unit, label }: { items: { key: string; label: string; value: number }[]; threshold: number; max?: number; unit: string; label: string }) {
  const top = Math.max(max ?? 0, threshold * 1.6, ...items.map((i) => i.value)) || 1;
  return (
    <div className="relative space-y-1 py-0.5" role="img" aria-label={label}>
      {items.map((i) => (
        <div key={i.key} className="h-1.5 rounded-full bg-surface-2" title={`${i.label}: ${i.value} ${unit}`}>
          <div className={`h-1.5 rounded-full ${i.value > threshold ? "bg-crit" : "bg-accent"}`} style={{ width: `${Math.max(3, (i.value / top) * 100)}%` }} />
        </div>
      ))}
      <div className="absolute inset-y-0 w-px bg-ink/60" style={{ left: `${(threshold / top) * 100}%` }} title={`${threshold} ${unit}`} aria-hidden />
    </div>
  );
}

/** Sparkline with a soft gradient area. */
export function Sparkline({ values, color = "var(--accent)", height = 40, label }: { values: number[]; color?: string; height?: number; label: string }) {
  const w = 160;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => [i * step, height - 3 - (v / max) * (height - 8)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const id = `sg-${label.replace(/[^a-z0-9]/gi, "")}`;
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }} role="img" aria-label={label}>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.28} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${height} L0,${height} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      {pts.length > 0 && <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={3} fill={color} />}
    </svg>
  );
}

/** Horizontal segmented bar with a legend (composition at a glance). */
export function SegmentBar({ parts, label }: { parts: { label: string; value: number; color: string }[]; label: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div>
      <div className="flex h-2 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={`${label}: ${shown.map((p) => `${p.label} ${p.value}`).join(", ")}`}>
        {shown.map((p) => (
          <span key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-2">
        {shown.map((p) => (
          <span key={p.label} className="flex items-center gap-1">
            <span className="size-2 rounded-full" style={{ background: p.color }} />
            {p.label} <span className="tabular text-ink">{p.value}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Coloured status pill with icon (status is never colour alone). */
export function StatusPill({ status }: { status: "Green" | "Amber" | "Red" }) {
  const s = {
    Green: { cls: "bg-good/10 text-good-ink", icon: "●", text: "On track" },
    Amber: { cls: "bg-warn/15 text-warn-ink", icon: "▲", text: "At risk" },
    Red: { cls: "bg-crit/10 text-crit-ink", icon: "■", text: "Off track" },
  }[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${s.cls}`}>
      <span aria-hidden="true" className="text-[8px]">
        {s.icon}
      </span>
      {s.text} <span className="sr-only">({status})</span>
    </span>
  );
}

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  const initials = name
    .split(" ")
    .map((x) => x[0])
    .slice(0, 2)
    .join("");
  const hue = [...name].reduce((h, ch) => h + ch.charCodeAt(0), 0) % 6;
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
      style={{ width: size, height: size, background: `var(--s${hue + 1})` }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}
