// Human decisions, stored per demo session in MongoDB: lending requests between PDs and decisions on
// issues (approve / edit / dismiss). The seed data is never changed by them.
import { getDb, mongoConfigured } from "./data/store";
import type { LendRequest } from "./escalation";

export interface StoredLendRequest extends LendRequest {
  sessionId: string;
  updatedAt: string;
}

export interface Decision {
  sessionId: string;
  /** Stable key of the thing decided on, e.g. "issue:atlas:slip" or "risk:risk-atlas". */
  key: string;
  projectId: string;
  status: "approved" | "dismissed";
  title: string;
  text: string;
  reason?: string;
  ticket?: { key: string; url: string; real: boolean };
  at: string;
}

const memory = { escalations: [] as StoredLendRequest[], decisions: [] as Decision[] };

export async function listLendRequests(sessionId: string): Promise<StoredLendRequest[]> {
  if (!mongoConfigured()) return memory.escalations.filter((e) => e.sessionId === sessionId);
  const db = await getDb();
  return db.collection<StoredLendRequest>("escalations").find({ sessionId }, { projection: { _id: 0 } }).sort({ updatedAt: -1 }).toArray();
}

export async function saveLendRequest(e: StoredLendRequest) {
  if (!mongoConfigured()) {
    memory.escalations = [...memory.escalations.filter((x) => !(x.sessionId === e.sessionId && x.id === e.id)), e];
    return;
  }
  const db = await getDb();
  await db.collection<StoredLendRequest>("escalations").updateOne({ sessionId: e.sessionId, id: e.id }, { $set: e }, { upsert: true });
}

export async function clearSession(sessionId: string) {
  memory.escalations = memory.escalations.filter((e) => e.sessionId !== sessionId);
  memory.decisions = memory.decisions.filter((d) => d.sessionId !== sessionId);
  if (!mongoConfigured()) return;
  const db = await getDb();
  await db.collection("escalations").deleteMany({ sessionId });
  await db.collection("decisions").deleteMany({ sessionId });
}

export async function listDecisions(sessionId: string): Promise<Decision[]> {
  if (!mongoConfigured()) return memory.decisions.filter((d) => d.sessionId === sessionId);
  const db = await getDb();
  return db.collection<Decision>("decisions").find({ sessionId }, { projection: { _id: 0 } }).toArray();
}

export async function saveDecision(d: Decision) {
  if (!mongoConfigured()) {
    memory.decisions = [...memory.decisions.filter((x) => !(x.sessionId === d.sessionId && x.key === d.key)), d];
    return;
  }
  const db = await getDb();
  await db.collection<Decision>("decisions").updateOne({ sessionId: d.sessionId, key: d.key }, { $set: d }, { upsert: true });
}
