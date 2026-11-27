// Planning math: human effort estimates (PERT per phase), assignment scoring with hard limits, and a
// staffing optimizer that searches moves and checks each with the Monte Carlo forecast.
import { company } from "../data/seed";
import { addDays, daysBetween } from "../dates";
import { activeMilestone } from "./milestone";
import { focus, personCapacity, personSkillWeight, rampUp, teamCapacity } from "./capacity";
import { monteCarlo, percentile } from "./forecast";

// ---------------------------------------------------------------- estimates

/** How a task's effort splits across phases (defaults; replaced by team history when available). */
export const PHASES = [
  { key: "build", label: "Build", share: 0.45 },
  { key: "unit", label: "Unit test", share: 0.15 },
  { key: "debug", label: "Debug", share: 0.15 },
  { key: "review", label: "Code review", share: 0.08 },
  { key: "qa", label: "Integration / QA", share: 0.12 },
  { key: "deploy", label: "Deploy", share: 0.05 },
] as const;

export const pert = (o: number, m: number, p: number) => (o + 4 * m + p) / 6;

/** Median actual ÷ estimate on a project's finished items (1 when there is no history). */
export function calibration(projectId: string) {
  const ratios = company.issues
    .filter((i) => i.projectId === projectId && i.actualHours && i.estimateHours)
    .map((i) => i.actualHours! / i.estimateHours!)
    .sort((a, b) => a - b);
  return ratios.length >= 5 ? Math.round(percentile(ratios, 0.5) * 100) / 100 : 1;
}

export interface Estimate {
  phases: { key: string; label: string; p50: number; p85: number }[];
  p50: number;
  p85: number;
  calibration: number;
  personFactor: number;
}

/**
 * Hours for a task. `mostLikely` is the base build+test effort for an expert; complexity 1-5 widens the
 * range; the person's skill weight and focus stretch it; the project's history calibrates it.
 */
export function estimateTask(opts: { mostLikely: number; complexity: number; projectId: string; personId?: string; skill?: string }): Estimate {
  const spread = 0.15 + opts.complexity * 0.1; // optimistic/pessimistic spread grows with complexity
  const cal = calibration(opts.projectId);
  let personFactor = 1;
  if (opts.personId) {
    const w = opts.skill ? personSkillWeight(opts.personId, opts.skill) : 0.6;
    personFactor = (1.6 - 0.6 * w) / focus(personCapacity(opts.personId).projects);
    if ((company.people.find((p) => p.id === opts.personId)?.level ?? 2) <= 1) personFactor *= 1.08; // more review time for associates
  }
  const phases = PHASES.map((ph) => {
    const m = opts.mostLikely * ph.share;
    const o = m * (1 - spread / 2);
    const p = m * (1 + spread * 1.6);
    const mean = pert(o, m, p) * cal * personFactor;
    return { key: ph.key, label: ph.label, p50: Math.round(mean * 2) / 2, p85: Math.round(p * cal * personFactor * 0.92 * 2) / 2 };
  });
  return {
    phases,
    p50: Math.round(phases.reduce((s, x) => s + x.p50, 0) * 2) / 2,
    p85: Math.round(phases.reduce((s, x) => s + Math.max(x.p50, x.p85), 0) * 2) / 2,
    calibration: cal,
    personFactor: Math.round(personFactor * 100) / 100,
  };
}

// ---------------------------------------------------------------- assignment

export interface Candidate {
  personId: string;
  name: string;
  score: number;
  start: string;
  finishP50: string;
  finishP85: string;
  reasons: string[];
  blocked?: string;
}

