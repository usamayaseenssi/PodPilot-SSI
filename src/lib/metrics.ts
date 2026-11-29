// All numbers shown in the app are computed here, from source records. Agents reason about
// these numbers; they never produce them.
import { company, dayOffset } from "./data/seed";
import { nDays, daysBetween } from "./dates";
import { monteCarlo } from "./math/forecast";
import { activeMilestone } from "./math/milestone";
import { DELIVERY_ROLES, type Milestone, type Rag, type Scope } from "./types";

export { activeMilestone };


export function scopedProjects(scope: Scope) {
  return company.projects.filter((p) => p.pdId === scope.id);
}

/** Points resolved in the last 14 days, per week. */
export function velocity(projectId: string): number {
  const from = dayOffset(-14);
  const pts = company.issues
    .filter((i) => i.projectId === projectId && i.resolvedAt && i.resolvedAt >= from && i.resolvedAt <= company.today)
    .reduce((s, i) => s + i.points, 0);
  const project = company.projects.find((p) => p.id === projectId);
  const boost = project?.velocityBoost ?? 0;
  // Approved staffing adds capacity on top of measured pace, capped at what the team can build.
  return boost ? Math.min(pts / 2 + boost, Math.max(pts / 2, project!.devCapacityPtsPerWeek)) : pts / 2;
}

export function forecast(remaining: number, velocityPerWeek: number, daysToDue: number) {
  const forecastDays = remaining === 0 ? 0 : velocityPerWeek === 0 ? 999 : Math.ceil((remaining / velocityPerWeek) * 7);
  return { forecastDays, slipDays: forecastDays - daysToDue };
}

export function milestoneProgress(m: Milestone, velocityOverride?: number) {
  const items = company.issues.filter((i) => i.milestoneId === m.id);
  const total = items.reduce((s, i) => s + i.points, 0);
  const done = items.filter((i) => i.status === "Done").reduce((s, i) => s + i.points, 0);
  const duration = daysBetween(m.startDate, m.dueDate);
  const elapsed = Math.min(Math.max(daysBetween(m.startDate, company.today), 0), duration);
  const base = velocity(m.projectId);
  const v = velocityOverride ?? base;
  const daysToDue = daysBetween(company.today, m.dueDate);
  // Landing range from the Monte Carlo forecast; a what-if velocity scales the sampled pace.
  const landing = monteCarlo(m.projectId, { milestone: m, capacityFactor: velocityOverride && base ? velocityOverride / base : 1 });
  const remaining = total - done;
  const forecastDays = remaining <= 0 ? 0 : landing.p50Days;
  const slipDays = remaining <= 0 ? Math.min(0, forecastDays - daysToDue) : forecastDays - daysToDue;
  return {
    milestoneId: m.id,
    name: m.name,
    dueDate: m.dueDate,
    totalPoints: total,
    donePoints: done,
    pctDone: total ? Math.round((done / total) * 100) : 100,
    pctExpected: duration ? Math.round((elapsed / duration) * 100) : 100,
    velocity: v,
    daysToDue,
    forecastDate: dayOffset(forecastDays),
    slipDays,
    /** 85% confidence landing and slip (range end). */
    forecastP85: remaining <= 0 ? dayOffset(0) : landing.p85Date,
    slipP85: remaining <= 0 ? slipDays : landing.p85Days - daysToDue,
    confidence: landing.confidence,
  };
}

export function allocationPct(personId: string): number {
  return company.allocations.filter((a) => a.personId === personId).reduce((s, a) => s + a.pct, 0);
}

export function reviewStats(projectId: string) {
  const prs = company.pullRequests.filter((p) => p.projectId === projectId);
  const byReviewer: Record<string, number> = {};
  for (const p of prs) byReviewer[p.reviewerId] = (byReviewer[p.reviewerId] ?? 0) + 1;
  const [topReviewerId, topCount] = Object.entries(byReviewer).sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  const waits = prs.map((p) => p.reviewWaitDays).sort((a, b) => a - b);
  const mid = Math.floor(waits.length / 2);
  const median = waits.length === 0 ? 0 : waits.length % 2 ? waits[mid] : (waits[mid - 1] + waits[mid]) / 2;
  return {
    prCount: prs.length,
    topReviewerId,
    topReviewerSharePct: prs.length ? Math.round((topCount / prs.length) * 100) : 0,
    medianWaitDays: Math.round(median * 10) / 10,
    prIds: prs.map((p) => p.id),
  };
}

/** Thresholds behind Red / Amber / Green. Shown on screen, so the rule is never a black box. */
export const STATUS_RULES = {
  red: { slipDays: 5, overdueDeps: 3, effortGapPct: 20 },
  amber: { slipDays: 0, effortGapPct: 10, allocationPct: 100, reviewWaitDays: 3, criticalBugs: 0 },
} as const;

export interface StatusCheck {
  level: "Red" | "Amber";
  rule: string;
  /** What the data shows for this project. */
  actual: string;
  hit: boolean;
}

