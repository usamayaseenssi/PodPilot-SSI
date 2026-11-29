// Workflow 2: a PD's client meeting notes become change cards in the right team lead's inbox, with
// the impact computed before anything is sent. Storage mirrors workflow.ts (per-session, MongoDB
// with an in-memory fallback); the domain helpers here are pure functions over the records, same
// rule as metrics.ts, so the agents and the UI always agree.
import { getDb, mongoConfigured } from "./data/store";
import { company } from "./data/seed";
import { activeMilestone } from "./math/milestone";
import { monteCarlo } from "./math/forecast";
import type { ChangeCard, ChangeImpact } from "./types";

const memory: ChangeCard[] = [];

export async function listChangeCards(sessionId: string): Promise<ChangeCard[]> {
  if (!mongoConfigured()) return memory.filter((c) => c.sessionId === sessionId);
  const db = await getDb();
  return db.collection<ChangeCard>("changeCards").find({ sessionId }, { projection: { _id: 0 } }).sort({ createdAt: 1 }).toArray();
}

export async function getChangeCard(sessionId: string, id: string): Promise<ChangeCard | null> {
  return (await listChangeCards(sessionId)).find((c) => c.id === id) ?? null;
}

export async function saveChangeCard(c: ChangeCard): Promise<void> {
  if (!mongoConfigured()) {
    const i = memory.findIndex((x) => x.sessionId === c.sessionId && x.id === c.id);
    if (i >= 0) memory[i] = c;
    else memory.push(c);
    return;
  }
  const db = await getDb();
  await db.collection<ChangeCard>("changeCards").updateOne({ sessionId: c.sessionId, id: c.id }, { $set: c }, { upsert: true });
}

export async function clearMeetings(sessionId: string): Promise<void> {
  for (let i = memory.length - 1; i >= 0; i--) if (memory[i].sessionId === sessionId) memory.splice(i, 1);
  if (!mongoConfigured()) return;
  await (await getDb()).collection("changeCards").deleteMany({ sessionId });
}

/** The tech lead who owns a project (falls back to the PM if a project somehow has no lead). */
export function leadOf(projectId: string): string {
  const leadRole = company.people.find((p) => p.role === "Tech Lead" && company.allocations.some((a) => a.personId === p.id && a.projectId === projectId));
  if (leadRole) return leadRole.id;
  return company.projects.find((p) => p.id === projectId)!.pmId;
}

/** Hours-per-point for a project, from its own finished work (so the estimate reflects this team). */
export function hoursPerPoint(projectId: string): number {
  const done = company.issues.filter((i) => i.projectId === projectId && i.actualHours && i.points);
  if (done.length < 5) return 6; // a reasonable default until the project has history
  return Math.round((done.reduce((s, i) => s + i.actualHours! / i.points, 0) / done.length) * 10) / 10;
}

/** Points worth of work for a given number of hours, rounded to how points are actually sized (whole, min 1). */
export function hoursToPoints(hours: number, projectId: string): number {
  return Math.max(1, Math.round(hours / hoursPerPoint(projectId)));
}

/** Impact Analyst: scope and landing impact of adding `points` of new work to a project's active milestone. */
export function impactOf(projectId: string, points: number): ChangeImpact {
  const before = monteCarlo(projectId);
  const after = points > 0 ? monteCarlo(projectId, { extraPoints: points }) : before;
  const peopleAffected = [...new Set(company.allocations.filter((a) => a.projectId === projectId).map((a) => a.personId))]
    .map((id) => company.people.find((p) => p.id === id)?.name)
    .filter((x): x is string => !!x);
  return {
    pointsAdded: points,
    before: { p50: before.p50Date, p85: before.p85Date },
    after: { p50: after.p50Date, p85: after.p85Date },
    peopleAffected,
  };
}

/** The milestone a "date" item refers to: whatever the project is working towards right now. */
export function guessMilestone(projectId: string) {
  return activeMilestone(projectId);
}

/** A new agreed date, checked against the forecast: at or after P85 fits, between P50 and P85 is
 * tight (about a coin flip to 85% likely), before P50 is at risk (less likely than not). */
export function checkNewDate(projectId: string, newDate: string): NonNullable<ChangeCard["dateCheck"]> | undefined {
  const m = activeMilestone(projectId);
  if (!m) return undefined;
  const f = monteCarlo(projectId);
  const verdict = newDate >= f.p85Date ? "fits" : newDate >= f.p50Date ? "tight" : "at_risk";
  return { milestoneName: m.name, currentDue: m.dueDate, p50: f.p50Date, p85: f.p85Date, verdict };
}
