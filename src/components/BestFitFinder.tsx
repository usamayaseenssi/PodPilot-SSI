"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { FitCandidate } from "@/lib/skills";

export function BestFitFinder({
  skills,
  bySkill,
  pdId,
  projectNames,
  defaultSkill,
}: {
  skills: string[];
  bySkill: Record<string, FitCandidate[]>;
  pdId: string;
  projectNames: Record<string, string>;
  defaultSkill: string;
}) {
  const [skill, setSkill] = useState(defaultSkill);
  const [minLevel, setMinLevel] = useState(3);
  const [freeOnly, setFreeOnly] = useState(false);
  const rows = useMemo(
    () => (bySkill[skill] ?? []).filter((c) => c.level >= minLevel && (!freeOnly || c.freePct >= 20)),
    [bySkill, skill, minLevel, freeOnly],
  );

  return (
    <section className="card min-w-0 p-5">
      <h2 className="text-[15px] font-semibold text-ink">Find the best person</h2>
      <p className="mt-0.5 mb-4 text-xs text-ink-2">Ranked across Aurora by skill level first, then free capacity.</p>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-xs text-ink-2">
          Skill
          <select value={skill} onChange={(e) => setSkill(e.target.value)} className="mt-1 block rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink">
            {skills.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <div className="text-xs text-ink-2">
          Minimum level
          <div className="mt-1 flex overflow-hidden rounded-lg border border-line" role="group" aria-label="Minimum level">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                onClick={() => setMinLevel(n)}
                aria-pressed={minLevel === n}
                className={`px-3 py-2 text-sm ${minLevel === n ? "bg-accent text-white" : "bg-surface text-ink hover:bg-surface-2"}`}
              >
                {n}+
              </button>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm text-ink">
          <input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} className="size-4 accent-[var(--accent)]" />
          Only people with 20%+ free
        </label>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line p-4 text-sm text-ink-2">
          Nobody matches. Lower the level, include busy people, or plan training for <strong className="text-ink">{skill}</strong>.
        </p>
      ) : (
        <ol className="divide-y divide-[var(--line)]">
          {rows.map((c, i) => {
            const mine = c.pdId === pdId;
            return (
              <li key={c.id} className="grid grid-cols-[28px_1fr_auto] items-center gap-3 py-2.5">
                <span className={`tabular flex size-7 items-center justify-center rounded-full text-xs font-semibold ${i === 0 ? "bg-accent text-white" : "bg-surface-2 text-ink-2"}`}>{i + 1}</span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 text-sm">
                    <Link href={`/people/${c.id}`} className="font-medium text-ink hover:text-accent-ink">
                      {c.name}
                    </Link>
                    <span className="text-xs text-ink-2">{c.role}</span>
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${mine ? "bg-accent-wash text-accent-ink" : "bg-surface-2 text-ink-2"}`}>
                      {mine ? "Your team" : "Other PD · needs their OK"}
                    </span>
                  </div>
                  <div className="truncate text-xs text-ink-2">{c.projects.map((p) => `${projectNames[p.projectId] ?? p.projectId} ${p.pct}%`).join(" · ")}</div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="hidden w-24 sm:block" title={`${skill} level ${c.level} of 5`}>
                    <div className="grid h-2 grid-cols-5 gap-[2px]">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <span key={n} className="rounded-sm" style={{ background: n <= c.level ? `var(--lv${c.level})` : "var(--surface-2)" }} />
                      ))}
                    </div>
                    <div className="tabular mt-0.5 text-[10px] text-ink-2">level {c.level}</div>
                  </div>
                  <span className={`tabular w-16 text-right text-sm font-semibold ${c.freePct >= 20 ? "text-good-ink" : c.allocatedPct > 100 ? "text-crit-ink" : "text-ink-2"}`}>
                    {c.allocatedPct > 100 ? `${c.allocatedPct}%` : `${c.freePct}% free`}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
