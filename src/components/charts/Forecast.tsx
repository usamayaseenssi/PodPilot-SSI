"use client";

// Forecast charts for a project: landing-date distribution (Monte Carlo), drift against the baseline,
// and scope change since the baseline. Data is computed on the server from the records.
import { Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtDate } from "@/components/ui";
import { nDays } from "@/lib/dates";

const axisTick = { fill: "var(--muted)", fontSize: 11, fontFamily: "var(--font-condensed)" };
const box = "condensed tabular rounded-md border border-line bg-surface p-2.5 text-xs shadow-sm";

/** Histogram of simulated landing weeks, with due date, P50 and P85 markers. */
export function LandingHistogram({ rows, due, p50, p85, height = 200 }: { rows: { date: string; pct: number }[]; due: string; p50: string; p85: string; height?: number }) {
  const data = rows.map((r) => ({ ...r, late: r.date > due }));
  const nearest = (d: string) => data.reduce((best, r) => (Math.abs(Date.parse(r.date) - Date.parse(d)) < Math.abs(Date.parse(best.date) - Date.parse(d)) ? r : best), data[0])?.date;
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1} initialDimension={{ width: 360, height }}>
        <BarChart data={data} margin={{ top: 18, right: 8, bottom: 0, left: 0 }} barCategoryGap={2}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="date" tickFormatter={(d: string) => fmtDate(d)} tick={axisTick} axisLine={{ stroke: "var(--axis)" }} tickLine={false} interval="preserveStartEnd" minTickGap={18} />
          <YAxis tickFormatter={(v: number) => `${v}%`} tick={axisTick} axisLine={false} tickLine={false} width={44} />
          <Tooltip
            cursor={{ fill: "var(--surface-2)" }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <div className={box}>
                  <div className="font-semibold text-ink">Lands week of {fmtDate((payload[0].payload as { date: string }).date)}</div>
                  <div className="text-ink-2">{(payload[0].payload as { pct: number }).pct}% of 10,000 simulations</div>
                </div>
              ) : null
            }
          />
          <Bar dataKey="pct" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {data.map((r) => (
              <Cell key={r.date} fill={r.late ? "var(--crit)" : "var(--accent)"} fillOpacity={r.late ? 0.75 : 0.85} />
            ))}
          </Bar>
          {nearest(due) && <ReferenceLine x={nearest(due)} stroke="var(--ink)" strokeWidth={2} label={{ value: "Due", position: "top", fill: "var(--ink)", fontSize: 11 }} />}
          {nearest(p50) && <ReferenceLine x={nearest(p50)} stroke="var(--accent)" strokeDasharray="4 3" label={{ value: "P50", position: "insideTopRight", fill: "var(--accent-ink)", fontSize: 10 }} />}
          {nearest(p85) && nearest(p85) !== nearest(p50) && <ReferenceLine x={nearest(p85)} stroke="var(--serious)" strokeDasharray="4 3" label={{ value: "P85", position: "insideTopRight", fill: "var(--ink-2)", fontSize: 10 }} />}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Forecast slip against the baseline over time: P50 line with the band up to P85. */
export function DriftChart({ points, height = 200 }: { points: { date: string; p50: number; p85: number }[]; height?: number }) {
  const data = points.map((p) => ({ ...p, band: [p.p50, p.p85] as [number, number] }));
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1} initialDimension={{ width: 360, height }}>
        <ComposedChart data={data} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="date" tickFormatter={(d: string) => fmtDate(d)} tick={axisTick} axisLine={{ stroke: "var(--axis)" }} tickLine={false} minTickGap={24} />
          <YAxis tickFormatter={(v: number) => (v > 0 ? `+${v}d` : `${v}d`)} tick={axisTick} axisLine={false} tickLine={false} width={44} />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const r = payload[0].payload as { date: string; p50: number; p85: number };
              const f = (d: number) => (d > 0 ? `${nDays(d)} late` : d < 0 ? `${nDays(-d)} early` : "on the baseline");
              return (
                <div className={box}>
                  <div className="font-semibold text-ink">Forecast on {fmtDate(r.date)}</div>
                  <div className="text-ink-2">P50 {f(r.p50)}</div>
                  <div className="text-ink-2">P85 {f(r.p85)}</div>
                </div>
              );
            }}
          />
          <ReferenceLine y={0} stroke="var(--good)" strokeDasharray="4 3" label={{ value: "baseline", position: "insideBottomLeft", fill: "var(--good-ink)", fontSize: 10 }} />
          <Area dataKey="band" stroke="none" fill="var(--crit)" fillOpacity={0.12} isAnimationActive={false} />
          <Line dataKey="p50" stroke="var(--crit)" strokeWidth={2} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Scope of the milestone since the baseline: original work, added work and rework (stacked), plus done. */
export function ScopeChart({ rows, height = 200 }: { rows: { week: string; baseline: number; added: number; rework: number; done: number }[]; height?: number }) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1} initialDimension={{ width: 360, height }}>
        <ComposedChart data={rows} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="week" tickFormatter={(d: string) => fmtDate(d)} tick={axisTick} axisLine={{ stroke: "var(--axis)" }} tickLine={false} minTickGap={24} />
          <YAxis tick={axisTick} axisLine={false} tickLine={false} width={44} />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const r = payload[0].payload as { week: string; baseline: number; added: number; rework: number; done: number };
              return (
                <div className={box}>
                  <div className="font-semibold text-ink">Week of {fmtDate(r.week)}</div>
                  <div className="text-ink-2">Baseline {r.baseline} pts</div>
                  <div className="text-ink-2">Added {r.added} pts</div>
                  <div className="text-ink-2">Rework {r.rework} pts</div>
                  <div className="text-ink-2">Done {r.done} pts</div>
                </div>
              );
            }}
          />
          <Area type="stepAfter" dataKey="baseline" stackId="s" stroke="var(--s1)" fill="var(--s1)" fillOpacity={0.25} isAnimationActive={false} />
          <Area type="stepAfter" dataKey="added" stackId="s" stroke="var(--s4)" fill="var(--s4)" fillOpacity={0.35} isAnimationActive={false} />
          <Area type="stepAfter" dataKey="rework" stackId="s" stroke="var(--crit)" fill="var(--crit)" fillOpacity={0.3} isAnimationActive={false} />
          <Line type="monotone" dataKey="done" stroke="var(--good)" strokeWidth={2} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; line?: boolean }[] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-2">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className={i.line ? "h-0.5 w-3" : "size-2.5 rounded-sm"} style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}