export function projectHealth(projectId: string, velocityOverride?: number) {
  const p = company.projects.find((x) => x.id === projectId)!;
  const ms = company.milestones.filter((m) => m.projectId === projectId);
  const all = company.issues.filter((i) => i.projectId === projectId);
  const total = all.reduce((s, i) => s + i.points, 0);
  const done = all.filter((i) => i.status === "Done").reduce((s, i) => s + i.points, 0);
  const progressPct = Math.round((done / total) * 100);
  const effortPct = Math.round((p.loggedHours / p.plannedHours) * 100);
  const active = milestoneProgress(activeMilestone(projectId), velocityOverride);
  const overdueDeps = all.filter((i) => i.type === "Dependency" && i.status !== "Done" && i.dueDate && i.dueDate < company.today);
  const criticalBugs = all.filter((i) => i.type === "Bug" && i.priority === "Critical" && i.status !== "Done");
  const team = company.allocations.filter((a) => a.projectId === projectId).map((a) => a.personId);
  const overloaded = team.filter((id) => allocationPct(id) > 100);
  const reviews = reviewStats(projectId);
  const effortGapPct = effortPct - progressPct;

  const R = STATUS_RULES.red;
  const A = STATUS_RULES.amber;
  const days = (n: number) => (n > 0 ? `${nDays(n)} late` : n === 0 ? "on time" : `${nDays(-n)} early`);
  const checks: StatusCheck[] = [
    { level: "Red", rule: `Forecast more than ${nDays(R.slipDays)} late`, actual: days(active.slipDays), hit: active.slipDays > R.slipDays },
    { level: "Red", rule: `${R.overdueDeps}+ overdue client dependencies`, actual: `${overdueDeps.length} overdue`, hit: overdueDeps.length >= R.overdueDeps },
    { level: "Red", rule: `Effort used more than ${R.effortGapPct} points ahead of work done`, actual: `${effortPct}% hours used, ${progressPct}% done`, hit: effortGapPct > R.effortGapPct },
    { level: "Amber", rule: "Forecast late at all", actual: days(active.slipDays), hit: active.slipDays > A.slipDays },
    { level: "Amber", rule: `Effort used more than ${A.effortGapPct} points ahead of work done`, actual: `gap ${effortGapPct} points`, hit: effortGapPct > A.effortGapPct },
    { level: "Amber", rule: `Someone booked over ${A.allocationPct}%`, actual: overloaded.length ? overloaded.map((id) => `${company.people.find((x) => x.id === id)?.name.split(" ")[0]} ${allocationPct(id)}%`).join(", ") : "nobody", hit: overloaded.length > 0 },
    { level: "Amber", rule: `Code reviews wait more than ${A.reviewWaitDays} days`, actual: `median ${reviews.medianWaitDays} days`, hit: reviews.medianWaitDays > A.reviewWaitDays },
    { level: "Amber", rule: "A critical bug is open", actual: `${criticalBugs.length} open`, hit: criticalBugs.length > A.criticalBugs },
  ];
  const computedStatus: Rag = checks.some((c) => c.level === "Red" && c.hit) ? "Red" : checks.some((c) => c.hit) ? "Amber" : "Green";

  const report = company.statusReports.find((r) => r.projectId === projectId);
  return {
    project: p,
    milestones: ms.map((m) => milestoneProgress(m, velocityOverride)),
    active,
    progressPct,
    effortPct,
    effortGapPct,
    overdueDepIds: overdueDeps.map((i) => i.id),
    criticalBugIds: criticalBugs.map((i) => i.id),
    overloadedIds: overloaded,
    reviews,
    computedStatus,
    statusChecks: checks,
    reportedStatus: report?.reportedStatus ?? "Green",
    reportId: report?.id,
    teamSize: team.length,
  };
}

export type ProjectHealth = ReturnType<typeof projectHealth>;

const ragRank: Record<Rag, number> = { Green: 0, Amber: 1, Red: 2 };

/** "Watermelon": reported green, computed red. */
export const isWatermelon = (h: ProjectHealth) => ragRank[h.computedStatus] - ragRank[h.reportedStatus] >= 2;

export function pdRollup(pdId: string) {
  const pd = company.people.find((p) => p.id === pdId)!;
  const health = company.projects.filter((p) => p.pdId === pdId).map((p) => projectHealth(p.id));
  const team = [...new Set(company.allocations.filter((a) => health.some((h) => h.project.id === a.projectId)).map((a) => a.personId))];
  const utilizationPct = Math.round(team.reduce((s, id) => s + allocationPct(id), 0) / team.length);
  const red = health.filter((h) => h.computedStatus === "Red").length;
  const amber = health.filter((h) => h.computedStatus === "Amber").length;
  const daysLate = health.reduce((s, h) => s + Math.max(0, h.active.slipDays), 0);
  const watermelons = health.filter(isWatermelon).length;
  return {
    pd,
    health,
    onTimePct: Math.round((health.filter((h) => h.active.slipDays <= 0).length / health.length) * 100),
    red,
    amber,
    /** Sum of forecast days late across the PD's late milestones. */
    daysLate,
    lateProjects: health.filter((h) => h.active.slipDays > 0).length,
    utilizationPct,
    watermelons,
  };
}

