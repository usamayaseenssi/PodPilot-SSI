"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ProjectDelta } from "@/lib/whatif";
import { nDays } from "@/lib/dates";
import { fmtDate } from "@/components/ui";

type Opt = { id: string; label: string };
type Move = { personId: string; projectId: string; pct: number };
type Shift = { projectId: string; days: number };
type Cut = { projectId: string; points: number };

const STATUS = { Green: "text-good-ink", Amber: "text-warn-ink", Red: "text-crit-ink" } as Record<string, string>;

export function WhatIfSimulator({ people, projects, pdId }: { people: (Opt & { free: number })[]; projects: Opt[]; pdId: string }) {
  const [moves, setMoves] = useState<Move[]>([{ personId: people.find((p) => p.free >= 20)?.id ?? people[0].id, projectId: projects[0].id, pct: 40 }]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [cuts, setCuts] = useState<Cut[]>([]);
  const [res, setRes] = useState<{ deltas: ProjectDelta[]; notes: string[] } | null>(null);
  const [busy, setBusy] = useState(false);

  async function simulate() {
    setBusy(true);
    const r = await fetch("/api/what-if", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ moves, shifts, cuts }) });
    setRes(r.ok ? await r.json() : null);
    setBusy(false);
  }

  // Show the suggested scenario's result straight away instead of an empty panel.
  useEffect(() => {
    simulate();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once, for the prefilled scenario
  }, []);

  const sel = "rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm text-ink";
  const remove = <T,>(list: T[], i: number) => list.filter((_, n) => n !== i);
  const maxSlip = Math.max(1, ...(res?.deltas ?? []).flatMap((d) => [d.before.slipDays, d.after.slipDays]));

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_1.1fr]">
      <section className="card min-w-0 space-y-5 p-5">
        <div>
          <h2 className="text-[15px] font-semibold text-ink">Build a scenario</h2>
          <p className="mt-0.5 text-xs text-ink-2">Nothing is saved. Results use the same forecast model as the dashboards.</p>
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-semibold text-ink-2">Move people</legend>
          {moves.map((m, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
              <select className={sel} value={m.personId} onChange={(e) => setMoves(moves.map((x, n) => (n === i ? { ...x, personId: e.target.value } : x)))} aria-label="Person">
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.free}% free)
                  </option>
                ))}
              </select>
              <span className="text-ink-2">to</span>
              <select className={sel} value={m.projectId} onChange={(e) => setMoves(moves.map((x, n) => (n === i ? { ...x, projectId: e.target.value } : x)))} aria-label="Project">
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <input type="number" min={10} max={100} step={10} value={m.pct} onChange={(e) => setMoves(moves.map((x, n) => (n === i ? { ...x, pct: Number(e.target.value) } : x)))} className={`${sel} w-20`} aria-label="Percent" />
              <span className="text-ink-2">%</span>
              <button onClick={() => setMoves(remove(moves, i))} className="text-xs text-ink-2 underline" aria-label="Remove move">
                remove
              </button>
            </div>
          ))}
          <button onClick={() => setMoves([...moves, { personId: people[0].id, projectId: projects[0].id, pct: 40 }])} className="text-xs font-medium text-accent-ink">
            + Add a move
          </button>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-semibold text-ink-2">Move a due date</legend>
          {shifts.map((s, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
              <select className={sel} value={s.projectId} onChange={(e) => setShifts(shifts.map((x, n) => (n === i ? { ...x, projectId: e.target.value } : x)))} aria-label="Project">
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <input type="number" min={-30} max={30} value={s.days} onChange={(e) => setShifts(shifts.map((x, n) => (n === i ? { ...x, days: Number(e.target.value) } : x)))} className={`${sel} w-20`} aria-label="Days" />
              <span className="text-ink-2">days (negative = earlier)</span>
              <button onClick={() => setShifts(remove(shifts, i))} className="text-xs text-ink-2 underline">
                remove
              </button>
            </div>
          ))}
          <button onClick={() => setShifts([...shifts, { projectId: projects[0].id, days: 7 }])} className="text-xs font-medium text-accent-ink">
            + Move a date
          </button>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-semibold text-ink-2">Cut scope (defer to the next milestone)</legend>
          {cuts.map((c, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
              <select className={sel} value={c.projectId} onChange={(e) => setCuts(cuts.map((x, n) => (n === i ? { ...x, projectId: e.target.value } : x)))} aria-label="Project">
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <input type="number" min={1} max={60} value={c.points} onChange={(e) => setCuts(cuts.map((x, n) => (n === i ? { ...x, points: Number(e.target.value) } : x)))} className={`${sel} w-20`} aria-label="Points" />
              <span className="text-ink-2">points</span>
              <button onClick={() => setCuts(remove(cuts, i))} className="text-xs text-ink-2 underline">
                remove
              </button>
            </div>
          ))}
          <button onClick={() => setCuts([...cuts, { projectId: projects[0].id, points: 8 }])} className="text-xs font-medium text-accent-ink">
            + Cut scope
          </button>
        </fieldset>

        <button onClick={simulate} disabled={busy} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white shadow-sm disabled:opacity-60">
          {busy ? "Simulating…" : "Simulate"}
        </button>
      </section>

      <section className="card min-w-0 p-5">
        <h2 className="text-[15px] font-semibold text-ink">Impact on every affected project</h2>
        {!res ? (
          <p className="mt-3 rounded-lg border border-dashed border-line p-6 text-center text-sm text-ink-2">Build a scenario and press Simulate. Projects a person is taken from are included, so you see the cost too.</p>
        ) : (
          <>
            <ul className="mt-3 space-y-2">
              {res.notes.map((n) => (
                <li key={n} className="rounded-lg bg-surface-2 px-3 py-2 text-sm text-ink">
                  {n}
                </li>
              ))}
            </ul>
            <div className="mt-4 space-y-4">
              {res.deltas.map((d) => (
                <div key={d.projectId} className="rounded-lg border border-line p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link href={`/pd/${pdId}/projects/${d.projectId}`} className="font-medium text-ink hover:text-accent-ink">
                      {d.name}
                    </Link>
                    <span className="text-xs">
                      <span className={STATUS[d.before.status]}>{d.before.status}</span> → <span className={`font-semibold ${STATUS[d.after.status]}`}>{d.after.status}</span>
                    </span>
                  </div>
                  <div className="tabular mt-2 grid grid-cols-[52px_1fr_120px] items-center gap-x-2 gap-y-1 text-xs">
                    <span className="text-ink-2">Before</span>
                    <span className="h-2 rounded-full bg-crit/70" style={{ width: `${(Math.max(0, d.before.slipDays) / maxSlip) * 100}%`, minWidth: 2 }} />
                    <span className="text-ink">
                      {d.before.slipDays > 0 ? `${nDays(d.before.slipDays)} late` : "on time"}
                    </span>
                    <span className="text-ink-2">After</span>
                    <span className={`h-2 rounded-full ${d.after.slipDays > d.before.slipDays ? "bg-crit" : "bg-good"}`} style={{ width: `${(Math.max(0, d.after.slipDays) / maxSlip) * 100}%`, minWidth: 2 }} />
                    <span className="font-semibold text-ink">
                      {d.after.slipDays > 0 ? `${nDays(d.after.slipDays)} late` : "on time"}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-ink-2">
                    Velocity {d.before.velocity.toFixed(1)} → {d.after.velocity.toFixed(1)} pts/week · forecast {fmtDate(d.after.forecast)}
                  </p>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
