// People math: real capacity after focus loss, skill weight from portal rows, ramp-up when moved.
import { company } from "../data/seed";
import { daysBetween } from "../dates";
import type { SkillRow } from "../types";

/** Share of a person's time that turns into work, by number of projects (context switching). */
export const FOCUS = [1, 1, 0.8, 0.6, 0.45] as const;
export const focus = (projects: number) => FOCUS[Math.min(Math.max(projects, 1), 4)];

/** Real capacity: FTE × allocation × focus, as a share of one full-time person. */
export function personCapacity(personId: string) {
  const p = company.people.find((x) => x.id === personId);
  const allocs = company.allocations.filter((a) => a.personId === personId);
  const allocatedPct = allocs.reduce((s, a) => s + a.pct, 0);
  const fte = p?.fte ?? 1;
  const f = focus(allocs.length);
  return {
    personId,
    fte,
    projects: allocs.length,
    allocatedPct,
    focus: f,
    /** Effective share per project (fraction of one FTE that becomes work on that project). */
    perProject: allocs.map((a) => ({ projectId: a.projectId, effective: Math.round(fte * (a.pct / 100) * f * 100) / 100 })),
    /** Booked beyond 100% of FTE. */
    overload: Math.max(0, allocatedPct - 100 * fte),
  };
}

/** Effective team capacity on a project, in full-time equivalents of real work. */
export function teamCapacity(projectId: string) {
  return company.allocations
    .filter((a) => a.projectId === projectId)
    .reduce((s, a) => s + (personCapacity(a.personId).perProject.find((x) => x.projectId === projectId)?.effective ?? 0), 0);
}

/** Skill weight 0..1 from a portal row: rating × recency decay × experience. */
export function skillWeight(row: SkillRow, today = company.today) {
  const months = Math.max(0, daysBetween(row.lastUsed, today) / 30.4);
  const recency = Math.exp(-months / 12);
  const experience = Math.min(1, 0.5 + row.years / 4);
  return Math.round((row.rating / 10) * recency * experience * 100) / 100;
}

export function personSkillWeight(personId: string, skill: string) {
  const row = company.people.find((p) => p.id === personId)?.skillRows?.find((r) => r.skill === skill);
  return row ? skillWeight(row) : 0;
}

/** Productivity of someone newly moved onto a project, by week (Brooks's law); skipped for domain experts. */
export function rampUp(week: number, domainWeight: number) {
  if (domainWeight >= 0.7) return 1;
  return [0.25, 0.5, 0.75, 1][Math.min(Math.max(week, 1), 4) - 1];
}