/** The PD who owns a person's home project (used to route lending requests). */
export function homePdOf(personId: string): string | undefined {
  const projectId = company.allocations.find((a) => a.personId === personId)?.projectId;
  return company.projects.find((p) => p.id === projectId)?.pdId ?? company.people.find((p) => p.id === personId)?.pdId;
}

/** People with spare capacity; shown as a resourcing opportunity, never as a risk. */
export function idleCapacity() {
  return company.people
    .filter((p) => DELIVERY_ROLES.includes(p.role))
    .map((p) => ({ person: p, allocatedPct: allocationPct(p.id), freePct: 100 - allocationPct(p.id) }))
    .filter((x) => x.freePct >= 20);
}

/** What-if: lend part of a person's free time to a project for the rest of the milestone. */
export function whatIfAddPerson(projectId: string, personId: string, pct: number) {
  const before = projectHealth(projectId);
  const person = company.people.find((p) => p.id === personId)!;
  const project = before.project;
  const v = before.active.velocity;
  let newV: number;
  if (person.skills.includes("qa")) {
    // QA-bound projects scale with QA capacity, capped by what the dev team can build.
    const qaPct = company.allocations
      .filter((a) => a.projectId === projectId)
      .filter((a) => company.people.find((p) => p.id === a.personId)?.skills.includes("qa"))
      .reduce((s, a) => s + a.pct, 0);
    newV = Math.min(qaPct ? v * ((qaPct + pct) / qaPct) : v, project.devCapacityPtsPerWeek);
  } else {
    newV = Math.min(v + (pct / 100) * 6, project.devCapacityPtsPerWeek);
  }
  const after = projectHealth(projectId, newV);
  const homeProjectId = company.allocations.find((a) => a.personId === personId)?.projectId;
  const home = homeProjectId ? projectHealth(homeProjectId) : undefined;
  return {
    person,
    pct,
    target: {
      projectId,
      before: { slipDays: before.active.slipDays, status: before.computedStatus, forecast: before.active.forecastDate, velocity: v },
      after: { slipDays: after.active.slipDays, status: after.computedStatus, forecast: after.active.forecastDate, velocity: newV },
    },
    // Only idle time is lent, so the home project's plan is unchanged.
    home: home && { projectId: home.project.id, status: home.computedStatus, slipDays: home.active.slipDays },
  };
}

/** Asserts the demo figures quoted in the spec and the guided tour. */
export function checkSeed(): string[] {
  const errors: string[] = [];
  const expect = (label: string, actual: unknown, wanted: unknown) => {
    if (actual !== wanted) errors.push(`${label}: expected ${wanted}, got ${actual}`);
  };
  const atlas = projectHealth("atlas");
  expect("Atlas M3 % done", atlas.active.pctDone, 48);
  expect("Atlas M3 % expected", atlas.active.pctExpected, 64);
  expect("Atlas slip days", atlas.active.slipDays, 8);
  expect("Atlas status", atlas.computedStatus, "Red");
  const nova = projectHealth("nova");
  expect("Nova overdue deps", nova.overdueDepIds.length, 3);
  expect("Nova reported", nova.reportedStatus, "Green");
  expect("Nova computed", nova.computedStatus, "Red");
  expect("Daniel days late", pdRollup("pd-daniel").daysLate, atlas.active.slipDays + Math.max(0, nova.active.slipDays));
  expect("Usman allocation", allocationPct("eng-usman"), 140);
  expect("Bilal allocation", allocationPct("qa-bilal"), 120);
  const vega = projectHealth("vega");
  expect("Vega top reviewer share", vega.reviews.topReviewerSharePct, 70);
  expect("Vega median wait", vega.reviews.medianWaitDays, 3.4);
  const lyra = projectHealth("lyra");
  expect("Lyra effort used", lyra.effortPct, 82);
  expect("Lyra progress", lyra.progressPct, 55);
  expect("Orion status", projectHealth("orion").computedStatus, "Green");
  expect("People count", company.people.length, 52);
  expect("No AVP role", company.people.some((p) => (p.role as string) === "AVP"), false);
  expect("Kite status", projectHealth("kite").computedStatus, "Green");
  expect("Imran allocation", allocationPct("eng-imran"), 100);
  expect("Daniel projects", company.projects.filter((p) => p.pdId === "pd-daniel").length, 3);
  expect("Everyone has a level", company.people.every((p) => typeof p.level === "number"), true);
  expect("Engineers have skill levels", company.people.filter((p) => p.role.includes("Engineer") || p.role === "Tech Lead").every((p) => Object.keys(p.skillLevels ?? {}).length >= 2), true);
  const move = whatIfAddPerson("atlas", "qa-sana", 60);
  expect("What-if Atlas slip after Sana", move.target.after.slipDays <= 0, true);
  expect("What-if Orion unchanged", move.home?.status, "Green");
  const watermelons = company.projects.map((p) => projectHealth(p.id)).filter(isWatermelon).map((h) => h.project.id);
  expect("Watermelons", watermelons.join(","), "nova");
  return errors;
}
