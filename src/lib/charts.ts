// Chart data for the PD views. Same rule as metrics.ts: every number comes from source records,
// so the charts agree with the agents and with the Critic.
import { company, dayOffset } from "./data/seed";
import { activeMilestone, allocationPct, milestoneProgress, projectHealth, velocity } from "./metrics";
import { addDays, daysBetween } from "./dates";




/** One row per project for the Landing forecast chart. */
export function landingForecast(projectIds: string[]) {
  return projectIds.map((id) => {
    const h = projectHealth(id);
    const m = activeMilestone(id);
    const a = h.active;
    const remaining = a.totalPoints - a.donePoints;
    return {
      projectId: id,
      name: h.project.name,
      client: h.project.client,
      milestone: a.name,
      start: m.startDate,
      due: a.dueDate,
      // Monte Carlo range: P50 likely, P85 late end; the early end mirrors the spread below P50.
      likely: a.forecastDate,
      early: remaining <= 0 ? company.today : addDays(a.forecastDate, -Math.max(1, Math.round(daysBetween(a.forecastDate, a.forecastP85) / 2))),
      late: a.forecastP85,
      slipDays: a.slipDays,
      pctDone: a.pctDone,
      status: h.computedStatus,
    };
  });
}
export type LandingRow = ReturnType<typeof landingForecast>[number];

/** Burn-up for a project's active milestone: done line, scope line, forecast cone. Weekly points. */
export function burnup(projectId: string) {
  const m = activeMilestone(projectId);
  const p = milestoneProgress(m);
  const items = company.issues.filter((i) => i.milestoneId === m.id);
  const v = velocity(projectId);
  // Forecast rates that reach the full scope exactly on the Monte Carlo P50 and P85 dates.
  const remaining = p.totalPoints - p.donePoints;
  const rateTo = (d: string) => (remaining <= 0 ? 0 : (remaining * 7) / Math.max(1, daysBetween(company.today, d)));
  const likelyRate = rateTo(p.forecastDate);
  const slowRate = rateTo(p.forecastP85);
  const fastRate = likelyRate + (likelyRate - slowRate);
  const end = [p.dueDate, p.forecastDate, p.forecastP85].sort().pop()!;
  const rows: { date: string; done?: number; scope: number; ideal?: number; likely?: number; range?: [number, number] }[] = [];
  const duration = Math.max(1, daysBetween(m.startDate, m.dueDate));
  for (let d = m.startDate; d <= addDays(end, 7); d = addDays(d, 7)) {
    const row: (typeof rows)[number] = { date: d, scope: p.totalPoints };
    if (d <= p.dueDate) row.ideal = Math.round((p.totalPoints * Math.min(daysBetween(m.startDate, d), duration)) / duration);
    if (d <= company.today) row.done = items.filter((i) => i.resolvedAt && i.resolvedAt <= d).reduce((s, i) => s + i.points, 0);
    rows.push(row);
  }
  // Pin "today" and the due date exactly (the weekly grid would otherwise snap them), then project forward.
  const idealAt = (d: string) => (d <= p.dueDate ? Math.round((p.totalPoints * Math.min(daysBetween(m.startDate, d), duration)) / duration) : undefined);
  const todayRow = { date: company.today, scope: p.totalPoints, done: p.donePoints, ideal: idealAt(company.today), likely: p.donePoints, range: [p.donePoints, p.donePoints] as [number, number] };
  const pinned: (typeof rows)[number][] = [todayRow, ...(p.dueDate !== company.today ? [{ date: p.dueDate, scope: p.totalPoints, ideal: idealAt(p.dueDate) }] : [])];
  const merged = [...rows.filter((r) => !pinned.some((x) => x.date === r.date)), ...pinned].sort((x, y) => x.date.localeCompare(y.date));
  for (const r of merged) {
    if (r.date <= company.today) continue;
    const weeks = daysBetween(company.today, r.date) / 7;
    const cap = (x: number) => Math.min(p.totalPoints, Math.round(p.donePoints + x * weeks));
    r.likely = cap(likelyRate);
    r.range = [cap(slowRate), cap(fastRate)];
  }
  return { milestone: p, rows: merged, velocity: v };
}

/** Points completed per week over the last `weeks` weeks (oldest first). */
export function velocityHistory(projectId: string, weeks = 8) {
  return Array.from({ length: weeks }, (_, n) => {
    const to = dayOffset(-7 * (weeks - 1 - n));
    const from = addDays(to, -7);
    const pts = company.issues
      .filter((i) => i.projectId === projectId && i.resolvedAt && i.resolvedAt > from && i.resolvedAt <= to)
      .reduce((s, i) => s + i.points, 0);
    return { week: to, points: pts };
  });
}

