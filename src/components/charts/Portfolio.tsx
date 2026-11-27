"use client";

import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtDate } from "@/components/ui";

const axisTick = { fill: "var(--muted)", fontSize: 11 };

/** Points completed per week, stacked by project, with gradient fills. */
export function PortfolioVelocity({ rows, projects, height = 260 }: { rows: Record<string, number | string>[]; projects: { id: string; name: string; color: string }[]; height?: number }) {
  return (
    <div>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1} initialDimension={{ width: 640, height: 240 }}>
          <AreaChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <defs>
              {projects.map((p) => (
                <linearGradient key={p.id} id={`pv-${p.id}`} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor={p.color} stopOpacity={0.45} />
                  <stop offset="100%" stopColor={p.color} stopOpacity={0.05} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid stroke="var(--line)" vertical={false} />
            <XAxis dataKey="week" tickFormatter={(d: string) => fmtDate(d)} tick={axisTick} axisLine={false} tickLine={false} />
            <YAxis tick={axisTick} axisLine={false} tickLine={false} width={44} allowDecimals={false} />
            <Tooltip
              cursor={{ stroke: "var(--axis)" }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <div className="card p-3 text-xs">
                    <div className="mb-1.5 font-semibold text-ink">Week to {fmtDate(String(label))}</div>
                    {[...payload].reverse().map((e) => (
                      <div key={String(e.dataKey)} className="flex items-center gap-2 text-ink-2">
                        <span className="size-2 rounded-full" style={{ background: projects.find((p) => p.id === e.dataKey)?.color }} />
                        {projects.find((p) => p.id === e.dataKey)?.name}
                        <span className="tabular ml-auto pl-4 font-medium text-ink">{String(e.value)} pts</span>
                      </div>
                    ))}
                    <div className="mt-1.5 flex justify-between border-t border-line pt-1.5 font-medium text-ink">
                      Total <span className="tabular">{String(payload[0].payload.total)} pts</span>
                    </div>
                  </div>
                ) : null
              }
            />
            {projects.map((p) => (
              <Area key={p.id} type="monotone" dataKey={p.id} stackId="1" stroke={p.color} strokeWidth={2} fill={`url(#pv-${p.id})`} isAnimationActive={false} />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
        {projects.map((p) => (
          <span key={p.id} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: p.color }} />
            {p.name}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Donut of work by status, with the total in the middle and a labelled legend. */
export function StatusDonut({ mix, height = 200 }: { mix: { done: number; inProgress: number; toDo: number; blocked: number }; height?: number }) {
  const data = [
    { name: "Done", value: mix.done, color: "var(--accent)" },
    { name: "In progress", value: mix.inProgress, color: "var(--lv1)" },
    { name: "To do", value: mix.toDo, color: "var(--axis)" },
    { name: "Blocked", value: mix.blocked, color: "var(--crit)" },
  ].filter((d) => d.value > 0);
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative" style={{ width: height, height }}>
        <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1} initialDimension={{ width: 640, height: 240 }}>
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="100%" paddingAngle={2} stroke="none" isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.name} fill={d.color} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <div className="card px-3 py-2 text-xs">
                    <span className="font-medium text-ink">{String(payload[0].name)}</span>{" "}
                    <span className="tabular text-ink-2">
                      {String(payload[0].value)} pts · {Math.round((Number(payload[0].value) / total) * 100)}%
                    </span>
                  </div>
                ) : null
              }
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="tabular text-2xl font-semibold text-ink">{Math.round((mix.done / (total || 1)) * 100)}%</span>
          <span className="text-[11px] text-ink-2">done</span>
        </div>
      </div>
      <ul className="min-w-[140px] flex-1 space-y-2 text-sm">
        {data.map((d) => (
          <li key={d.name} className="flex items-center gap-2">
            <span className="size-2.5 rounded-full" style={{ background: d.color }} />
            <span className="text-ink-2">{d.name}</span>
            <span className="tabular ml-auto font-medium text-ink">{d.value} pts</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
