// Client status reports: drafted from the data (every line traceable), edited and approved by the PD.
// One function gathers the facts for a period; the visual report and the editable text both use it,
// so they can never disagree. Approved reports are stored per demo session.
import { company } from "./data/seed";
import { getDb, mongoConfigured } from "./data/store";
import { addDays, nDays } from "./dates";
import { delayAnalysis } from "./delay";
import { projectIssues } from "./issues";
import { monteCarlo } from "./math/forecast";
import { projectHealth } from "./metrics";
import type { Issue } from "./types";

export type ReportPeriod = "week" | "last-week" | "month";
export const PERIODS: { id: ReportPeriod; label: string }[] = [
  { id: "week", label: "This week" },
  { id: "last-week", label: "Last week" },
  { id: "month", label: "This month" },
];
export const parsePeriod = (v: unknown): ReportPeriod => (v === "last-week" || v === "month" ? v : "week");

const fmt = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Inclusive date range for a period, ending on the demo's today. */
export function periodRange(period: ReportPeriod, today = company.today): { from: string; to: string; label: string } {
  if (period === "last-week") {
    const to = addDays(today, -7);
    return { from: addDays(to, -6), to, label: `Week ending ${fmt(to)}` };
  }
  if (period === "month") {
    const from = `${today.slice(0, 8)}01`;
    return { from, to: today, label: `${new Date(`${from}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })} to date` };
  }
  return { from: addDays(today, -6), to: today, label: `Week ending ${fmt(today)}` };
}

/** Saved reports are keyed by period: the plain date for "this week" (the original key), else date:period. */
export const reportKey = (period: ReportPeriod, today = company.today) => (period === "week" ? today : `${today}:${period}`);

export interface MilestoneLine {
  name: string;
  due: string;
  state: "delivered" | "active" | "upcoming";
  /** Delivered: when it finished. Active: likely and worst-case landing. */
  delivered?: string;
  likely?: string;
  worst?: string;
  daysLate?: number;
}

/** Client language: no internal ids, names of people being moved, or velocity jargon. */
function narrative(projectId: string) {
  const h = projectHealth(projectId);
  const p = h.project;
  const issues = projectIssues(projectId).filter((i) => i.severity === "high" || i.severity === "medium").filter((i) => ["slip", "commitment", "effort", "quality", "review"].includes(i.kind));
  const d = h.active.slipDays > 0 ? delayAnalysis(projectId) : null;
  const best = d?.options.find((o) => o.daysSaved);
  const deps = company.issues.filter((i) => i.projectId === projectId && i.type === "Dependency" && i.status !== "Done");
  const risks: string[] = [];
  const nextSteps: string[] = [];
  for (const i of issues) {
    if (i.kind === "slip") risks.push(`${h.active.name} is forecast ${nDays(h.active.slipDays)} after the agreed date.`);
    if (i.kind === "commitment" && i.title.startsWith("Client expects")) risks.push(`The date we discussed (${i.title.replace(/^Client expects ([^,]+),.*/, "$1")}) is at risk.`);
    if (i.kind === "commitment" && i.title.includes("no Jira")) nextSteps.push("We are adding the scope you requested in our last call to the plan and will confirm its date.");
    if (i.kind === "effort") risks.push("Effort is running ahead of plan; we are re-forecasting and will share options if scope has grown.");
    if (i.kind === "quality") risks.push(`${h.criticalBugIds.length} critical defects are being fixed before release.`);
  }
  if (h.criticalBugIds.length && !issues.some((i) => i.kind === "quality")) risks.push(`${h.criticalBugIds.length} critical defects are being fixed before release.`);
  const overdue = deps.filter((x) => x.dueDate && x.dueDate < company.today);
  if (overdue.length) risks.push(`${overdue.length} items we depend on are overdue (listed below).`);
  if (best?.key === "borrow") nextSteps.unshift(`We are adding capacity to the team to recover the schedule (forecast: ${best.newSlipDays! <= 0 ? "back to the agreed date" : `${nDays(best.newSlipDays!)} late instead of ${h.active.slipDays}`}).`);
  if (best?.key === "scope") nextSteps.unshift(`We propose moving lower-priority items to the next milestone so ${h.active.name} lands on the agreed date.`);
  if (best?.key === "rebalance") nextSteps.unshift("We are rebalancing the team so key people focus on this release.");
  if (h.active.slipDays > 0 && !best) nextSteps.push("We will propose a revised plan and date in our next call.");
  const asks = deps.map((i) => ({ text: i.title.replace(/^[^:]+:\s*/, ""), due: i.dueDate, overdue: !!i.dueDate && i.dueDate < company.today }));
  if (h.active.slipDays > 0) asks.push({ text: `Confirm whether the revised date or a reduced scope for ${h.active.name} works for you`, due: undefined, overdue: false });
  return { client: p.client, risks, nextSteps, asks };
}

/** Everything a client report for one period says, as data. */
export function reportData(projectId: string, period: ReportPeriod = "week") {
  const h = projectHealth(projectId);
  const range = periodRange(period);
  const inRange = (d?: string) => !!d && d >= range.from && d <= range.to;
  const mine = company.issues.filter((i) => i.projectId === projectId);
  const byPoints = (a: Issue, b: Issue) => b.points - a.points;
  const delivered = mine.filter((i) => i.type !== "Dependency" && inRange(i.resolvedAt)).sort(byPoints);
  const inProgress = mine.filter((i) => i.type !== "Dependency" && (i.status === "In Progress" || i.status === "Blocked")).sort(byPoints);
  const prio = { Critical: 0, High: 1, Medium: 2, Low: 3 } as const;
  const next = mine
    .filter((i) => i.type !== "Dependency" && i.status === "To Do" && i.milestoneId === h.active.milestoneId)
    .sort((a, b) => prio[a.priority] - prio[b.priority] || b.points - a.points)
    .slice(0, 5);
  const added = mine.filter((i) => i.addedAfterBaseline && inRange(i.createdAt));

  const f = monteCarlo(projectId);
  const milestones: MilestoneLine[] = company.milestones
    .filter((m) => m.projectId === projectId)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .map((m) => {
      const items = mine.filter((i) => i.milestoneId === m.id);
      if (m.id === h.active.milestoneId) return { name: m.name, due: m.dueDate, state: "active", likely: f.p50Date, worst: f.p85Date, daysLate: h.active.slipDays };
      const done = items.length > 0 && items.every((i) => i.status === "Done");
      if (done) return { name: m.name, due: m.dueDate, state: "delivered", delivered: items.map((i) => i.resolvedAt ?? m.dueDate).sort().pop() };
      return { name: m.name, due: m.dueDate, state: "upcoming" };
    });

  // Points finished per week for the last 8 weeks, marking which weeks fall in the period.
  const weeks = Array.from({ length: 8 }, (_, k) => {
    const to = addDays(company.today, -7 * (7 - k));
    const from = addDays(to, -6);
    const pts = mine.filter((i) => i.resolvedAt && i.resolvedAt >= from && i.resolvedAt <= to).reduce((s, i) => s + i.points, 0);
    return { week: short(to), points: pts, inPeriod: to >= range.from && from <= range.to };
  });

  return {
    period,
    range,
    asOf: company.today,
    status: h.computedStatus,
    milestone: { name: h.active.name, pctDone: h.active.pctDone, pctPlanned: h.active.pctExpected, due: h.active.dueDate, remaining: h.active.totalPoints - h.active.donePoints },
    delivered: delivered.map((i) => ({ title: i.title, points: i.points, bug: i.type === "Bug" })),
    deliveredPoints: delivered.reduce((s, i) => s + i.points, 0),
    inProgress: inProgress.map((i) => ({ title: i.title, blocked: i.status === "Blocked" })),
    next: next.map((i) => ({ title: i.title })),
    addedPoints: added.reduce((s, i) => s + i.points, 0),
    milestones,
    weeks,
    ...narrative(projectId),
  };
}

export type ReportData = ReturnType<typeof reportData>;

/** The editable text the PD approves: the same facts as the visual report, in plain words. */
export function draftReport(projectId: string, period: ReportPeriod = "week"): { status: "Green" | "Amber" | "Red"; text: string } {
  const r = reportData(projectId, period);
  const h = projectHealth(projectId);
  const p = h.project;
  const pd = company.people.find((x) => x.id === p.pdId)!;
  const periodWord = period === "month" ? "this month" : period === "last-week" ? "that week" : "this week";
  const lines = [
    `${p.name}: status report for ${p.client}`,
    `${r.range.label} · prepared by ${pd.name}`,
    ``,
    `Overall status: ${r.status}`,
    ``,
    `Summary`,
    h.active.slipDays > 0
      ? `${h.active.name} is ${h.active.pctDone}% complete against ${h.active.pctExpected}% planned. At the current pace it will be delivered on ${fmt(h.active.forecastDate)}, ${nDays(h.active.slipDays)} after the agreed ${fmt(h.active.dueDate)}.`
      : `${h.active.name} is ${h.active.pctDone}% complete against ${h.active.pctExpected}% planned and on track for ${fmt(h.active.dueDate)}.`,
    ``,
    `Delivered ${periodWord}`,
    ...(r.delivered.length ? r.delivered.slice(0, 8).map((d) => `- ${d.title}${d.bug ? " (fix)" : ""}`) : ["- No items were completed in this period."]),
    ...(r.delivered.length > 8 ? [`- and ${r.delivered.length - 8} more`] : []),
    ``,
    `In progress and next`,
    ...r.inProgress.slice(0, 5).map((i) => `- ${i.title}${i.blocked ? " (waiting on a dependency)" : ""}`),
    ...r.next.slice(0, 3).map((i) => `- Next: ${i.title}`),
    ...(r.inProgress.length || r.next.length ? [] : ["- Nothing open in this milestone."]),
    ``,
    `Dates`,
    ...r.milestones.map((m) =>
      m.state === "delivered"
        ? `- ${m.name}: delivered ${fmt(m.delivered!)}`
        : m.state === "active"
          ? `- ${m.name}: agreed ${fmt(m.due)}; forecast ${fmt(m.likely!)} (by ${fmt(m.worst!)} at the latest)${m.daysLate && m.daysLate > 0 ? `, ${nDays(m.daysLate)} late` : ""}`
          : `- ${m.name}: planned for ${fmt(m.due)}`,
    ),
    ``,
    `Risks and issues`,
    ...(r.risks.length ? r.risks.map((x) => `- ${x}`) : ["- No material risks this period."]),
    ``,
    `Next steps`,
    ...(r.nextSteps.length ? r.nextSteps.map((x) => `- ${x}`) : ["- Continue as planned."]),
    ``,
    `What we need from ${p.client}`,
    ...(r.asks.length ? r.asks.map((a) => `- ${a.text}${a.due ? ` (was due ${fmt(a.due)})` : ""}.`) : ["- Nothing outstanding."]),
  ];
  return { status: r.status, text: lines.join("\n") };
}

export interface SavedReport {
  sessionId: string;
  projectId: string;
  /** Period key: the report date for "this week", or date:period for the others. */
  weekOf: string;
  status: string;
  text: string;
  at: string;
}

const memory: SavedReport[] = [];

export async function listReports(sessionId: string): Promise<SavedReport[]> {
  if (!mongoConfigured()) return memory.filter((r) => r.sessionId === sessionId);
  return (await getDb()).collection<SavedReport>("reports").find({ sessionId }, { projection: { _id: 0 } }).toArray();
}

export async function saveReport(r: SavedReport) {
  if (!mongoConfigured()) {
    const i = memory.findIndex((x) => x.sessionId === r.sessionId && x.projectId === r.projectId && x.weekOf === r.weekOf);
    if (i >= 0) memory[i] = r;
    else memory.push(r);
    return;
  }
  await (await getDb()).collection<SavedReport>("reports").updateOne({ sessionId: r.sessionId, projectId: r.projectId, weekOf: r.weekOf }, { $set: r }, { upsert: true });
}

export async function clearReports(sessionId: string): Promise<void> {
  for (let i = memory.length - 1; i >= 0; i--) if (memory[i].sessionId === sessionId) memory.splice(i, 1);
  if (!mongoConfigured()) return;
  await (await getDb()).collection("reports").deleteMany({ sessionId });
}