/** Work in the active milestone by status (points). */
export function statusBreakdown(projectId: string) {
  const m = activeMilestone(projectId);
  const items = company.issues.filter((i) => i.milestoneId === m.id);
  const sum = (s: string) => items.filter((i) => i.status === s).reduce((a, i) => a + i.points, 0);
  return { done: sum("Done"), inProgress: sum("In Progress"), toDo: sum("To Do"), blocked: sum("Blocked") };
}

export interface Blocker {
  id: string;
  projectId: string;
  title: string;
  kind: "Overdue dependency" | "Critical bug" | "Waiting for review" | "Blocked";
  /** Days overdue or waiting; null when the source has no start date. */
  ageDays: number | null;
  ownerId: string;
  url?: string;
}

/** Everything that is stopping work, across the given projects. */
export function blockers(projectIds: string[]): Blocker[] {
  const out: Blocker[] = [];
  for (const i of company.issues.filter((x) => projectIds.includes(x.projectId) && x.status !== "Done")) {
    if (i.type === "Dependency" && i.dueDate && i.dueDate < company.today)
      out.push({ id: i.id, projectId: i.projectId, title: i.title, kind: "Overdue dependency", ageDays: daysBetween(i.dueDate, company.today), ownerId: i.assigneeId, url: i.jira?.url });
    else if (i.type === "Bug" && i.priority === "Critical")
      out.push({ id: i.id, projectId: i.projectId, title: i.title, kind: "Critical bug", ageDays: null, ownerId: i.assigneeId, url: i.jira?.url });
    else if (i.status === "Blocked")
      out.push({ id: i.id, projectId: i.projectId, title: i.title, kind: "Blocked", ageDays: null, ownerId: i.assigneeId, url: i.jira?.url });
  }
  for (const pr of company.pullRequests.filter((x) => projectIds.includes(x.projectId) && x.reviewWaitDays > 3))
    out.push({ id: pr.id, projectId: pr.projectId, title: pr.title, kind: "Waiting for review", ageDays: Math.round(pr.reviewWaitDays * 10) / 10, ownerId: pr.reviewerId, url: pr.github?.url });
  return out.sort((a, b) => (b.ageDays ?? -1) - (a.ageDays ?? -1));
}

/** People on the given projects with their allocation split by project (all their projects). */
export function teamLoad(projectIds: string[]) {
  const ids = [...new Set(company.allocations.filter((a) => projectIds.includes(a.projectId)).map((a) => a.personId))];
  return ids
    .map((id) => {
      const p = company.people.find((x) => x.id === id)!;
      const parts = company.allocations.filter((a) => a.personId === id).map((a) => ({ projectId: a.projectId, pct: a.pct }));
      return { id, name: p.name, role: p.role, level: p.level ?? 0, total: allocationPct(id), parts };
    })
    .filter((r) => r.role !== "PD")
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

/** People × skills (levels 1–5) for the given projects, with free capacity. */
export function skillsMatrix(projectIds: string[], maxSkills = 12) {
  const people = teamLoad(projectIds).map((t) => ({ ...t, person: company.people.find((p) => p.id === t.id)! }));
  const freq: Record<string, number> = {};
  for (const r of people) for (const s of Object.keys(r.person.skillLevels ?? {})) freq[s] = (freq[s] ?? 0) + 1;
  const skills = Object.entries(freq).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, maxSkills).map(([s]) => s);
  return {
    skills,
    rows: people.map((r) => ({
      id: r.id,
      name: r.name,
      role: r.role,
      level: r.level,
      freePct: Math.max(0, 100 - r.total),
      total: r.total,
      levels: Object.fromEntries(skills.map((s) => [s, r.person.skillLevels?.[s] ?? 0])),
    })),
  };
}

/** Points completed per week across projects, one key per project (for a stacked area chart). */
export function portfolioVelocity(projectIds: string[], weeks = 8) {
  const per = Object.fromEntries(projectIds.map((id) => [id, velocityHistory(id, weeks)]));
  return Array.from({ length: weeks }, (_, n) => {
    const row: Record<string, number | string> = { week: per[projectIds[0]][n].week };
    let total = 0;
    for (const id of projectIds) {
      row[id] = per[id][n].points;
      total += per[id][n].points;
    }
    row.total = total;
    return row;
  });
}

/** Story points by status across the active milestones of the given projects. */
export function statusMix(projectIds: string[]) {
  const sum = { done: 0, inProgress: 0, toDo: 0, blocked: 0 };
  for (const id of projectIds) {
    const s = statusBreakdown(id);
    sum.done += s.done;
    sum.inProgress += s.inProgress;
    sum.toDo += s.toDo;
    sum.blocked += s.blocked;
  }
  return sum;
}

/** Completed points so far in the active milestone, for a small sparkline on project cards. */
export function burnupSpark(projectId: string) {
  return burnup(projectId)
    .rows.filter((r) => r.done !== undefined)
    .map((r) => r.done as number);
}
