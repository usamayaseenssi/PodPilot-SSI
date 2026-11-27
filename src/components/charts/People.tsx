"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

export type ProjectColor = { id: string; name: string; color: string };

/** Each person's allocation as a stacked bar (one segment per project), with a 100% line. */
export function TeamLoad({
  rows,
  projects,
  limit = 12,
}: {
  rows: { id: string; name: string; role: string; total: number; parts: { projectId: string; pct: number }[] }[];
  projects: ProjectColor[];
  limit?: number;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, limit);
  const scale = Math.max(150, ...rows.map((r) => r.total));
  const colorOf = (id: string) => projects.find((p) => p.id === id)?.color ?? "var(--axis)";
  const over = rows.filter((r) => r.total > 100).length;
  return (
    <div>
      <ul className="space-y-1.5">
        {shown.map((r) => (
          <li key={r.id} className="grid grid-cols-[minmax(110px,160px)_1fr_64px] items-center gap-3 text-sm">
            <span className="min-w-0">
              <Link href={`/people/${r.id}`} className="block truncate text-ink hover:text-accent-ink">
                {r.name}
              </Link>
              <span className="block truncate text-[11px] text-ink-2">{r.role}</span>
            </span>
            <span className="relative block h-3.5" role="img" aria-label={`${r.name}: ${r.total}% allocated (${r.parts.map((p) => `${projects.find((x) => x.id === p.projectId)?.name ?? "other"} ${p.pct}%`).join(", ")})`}>
              <span className="absolute inset-y-0 left-0 flex gap-[2px]" style={{ width: `${(r.total / scale) * 100}%` }}>
                {r.parts.map((p, i) => (
                  <span
                    key={p.projectId}
                    title={`${projects.find((x) => x.id === p.projectId)?.name ?? "Other project"} ${p.pct}%`}
                    className={`h-full ${i === r.parts.length - 1 ? "rounded-r" : ""} ${i === 0 ? "rounded-l" : ""}`}
                    style={{ flexGrow: p.pct, background: colorOf(p.projectId) }}
                  />
                ))}
              </span>
              <span className="absolute -inset-y-1 border-l-2 border-ink" style={{ left: `${(100 / scale) * 100}%` }} />
            </span>
            <span className={`condensed tabular text-right text-sm ${r.total > 100 ? "font-semibold text-crit-ink" : r.total < 80 ? "text-ink-2" : "text-ink"}`}>
              {r.total > 100 ? "▲ " : ""}
              {r.total}%
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2" aria-label="Legend">
          {projects.map((p) => (
            <li key={p.id} className="flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-sm" style={{ background: p.color }} /> {p.name}
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-sm bg-axis" /> Other projects
          </li>
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-3 border-l-2 border-ink" /> 100%
          </li>
        </ul>
        {rows.length > limit && (
          <button onClick={() => setAll((v) => !v)} className="text-xs text-ink-2 underline underline-offset-2">
            {all ? "Show fewer" : `Show all ${rows.length} people`}
          </button>
        )}
      </div>
      {over > 0 && <p className="sr-only">{over} people are booked above 100%.</p>}
    </div>
  );
}

/** People × skills. Cell = proficiency 1–5 on a single-hue ordinal ramp, with the number shown. */
export function SkillsMatrix({
  skills,
  rows,
}: {
  skills: string[];
  rows: { id: string; name: string; role: string; freePct: number; levels: Record<string, number> }[];
}) {
  const [focus, setFocus] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<string>("name");
  const sorted = useMemo(() => {
    const r = [...rows];
    if (sortBy === "free") r.sort((a, b) => b.freePct - a.freePct || a.name.localeCompare(b.name));
    else if (sortBy !== "name") r.sort((a, b) => (b.levels[sortBy] ?? 0) - (a.levels[sortBy] ?? 0) || b.freePct - a.freePct);
    else r.sort((a, b) => a.name.localeCompare(b.name));
    return r;
  }, [rows, sortBy]);

  return (
    <div className="overflow-x-auto">
      <table className="condensed tabular table-fixed border-separate border-spacing-[2px] text-xs" style={{ width: 240 + skills.length * 40 + 60 }}>
        <colgroup>
          <col style={{ width: 240 }} />
          {skills.map((s) => (
            <col key={s} style={{ width: 40 }} />
          ))}
          <col style={{ width: 60 }} />
        </colgroup>
        <thead>
          <tr>
            <th className="sticky left-0 bg-surface pb-1 text-left font-medium text-ink-2">
              <button onClick={() => setSortBy("name")} className={sortBy === "name" ? "text-ink underline" : ""}>
                Person
              </button>
            </th>
            {skills.map((s) => (
              <th key={s} className="h-24 align-bottom font-medium text-ink-2">
                <button
                  onClick={() => setSortBy(s)}
                  onMouseEnter={() => setFocus(s)}
                  onMouseLeave={() => setFocus(null)}
                  className={`origin-bottom-left translate-x-3 -rotate-45 whitespace-nowrap ${sortBy === s ? "text-ink underline" : ""}`}
                  aria-label={`Sort by ${s}`}
                >
                  {s}
                </button>
              </th>
            ))}
            <th className="pl-2 align-bottom font-medium text-ink-2">
              <button onClick={() => setSortBy("free")} className={sortBy === "free" ? "text-ink underline" : ""}>
                Free
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.id}>
              <th scope="row" className="sticky left-0 max-w-[170px] truncate bg-surface pr-2 text-left font-normal">
                <Link href={`/people/${r.id}`} className="text-ink hover:text-accent-ink">
                  {r.name}
                </Link>{" "}
                <span className="text-ink-2">· {r.role}</span>
              </th>
              {skills.map((s) => {
                const lv = r.levels[s] ?? 0;
                return (
                  <td
                    key={s}
                    title={lv ? `${r.name}: ${s} level ${lv} of 5` : `${r.name}: no ${s}`}
                    className={`h-7 rounded text-center ${lv >= 3 ? "text-white" : "text-ink"} ${focus && focus !== s ? "opacity-50" : ""}`}
                    style={{ background: lv ? `var(--lv${lv})` : "var(--surface-2)" }}
                  >
                    {lv || ""}
                  </td>
                );
              })}
              <td className={`pl-2 text-right ${r.freePct >= 20 ? "font-semibold text-good-ink" : "text-ink-2"}`}>{r.freePct}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2" aria-label="Legend">
        <li>Level</li>
        {[1, 2, 3, 4, 5].map((n) => (
          <li key={n} className="flex items-center gap-1">
            <span className="inline-block size-3 rounded-sm" style={{ background: `var(--lv${n})` }} /> {n}
          </li>
        ))}
        <li className="ml-2">Click a skill to rank people by it. Free = capacity not yet allocated.</li>
      </ul>
    </div>
  );
}
