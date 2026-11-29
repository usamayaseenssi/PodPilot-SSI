// The client-facing status report as a page: what the client will read, built from the same data as
// the editable text next to it. Server-rendered; the weekly chart is plain SVG.
import { StatusPill } from "@/components/kit";
import { fmtDate } from "@/components/ui";
import { nDays, plural } from "@/lib/dates";
import type { ReportData } from "@/lib/reports";

function Stat({ label, value, note, children }: { label: string; value: React.ReactNode; note?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border border-line p-3">
      <div className="text-xs text-ink-2">{label}</div>
      <div className="tabular mt-0.5 text-lg font-semibold text-ink">{value}</div>
      {children}
      {note && <div className="mt-1 text-xs text-ink-2">{note}</div>}
    </div>
  );
}

/** Done vs planned on one track: the bar is done, the tick is where the plan says we should be. */
function ProgressTrack({ done, planned }: { done: number; planned: number }) {
  const behind = done < planned;
  return (
    <div className="relative mt-2 h-2 rounded-full bg-surface-2" role="img" aria-label={`${done}% done, ${planned}% planned`}>
      <div className={`h-2 rounded-full ${behind ? "bg-warn" : "bg-good"}`} style={{ width: `${Math.min(100, done)}%` }} />
      <div className="absolute -top-1 h-4 w-0.5 rounded bg-ink" style={{ left: `calc(${Math.min(100, planned)}% - 1px)` }} title={`Planned by today: ${planned}%`} />
    </div>
  );
}

