"use client";

// The PD home's signature chart: each project as a flight with a scheduled landing (due date) and
// an estimated landing (forecast), drawn on one shared time axis with "today" as the reference.
import { useState } from "react";
import type { LandingRow } from "@/lib/charts";
import { StatusBadge, fmtDate } from "@/components/ui";
import { nDays } from "@/lib/dates";

const DAY = 86_400_000;
const t = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export function LandingForecast({ rows, today, links }: { rows: LandingRow[]; today: string; links: Record<string, string> }) {
  const [hover, setHover] = useState<string | null>(null);
  const [asTable, setAsTable] = useState(false);

  const min = Math.min(t(today) - 7 * DAY, ...rows.map((r) => t(r.due) - 3 * DAY));
  const max = Math.max(...rows.map((r) => Math.max(t(r.late), t(r.due))), t(today)) + 4 * DAY;
  const W = 640;
  const x = (iso: string) => ((t(iso) - min) / (max - min)) * W;
  const ticks: string[] = [];
  for (let d = Math.ceil(min / (7 * DAY)) * 7 * DAY; d <= max; d += 7 * DAY) ticks.push(new Date(d).toISOString().slice(0, 10));
  const late = rows.filter((r) => r.slipDays > 0);

  return (
    <section className="card min-w-0 p-5" aria-labelledby="landing-title">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="landing-title" className="text-[15px] font-semibold text-balance text-ink">
            {late.length === 0 ? "Every project lands on time" : `${late.length} of ${rows.length} projects will land late`}
          </h2>
          <p className="mt-0.5 text-xs text-ink-2">Landing forecast: active milestone vs due date</p>
        </div>
        <button onClick={() => setAsTable((v) => !v)} className="rounded-lg border border-line px-2.5 py-1 text-xs text-ink-2 hover:bg-surface-2 hover:text-ink">
          {asTable ? "Show chart" : "Show as table"}
        </button>
      </header>

      {asTable ? (
        <table className="condensed tabular mt-4 w-full text-left text-sm">
          <thead className="text-xs text-ink-2">
            <tr className="border-b border-line">
              <th className="py-1.5 font-medium">Project</th>
              <th className="font-medium">Due</th>
              <th className="font-medium">Best case</th>
              <th className="font-medium">Likely</th>
              <th className="font-medium">Worst case</th>
              <th className="font-medium">Landing</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.projectId} className="border-b border-line last:border-0">
                <td className="py-2 text-ink">{r.name}</td>
                <td>{fmtDate(r.due)}</td>
                <td>{fmtDate(r.early)}</td>
                <td>{fmtDate(r.likely)}</td>
                <td>{fmtDate(r.late)}</td>
                <td>{r.slipDays > 0 ? `${nDays(r.slipDays)} late` : r.slipDays === 0 ? "on time" : `${nDays(-r.slipDays)} early`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-x-4 sm:grid-cols-[minmax(150px,200px)_1fr]">
          {/* Axis row */}
          <div className="hidden sm:block" />
          <svg viewBox={`0 0 ${W} 22`} className="h-[22px] w-full overflow-visible" aria-hidden="true">
            {ticks.map((d) => (
              <text key={d} x={x(d)} y={14} textAnchor="middle" className="condensed fill-[var(--muted)] text-[11px]">
                {fmtDate(d)}
              </text>
            ))}
          </svg>

          {rows.map((r) => {
            const isLate = r.slipDays > 0;
            const active = hover === r.projectId;
            return (
              <div key={r.projectId} className="contents">
                <div className="flex items-center gap-2 border-t border-line py-3 sm:py-2">
                  <div className="min-w-0">
                    <a href={links[r.projectId]} className="font-medium text-ink hover:text-accent-ink">
                      {r.name}
                    </a>
                    <div className="truncate text-xs text-ink-2">{r.milestone}</div>
                  </div>
                  <span className="ml-auto sm:hidden">
                    <StatusBadge status={r.status} />
                  </span>
                </div>
                <div
                  className="relative border-t border-line py-2"
                  onMouseEnter={() => setHover(r.projectId)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(r.projectId)}
                  onBlur={() => setHover(null)}
                  tabIndex={0}
                  aria-label={`${r.name}: due ${fmtDate(r.due)}, likely landing ${fmtDate(r.likely)}, ${isLate ? `${nDays(r.slipDays)} late` : "on time"}.`}
                >
                  <svg viewBox={`0 0 ${W} 40`} className="h-10 w-full overflow-visible" role="img" aria-hidden="true">
                    {ticks.map((d) => (
                      <line key={d} x1={x(d)} x2={x(d)} y1={0} y2={40} stroke="var(--line)" strokeWidth={1} />
                    ))}
                    {/* Flight path so far: milestone start → today */}
                    <line x1={Math.max(0, x(r.start))} x2={x(today)} y1={20} y2={20} stroke="var(--axis)" strokeWidth={2} strokeLinecap="round" />
                    {/* Forecast range (best → worst case) */}
                    <rect x={x(r.early)} y={12} width={Math.max(2, x(r.late) - x(r.early))} height={16} rx={8} fill="var(--accent-wash)" />
                    {/* Gap between due and likely landing, when late */}
                    {isLate && <rect x={x(r.due)} y={17} width={x(r.likely) - x(r.due)} height={6} rx={3} fill="var(--crit)" opacity={0.85} />}
                    {/* Due date: a runway threshold */}
                    <line x1={x(r.due)} x2={x(r.due)} y1={6} y2={34} stroke="var(--ink)" strokeWidth={2} />
                    {/* Likely landing */}
                    <circle cx={x(r.likely)} cy={20} r={7} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2.5} />
                    {/* Today */}
                    <line x1={x(today)} x2={x(today)} y1={0} y2={40} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="3 3" />
                  </svg>
                  <div className="pointer-events-none absolute top-1/2 right-0 hidden -translate-y-1/2 items-center gap-2 sm:flex">
                    <span className={`condensed tabular rounded px-1.5 py-0.5 text-xs font-semibold ${isLate ? "bg-surface text-crit-ink" : "bg-surface text-good-ink"}`}>
                      {isLate ? `+${r.slipDays}d` : "on time"}
                    </span>
                  </div>
                  {active && (
                    <div className="absolute top-full right-0 z-10 mt-1 w-64 max-w-[calc(100vw-3rem)] rounded-md border border-line bg-surface p-3 text-xs shadow-sm sm:right-auto sm:left-1/2 sm:-translate-x-1/2">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="font-semibold text-ink">{r.name}</span>
                        <StatusBadge status={r.status} />
                      </div>
                      <dl className="condensed tabular grid grid-cols-2 gap-x-3 gap-y-0.5 text-ink-2">
                        <dt>Due</dt>
                        <dd className="text-ink">{fmtDate(r.due)}</dd>
                        <dt>Likely landing</dt>
                        <dd className="text-ink">{fmtDate(r.likely)}</dd>
                        <dt>Range</dt>
                        <dd className="text-ink">
                          {fmtDate(r.early)} – {fmtDate(r.late)}
                        </dd>
                        <dt>Done</dt>
                        <dd className="text-ink">{r.pctDone}%</dd>
                        {r.slipDays > 0 && (
                          <>
                            <dt>Days late</dt>
                            <dd className="text-crit-ink">{r.slipDays}</dd>
                          </>
                        )}
                      </dl>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!asTable && (
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-2" aria-label="Legend">
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-0.5 bg-ink" /> Due date
          </li>
          <li className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-full bg-accent" /> Likely landing
          </li>
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-5 rounded-sm bg-accent-wash" /> Best to worst case (velocity ±25%)
          </li>
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-5 rounded-full bg-crit" /> Days late
          </li>
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-0 border-l border-dashed border-accent" /> Today
          </li>
        </ul>
      )}
    </section>
  );
}