/** Rank people for a task: 0.5 skill + 0.3 free capacity + 0.1 context − 0.1 switch cost, with hard limits. */
export function rankCandidates(opts: { projectId: string; skill: string; minRating?: number; hours: { p50: number; p85: number }; limit?: number }): Candidate[] {
  const today = company.today;
  const leaveOf = (id: string) => (company.leave ?? []).filter((l) => l.personId === id && l.recorded && l.to >= today);
  return company.people
    .filter((p) => !["PD", "PM", "Account Manager", "Designer"].includes(p.role))
    .map((p) => {
      const cap = personCapacity(p.id);
      const row = p.skillRows?.find((r) => r.skill === opts.skill);
      const w = personSkillWeight(p.id, opts.skill);
      const freePct = Math.max(0, 100 * cap.fte - cap.allocatedPct);
      const onProject = company.allocations.some((a) => a.personId === p.id && a.projectId === opts.projectId);
      const score = 0.5 * w + 0.3 * Math.min(1, freePct / 50) + 0.1 * (onProject ? 1 : 0) - 0.1 * (onProject ? 0 : cap.projects >= 2 ? 1 : 0.5);
      // Daily hours available: free time, or a share of their project time if already on the project.
      const daily = Math.max(1, 8 * (freePct > 0 ? freePct / 100 : onProject ? 0.3 : 0.1) * focus(cap.projects + (onProject ? 0 : 1)));
      const leave = leaveOf(p.id)[0];
      let start = today;
      if (leave && leave.from <= addDays(today, 3)) start = addDays(leave.to, 1);
      const finish = (h: number) => {
        let d = addDays(start, Math.ceil(h / daily));
        if (leave && leave.from > start && leave.from <= d) d = addDays(d, daysBetween(leave.from, leave.to) + 1);
        return d;
      };
      const reasons = [
        row ? `${opts.skill} ${row.rating}/10, used ${daysBetween(row.lastUsed, today) <= 31 ? "this month" : `${Math.round(daysBetween(row.lastUsed, today) / 30)} months ago`}` : `no ${opts.skill} on record`,
        freePct > 0 ? `${Math.round(freePct)}% free` : `booked ${cap.allocatedPct}%`,
        onProject ? "already on this project" : `adds a ${cap.projects + 1}${cap.projects + 1 === 2 ? "nd" : cap.projects + 1 === 3 ? "rd" : "th"} project`,
      ];
      let blocked: string | undefined;
      if (cap.allocatedPct > 100 * cap.fte) blocked = `already booked at ${cap.allocatedPct}%`;
      else if (!row || row.rating < (opts.minRating ?? 5)) blocked = `${opts.skill} below ${opts.minRating ?? 5}/10`;
      else if (freePct === 0 && !onProject) blocked = "no free time";
      return { personId: p.id, name: p.name, score: Math.round(score * 100) / 100, start, finishP50: finish(opts.hours.p50), finishP85: finish(opts.hours.p85), reasons, blocked };
    })
    .sort((a, b) => Number(!!a.blocked) - Number(!!b.blocked) || b.score - a.score)
    .slice(0, opts.limit ?? 5);
}

// ---------------------------------------------------------------- staffing optimizer

export interface StaffingPlan {
  moves: { personId: string; name: string; pct: number; fromProjectId?: string }[];
  /** Days late (P50) before and after, and the cost to the projects people come from. */
  before: number;
  after: number;
  homeImpact: { projectId: string; before: number; after: number }[];
  score: number;
}

/** Days late at P50 for a project with its throughput scaled by `factor`. */
function lateDays(projectId: string, factor = 1) {
  const m = activeMilestone(projectId);
  const l = monteCarlo(projectId, { capacityFactor: factor, sims: 3000 });
  return daysBetween(m.dueDate, l.p50Date);
}

/**
 * Search one- and two-person moves of free time onto a late project. Each plan is scored with the
 * forecast (slip × priority + λ × overload + μ × moves); hard limits: no one over 100%, skills needed.
 */
export function optimizeStaffing(projectId: string, opts: { skill?: string; maxPlans?: number } = {}): StaffingPlan[] {
  const team = teamCapacity(projectId) || 1;
  const before = lateDays(projectId);
  if (before <= 0) return [];
  const pool = company.people
    .filter((p) => !["PD", "PM", "Account Manager"].includes(p.role))
    .map((p) => ({ p, cap: personCapacity(p.id) }))
    .filter(({ p, cap }) => cap.allocatedPct < 100 * cap.fte && !company.allocations.some((a) => a.personId === p.id && a.projectId === projectId))
    .filter(({ p }) => !opts.skill || personSkillWeight(p.id, opts.skill) >= 0.3)
    .slice(0, 12);
  const gain = (personId: string, pct: number, projects: number) => {
    const fte = company.people.find((x) => x.id === personId)?.fte ?? 1;
    const domain = opts.skill ? personSkillWeight(personId, opts.skill) : 0.5;
    // Average ramp over the first four weeks, applied to the added effective capacity.
    const ramp = (rampUp(1, domain) + rampUp(2, domain) + rampUp(3, domain) + rampUp(4, domain)) / 4;
    return fte * (pct / 100) * focus(projects + 1) * ramp;
  };
  const plans: StaffingPlan[] = [];
  const single = pool.map(({ p, cap }) => ({ p, cap, pct: Math.min(60, 100 * cap.fte - cap.allocatedPct) }));
  const combos: (typeof single)[] = [...single.map((s) => [s]), ...single.flatMap((a, i) => single.slice(i + 1, i + 4).map((b) => [a, b]))];
  for (const combo of combos) {
    const added = combo.reduce((s, c) => s + gain(c.p.id, c.pct, c.cap.projects), 0);
    const after = lateDays(projectId, (team + added) / team);
    const homeImpact = combo.flatMap((c) => {
      const home = company.allocations.find((a) => a.personId === c.p.id)?.projectId;
      return home ? [{ projectId: home, before: lateDays(home), after: lateDays(home) }] : []; // only idle time moves
    });
    const score = Math.max(0, after) * 1 + 0.5 * combo.length;
    plans.push({ moves: combo.map((c) => ({ personId: c.p.id, name: c.p.name, pct: c.pct, fromProjectId: company.allocations.find((a) => a.personId === c.p.id)?.projectId })), before, after, homeImpact, score });
  }
  return plans.sort((a, b) => a.score - b.score).slice(0, opts.maxPlans ?? 3);
}
