// Skills: who is best for what. Pure functions over the company data (same rule as metrics.ts:
// numbers come from records, so the UI and the agents agree).
import { company } from "./data/seed";
import { allocationPct } from "./metrics";
import { DELIVERY_ROLES } from "./types";

const teamOf = (projectId: string) => new Set(company.allocations.filter((a) => a.projectId === projectId).map((a) => a.personId));
const projectsOf = (personId: string) => company.allocations.filter((a) => a.personId === personId).map((a) => ({ projectId: a.projectId, pct: a.pct }));
const pdOf = (personId: string) => {
  const home = company.allocations.find((a) => a.personId === personId)?.projectId;
  return company.projects.find((p) => p.id === home)?.pdId;
};

/** Every skill anyone has, most common first. */
export function allSkills(): string[] {
  const freq: Record<string, number> = {};
  for (const p of company.people) for (const s of Object.keys(p.skillLevels ?? {})) freq[s] = (freq[s] ?? 0) + 1;
  return Object.entries(freq)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([s]) => s);
}

export interface FitCandidate {
  id: string;
  name: string;
  role: string;
  level: number;
  freePct: number;
  allocatedPct: number;
  projects: { projectId: string; pct: number }[];
  pdId?: string;
  /** Higher is better: skill level matters most, free capacity breaks ties. */
  score: number;
}

/**
 * People ranked for one skill. Score = level × 20 + free capacity × 0.4, so a level-5 expert
 * who is fully booked still ranks above a level-2 person with spare time, but free time decides
 * between people of similar level.
 */
export function bestFit(skill: string, opts: { minLevel?: number; limit?: number } = {}): FitCandidate[] {
  return company.people
    .filter((p) => DELIVERY_ROLES.includes(p.role) && (p.skillLevels?.[skill] ?? 0) >= (opts.minLevel ?? 1))
    .map((p) => {
      const level = p.skillLevels![skill];
      const allocatedPct = allocationPct(p.id);
      const freePct = Math.max(0, 100 - allocatedPct);
      return { id: p.id, name: p.name, role: p.role, level, freePct, allocatedPct, projects: projectsOf(p.id), pdId: pdOf(p.id), score: level * 20 + freePct * 0.4 };
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, opts.limit ?? 50);
}

/** For each skill a project needs: the team's best level, who has it, and help from outside if short. */
export function skillCoverage(projectId: string) {
  const project = company.projects.find((p) => p.id === projectId)!;
  const team = teamOf(projectId);
  return (project.requiredSkills ?? []).map(({ skill, min }) => {
    const inTeam = company.people
      .filter((p) => team.has(p.id) && (p.skillLevels?.[skill] ?? 0) > 0)
      .map((p) => ({ id: p.id, name: p.name, level: p.skillLevels![skill], allocatedPct: allocationPct(p.id) }))
      .sort((a, b) => b.level - a.level);
    const best = inTeam[0]?.level ?? 0;
    const covered = best >= min;
    // Single point of failure: only one person meets the bar.
    const thin = inTeam.filter((x) => x.level >= min).length === 1;
    const outside = covered && !thin ? [] : bestFit(skill, { minLevel: min }).filter((c) => !team.has(c.id) && c.freePct >= 20).slice(0, 3);
    return { skill, min, best, covered, thin, inTeam, outside };
  });
}
export type SkillCoverage = ReturnType<typeof skillCoverage>;
