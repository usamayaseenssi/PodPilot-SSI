// What-If simulator: move people, shift dates or cut scope on a working copy of the viewer's data
// and compare every affected project before and after. Same forecast model as everywhere else.
import { withCompany, workingCopy } from "./data/context";
import { company } from "./data/seed";
import { activeMilestone, allocationPct, projectHealth, velocity } from "./metrics";
import type { Company } from "./types";
import { addDays } from "./dates";

export interface WhatIfInput {
  moves?: { personId: string; projectId: string; pct: number }[];
  shifts?: { projectId: string; days: number }[];
  cuts?: { projectId: string; points: number }[];
}

export interface ProjectDelta {
  projectId: string;
  name: string;
  before: { slipDays: number; forecast: string; status: string; velocity: number };
  after: { slipDays: number; forecast: string; status: string; velocity: number };
}


function snapshot(ids: string[]) {
  return Object.fromEntries(
    ids.map((id) => {
      const h = projectHealth(id);
      return [id, { slipDays: h.active.slipDays, forecast: h.active.forecastDate, status: h.computedStatus, velocity: h.active.velocity }];
    }),
  );
}

/** Apply the changes to `c` (a working copy bound as the current company). */
function apply(c: Company, input: WhatIfInput) {
  for (const m of input.moves ?? []) {
    const person = c.people.find((p) => p.id === m.personId);
    const target = c.projects.find((p) => p.id === m.projectId);
    if (!person || !target || m.pct <= 0) continue;
    const free = Math.max(0, 100 - allocationPct(person.id));
    const taken = Math.max(0, m.pct - free);
    // Time beyond their free capacity comes out of their other projects (largest first).
    let left = taken;
    for (const a of c.allocations.filter((x) => x.personId === person.id && x.projectId !== target.id).sort((x, y) => y.pct - x.pct)) {
      if (left <= 0) break;
      const cut = Math.min(a.pct, left);
      const teamPct = c.allocations.filter((x) => x.projectId === a.projectId).reduce((s, x) => s + x.pct, 0) || 1;
      const homeV = velocity(a.projectId);
      c.projects = c.projects.map((p) => (p.id === a.projectId ? { ...p, velocityBoost: (p.velocityBoost ?? 0) - homeV * (cut / teamPct) } : p));
      c.allocations = c.allocations.map((x) => (x === a ? { ...x, pct: x.pct - cut } : x));
      left -= cut;
    }
    // Capacity added to the target: QA scales QA-bound throughput, others add ~6 pts/week per FTE.
    const v = velocity(target.id);
    const isQa = person.skills.includes("qa");
    const qaPct = c.allocations.filter((a) => a.projectId === target.id && c.people.find((p) => p.id === a.personId)?.skills.includes("qa")).reduce((s, a) => s + a.pct, 0);
    const newV = Math.min(isQa && qaPct ? v * ((qaPct + m.pct) / qaPct) : v + (m.pct / 100) * 6, Math.max(v, target.devCapacityPtsPerWeek));
    c.projects = c.projects.map((p) => (p.id === target.id ? { ...p, velocityBoost: (p.velocityBoost ?? 0) + (newV - v) } : p));
    c.allocations = [...c.allocations, { personId: person.id, projectId: target.id, pct: m.pct }];
  }
  for (const s of input.shifts ?? []) {
    const ms = activeMilestone(s.projectId);
    c.milestones = c.milestones.map((x) => (x.id === ms.id ? { ...x, dueDate: addDays(x.dueDate, s.days) } : x));
  }
  for (const cut of input.cuts ?? []) {
    const ms = activeMilestone(cut.projectId);
    let left = cut.points;
    // Defer the largest open To Do stories to the next milestone until the cut is reached.
    const movable = c.issues.filter((i) => i.milestoneId === ms.id && i.status === "To Do" && i.type === "Story").sort((a, b) => b.points - a.points);
    const deferred = new Set<string>();
    for (const i of movable) {
      if (left <= 0) break;
      deferred.add(i.id);
      left -= i.points;
    }
    c.issues = c.issues.map((i) => (deferred.has(i.id) ? { ...i, milestoneId: `${ms.id}-deferred` } : i));
  }
}

export function runWhatIf(input: WhatIfInput): { deltas: ProjectDelta[]; notes: string[] } {
  const touched = new Set<string>([...(input.moves ?? []).map((m) => m.projectId), ...(input.shifts ?? []).map((s) => s.projectId), ...(input.cuts ?? []).map((c) => c.projectId)]);
  for (const m of input.moves ?? []) for (const a of company.allocations.filter((x) => x.personId === m.personId)) touched.add(a.projectId);
  const ids = company.projects.filter((p) => touched.has(p.id)).map((p) => p.id);
  const before = snapshot(ids);
  const copy = workingCopy(company);
  return withCompany(copy, () => {
    apply(copy, input);
    const after = snapshot(ids);
    const deltas = ids.map((id) => ({ projectId: id, name: company.projects.find((p) => p.id === id)!.name, before: before[id], after: after[id] }));
    const notes: string[] = [];
    for (const d of deltas) {
      if (after[d.projectId].slipDays < before[d.projectId].slipDays) notes.push(`${d.name} gains ${before[d.projectId].slipDays - Math.max(0, after[d.projectId].slipDays)} days.`);
      if (after[d.projectId].slipDays > before[d.projectId].slipDays) notes.push(`${d.name} loses ${after[d.projectId].slipDays - before[d.projectId].slipDays} days: this is the cost of the move.`);
      if (after[d.projectId].status !== before[d.projectId].status) notes.push(`${d.name} goes ${before[d.projectId].status} → ${after[d.projectId].status}.`);
    }
    for (const m of input.moves ?? []) {
      const p = company.people.find((x) => x.id === m.personId);
      if (p && allocationPct(p.id) > 100) notes.push(`${p.name} would be booked at ${allocationPct(p.id)}%.`);
    }
    if (!notes.length) notes.push("No change to any forecast.");
    return { deltas, notes };
  });
}
