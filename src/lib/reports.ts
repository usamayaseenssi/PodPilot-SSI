// Weekly client status report: drafted from the data (every line traceable), edited and approved by
// the PD. Approved reports are stored per demo session.
import { company } from "./data/seed";
import { getDb, mongoConfigured } from "./data/store";
import { delayAnalysis } from "./delay";
import { projectIssues } from "./issues";
import { projectHealth } from "./metrics";
import { nDays } from "./dates";

const fmt = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function draftReport(projectId: string): { status: "Green" | "Amber" | "Red"; text: string } {
  const h = projectHealth(projectId);
  const p = h.project;
  const pd = company.people.find((x) => x.id === p.pdId)!;
  const issues = projectIssues(projectId).filter((i) => i.severity === "high" || i.severity === "medium").filter((i) => ["slip", "commitment", "effort", "quality", "review"].includes(i.kind));
  const d = h.active.slipDays > 0 ? delayAnalysis(projectId) : null;
  const best = d?.options.find((o) => o.daysSaved);
  const deps = company.issues.filter((i) => i.projectId === projectId && i.type === "Dependency" && i.status !== "Done");
  // Client language: no internal ids, names of people being moved, or velocity jargon.
  const clientRisks: string[] = [];
  const nextSteps: string[] = [];
  for (const i of issues) {
    if (i.kind === "slip") clientRisks.push(`${h.active.name} is forecast ${h.active.slipDays} days after the agreed date.`);
    if (i.kind === "commitment" && i.title.startsWith("Client expects")) clientRisks.push(`The date we discussed (${i.title.replace(/^Client expects ([^,]+),.*/, "$1")}) is at risk.`);
    if (i.kind === "commitment" && i.title.includes("no Jira")) nextSteps.push("We are adding the scope you requested in our last call to the plan and will confirm its date.");
    if (i.kind === "effort") clientRisks.push("Effort is running ahead of plan; we are re-forecasting and will share options if scope has grown.");
    if (i.kind === "quality") clientRisks.push(`${h.criticalBugIds.length} critical defects are being fixed before release.`);
  }
  if (h.criticalBugIds.length && !issues.some((i) => i.kind === "quality")) clientRisks.push(`${h.criticalBugIds.length} critical defects are being fixed before release.`);
  if (deps.some((x) => x.dueDate && x.dueDate < company.today)) clientRisks.push(`${deps.filter((x) => x.dueDate && x.dueDate < company.today).length} items we depend on are overdue (listed below).`);
  if (best?.key === "borrow") nextSteps.unshift(`We are adding capacity to the team to recover the schedule (forecast: ${best.newSlipDays! <= 0 ? "back to the agreed date" : `${nDays(best.newSlipDays!)} late instead of ${h.active.slipDays}`}).`);
  if (best?.key === "scope") nextSteps.unshift(`We propose moving lower-priority items to the next milestone so ${h.active.name} lands on the agreed date.`);
  if (best?.key === "rebalance") nextSteps.unshift("We are rebalancing the team so key people focus on this release.");
  if (h.active.slipDays > 0 && !best) nextSteps.push("We will propose a revised plan and date in our next call.");
  const lines = [
    `${p.name}: weekly status report for ${p.client}`,
    `Week ending ${fmt(company.today)} · prepared by ${pd.name}`,
    ``,
    `Overall status: ${h.computedStatus}`,
    ``,
    `Summary`,
    h.active.slipDays > 0
      ? `${h.active.name} is ${h.active.pctDone}% complete against ${h.active.pctExpected}% planned. At the current pace it will be delivered on ${fmt(h.active.forecastDate)}, ${h.active.slipDays} days after the agreed ${fmt(h.active.dueDate)}.`
      : `${h.active.name} is ${h.active.pctDone}% complete against ${h.active.pctExpected}% planned and on track for ${fmt(h.active.dueDate)}.`,
    ``,
    `Progress this week`,
    `- Team delivered ${h.active.velocity} story points per week over the last two weeks.`,
    `- ${h.active.totalPoints - h.active.donePoints} story points remain in ${h.active.name}.`,
    ``,
    `Risks and issues`,
    ...(clientRisks.length ? clientRisks.map((r) => `- ${r}`) : ["- No material risks this week."]),
    ``,
    `Next steps`,
    ...(nextSteps.length ? nextSteps.map((r) => `- ${r}`) : ["- Continue as planned."]),
    ``,
    `What we need from ${p.client}`,
    ...(deps.length ? deps.map((i) => `- ${i.title.replace(/^[^:]+:\s*/, "")} (was due ${i.dueDate ? fmt(i.dueDate) : "soon"}).`) : ["- Nothing outstanding this week."]),
    ...(h.active.slipDays > 0 ? [`- Confirm whether the revised date or a reduced scope for ${h.active.name} works for you.`] : []),
  ];
  return { status: h.computedStatus, text: lines.join("\n") };
}

export interface SavedReport {
  sessionId: string;
  projectId: string;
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
