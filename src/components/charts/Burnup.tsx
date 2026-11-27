"use client";

import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtDate } from "@/components/ui";
import { threeWeekAvg } from "@/lib/chart-utils";

type Row = { date: string; done?: number; scope: number; ideal?: number; likely?: number; range?: [number, number] };

const axisTick = { fill: "var(--muted)", fontSize: 11, fontFamily: "var(--font-condensed)" };

function Tip({ active, payload, label }: { active?: boolean; payload?: { payload: Row }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <div className="condensed tabular rounded-md border border-line bg-surface p-2.5 text-xs shadow-sm">
      <div className="mb-1 font-semibold text-ink">{fmtDate(r.date ?? String(label))}</div>
      {r.done !== undefined && <div className="text-ink-2">Done <span className="text-ink">{r.done} pts</span></div>}
      {r.ideal !== undefined && <div className="text-ink-2">Plan <span className="text-ink">{r.ideal} pts</span></div>}
      {r.likely !== undefined && r.done === undefined && <div className="text-ink-2">Forecast <span className="text-ink">{r.likely} pts</span></div>}
      {r.range && r.done === undefined && (
        <div className="text-ink-2">
          Range <span className="text-ink">{r.range[0]}–{r.range[1]} pts</span>
        </div>
      )}
      <div className="text-ink-2">Scope <span className="text-ink">{r.scope} pts</span></div>
    </div>
  );
}

const ts = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const fromTs = (n: number) => new Date(n).toISOString().slice(0, 10);

export function Burnup({ rows, today, due, height = 260 }: { rows: Row[]; today: string; due: string; height?: number }) {
  // A true time axis: points are not evenly spaced (today and the due date are pinned exactly).
  const data = rows.map((r) => ({ ...r, t: ts(r.date) }));
  const weekTicks: number[] = [];
  for (let d = data[0].t; d <= data[data.length - 1].t; d += 7 * 86_400_000) weekTicks.push(d);
  return (
    <div>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1} initialDimension={{ width: 640, height: 240 }}>
          <ComposedChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: -12 }}>
            <defs>
              <linearGradient id="bu-done" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.3} />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--line)" vertical={false} />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              ticks={weekTicks}
              tickFormatter={(n: number) => fmtDate(fromTs(n))}
              tick={axisTick}
              axisLine={{ stroke: "var(--axis)" }}
              tickLine={false}
            />
            <YAxis tick={axisTick} axisLine={false} tickLine={false} width={44} />
            <Tooltip content={<Tip />} labelFormatter={(n) => fromTs(Number(n))} cursor={{ stroke: "var(--axis)", strokeWidth: 1 }} />
            <Area dataKey="range" stroke="none" fill="var(--accent-wash)" isAnimationActive={false} connectNulls />
            <Line dataKey="scope" stroke="var(--axis)" strokeWidth={2} dot={false} isAnimationActive={false} type="stepAfter" />
            <Line dataKey="ideal" stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} connectNulls />
            <Line dataKey="likely" stroke="var(--accent)" strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} connectNulls />
            <Area dataKey="done" stroke="var(--accent)" strokeWidth={2.5} fill="url(#bu-done)" dot={false} activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2 }} isAnimationActive={false} />
            <ReferenceLine x={ts(today)} stroke="var(--accent)" strokeDasharray="3 3" label={{ value: "Today", position: "insideTopLeft", fill: "var(--ink-2)", fontSize: 11 }} />
            <ReferenceLine x={ts(due)} stroke="var(--ink)" strokeWidth={2} label={{ value: "Due", position: "insideTopRight", fill: "var(--ink)", fontSize: 11 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-2" aria-label="Legend">
        <li className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-5 bg-accent" /> Done</li>
        <li className="flex items-center gap-1.5"><span className="inline-block w-5 border-t-2 border-dashed border-accent" /> Forecast</li>
        <li className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-5 rounded-sm bg-accent-wash" /> Forecast range</li>
        <li className="flex items-center gap-1.5"><span className="inline-block w-5 border-t border-dashed border-ink-2" /> Plan</li>
        <li className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-5 bg-axis" /> Scope</li>
      </ul>
    </div>
  );
}

export function VelocityBars({ rows, height = 180 }: { rows: { week: string; points: number }[]; height?: number }) {
  const avg = threeWeekAvg(rows);
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1} initialDimension={{ width: 640, height: 240 }}>
        <BarChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: -12 }} barCategoryGap={6}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="week" tickFormatter={fmtDate} tick={axisTick} axisLine={{ stroke: "var(--axis)" }} tickLine={false} />
          <YAxis tick={axisTick} axisLine={false} tickLine={false} width={44} allowDecimals={false} />
          <Tooltip
            cursor={{ fill: "var(--surface-2)" }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <div className="condensed tabular rounded-md border border-line bg-surface p-2 text-xs shadow-sm">
                  Week to {fmtDate(String(label))}: <span className="font-semibold text-ink">{String(payload[0].value)} pts</span>
                </div>
              ) : null
            }
          />
          <Bar dataKey="points" fill="var(--accent)" radius={[6, 6, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          <ReferenceLine y={avg} stroke="var(--ink-2)" strokeDasharray="4 4" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