/** Points finished per week; weeks inside the report period are drawn in the accent colour. */
function WeeklyBars({ weeks }: { weeks: ReportData["weeks"] }) {
  const max = Math.max(4, ...weeks.map((w) => w.points));
  const W = 320;
  const H = 96;
  const bw = W / weeks.length;
  return (
    <svg viewBox={`0 0 ${W} ${H + 18}`} className="h-auto w-full" role="img" aria-label={weeks.map((w) => `${w.week}: ${w.points} points`).join(", ")}>
      <line x1={0} x2={W} y1={H} y2={H} stroke="var(--line)" />
      {weeks.map((w, i) => {
        const h = Math.max(w.points ? 3 : 0, (w.points / max) * (H - 14));
        const x = i * bw + bw * 0.22;
        return (
          <g key={w.week}>
            <title>{`Week ending ${w.week}: ${w.points} points`}</title>
            <rect x={x} y={H - h} width={bw * 0.56} height={h} rx={3} fill={w.inPeriod ? "var(--accent)" : "var(--axis)"} opacity={w.inPeriod ? 1 : 0.55} />
            {w.inPeriod && w.points > 0 && (
              <text x={x + bw * 0.28} y={H - h - 4} textAnchor="middle" fontSize={10} fill="var(--ink)">
                {w.points}
              </text>
            )}
            {(i % 2 === 1 || w.inPeriod) && (
              <text x={x + bw * 0.28} y={H + 13} textAnchor="middle" fontSize={9} fill="var(--muted)">
                {w.week}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function Milestones({ items }: { items: ReportData["milestones"] }) {
  return (
    <ol className="space-y-2">
      {items.map((m) => (
        <li key={m.name} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-lg border border-line px-3 py-2">
          <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-ink">
            <span
              className={`size-2 shrink-0 rounded-full ${m.state === "delivered" ? "bg-good" : m.state === "active" ? (m.daysLate && m.daysLate > 0 ? "bg-crit" : "bg-accent") : "bg-axis"}`}
              aria-hidden
            />
            {m.name}
          </span>
          <span className="text-xs text-ink-2">
            {m.state === "delivered" && (
              <>
                Delivered {fmtDate(m.delivered!)} <span className="text-muted">(agreed {fmtDate(m.due)})</span>
              </>
            )}
            {m.state === "active" && (
              <>
                Agreed {fmtDate(m.due)} · likely <strong className="font-semibold text-ink">{fmtDate(m.likely!)}</strong>, latest {fmtDate(m.worst!)}
                {m.daysLate && m.daysLate > 0 ? <span className="ml-1 font-medium text-crit-ink">({nDays(m.daysLate)} late)</span> : <span className="ml-1 font-medium text-good-ink">(on time)</span>}
              </>
            )}
            {m.state === "upcoming" && <>Planned for {fmtDate(m.due)}</>}
          </span>
        </li>
      ))}
    </ol>
  );
}

function List({ title, items, empty, tone }: { title: string; items: React.ReactNode[]; empty: string; tone?: "good" | "warn" }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-1.5 text-sm font-semibold text-ink">{title}</h3>
      {items.length ? (
        <ul className="space-y-1 text-sm text-ink">
          {items.map((x, i) => (
            <li key={i} className="flex gap-2">
              <span className={`mt-0.5 shrink-0 ${tone === "good" ? "text-good-ink" : tone === "warn" ? "text-warn-ink" : "text-ink-2"}`} aria-hidden>
                {tone === "good" ? "✓" : tone === "warn" ? "!" : "•"}
              </span>
              <span className="min-w-0 text-pretty">{x}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-2">{empty}</p>
      )}
    </div>
  );
}

export function ReportView({ r, projectName }: { r: ReportData; projectName: string }) {
  const late = r.milestones.find((m) => m.state === "active");
  return (
    <article className="card min-w-0 space-y-5 p-5" aria-label="Client report preview">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-ink-2">Status report for {r.client}</div>
          <h2 className="text-lg font-semibold text-ink">{projectName}</h2>
          <div className="text-xs text-ink-2">
            {r.range.label}
            {r.period !== "week" && ` · progress and dates as of ${fmtDate(r.asOf)}`}
          </div>
        </div>
        <StatusPill status={r.status} />
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={r.milestone.name} value={`${r.milestone.pctDone}%`} note={`${r.milestone.pctPlanned}% planned by now`}>
          <ProgressTrack done={r.milestone.pctDone} planned={r.milestone.pctPlanned} />
        </Stat>
        <Stat label="Delivered" value={plural(r.delivered.length, "item")} note={`${r.deliveredPoints} points in this period`} />
        <Stat
          label="Likely delivery"
          value={late?.likely ? fmtDate(late.likely) : "—"}
          note={late?.daysLate && late.daysLate > 0 ? <span className="text-crit-ink">{nDays(late.daysLate)} after {fmtDate(r.milestone.due)}</span> : `on time for ${fmtDate(r.milestone.due)}`}
        />
        <Stat label="Scope added" value={`${r.addedPoints} pts`} note={r.addedPoints ? "new requests this period" : "no new requests"} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
        <div className="min-w-0">
          <h3 className="mb-1 text-sm font-semibold text-ink">Work finished per week</h3>
          <p className="mb-2 text-xs text-ink-2">Story points, last 8 weeks. Highlighted: this report&apos;s period.</p>
          <WeeklyBars weeks={r.weeks} />
        </div>
        <div className="min-w-0">
          <h3 className="mb-2 text-sm font-semibold text-ink">Dates</h3>
          <Milestones items={r.milestones} />
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <List title="Delivered" tone="good" items={r.delivered.slice(0, 8).map((d) => `${d.title}${d.bug ? " (fix)" : ""}`)} empty="Nothing was completed in this period." />
        <List
          title="In progress and next"
          items={[...r.inProgress.slice(0, 5).map((i) => (i.blocked ? `${i.title} (waiting on a dependency)` : i.title)), ...r.next.slice(0, 3).map((i) => `Next: ${i.title}`)]}
          empty="Nothing open in this milestone."
        />
        <List title="Risks and issues" tone="warn" items={r.risks} empty="No material risks this period." />
        <List title="Next steps" items={r.nextSteps} empty="Continue as planned." />
      </div>

      <div className="rounded-lg bg-surface-2 p-3">
        <h3 className="mb-1.5 text-sm font-semibold text-ink">What we need from {r.client}</h3>
        {r.asks.length ? (
          <ul className="space-y-1 text-sm text-ink">
            {r.asks.map((a) => (
              <li key={a.text} className="flex flex-wrap items-baseline gap-x-2">
                <span>{a.text}</span>
                {a.due && <span className={`text-xs ${a.overdue ? "font-medium text-crit-ink" : "text-ink-2"}`}>{a.overdue ? `overdue since ${fmtDate(a.due)}` : `due ${fmtDate(a.due)}`}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-2">Nothing outstanding.</p>
        )}
      </div>
    </article>
  );
}
