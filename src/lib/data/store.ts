// MongoDB Atlas is the system of record for the demo company. Every request calls ensureCompany(),
// which refreshes the in-memory `company` (at most once a minute per server instance). Metrics,
// tools and agents stay synchronous and read that object. If MongoDB is not configured or not
// reachable, the app keeps working on the built-in seed and says so in the UI.
import { MongoClient, type Db } from "mongodb";
import type { Company } from "../types";
import { baseCompany, builtInCompany } from "./seed";

type ListKey = Exclude<keyof Company, "name" | "today" | "conversations">;
export const COLLECTIONS: ListKey[] = [
  "people", "allocations", "projects", "milestones", "issues", "pullRequests",
  "workflowRuns", "meetingNotes", "clientEmails", "statusReports", "leave", "timesheets",
];

export type DataSource = { source: "mongodb" | "built-in"; loadedAt: string; note?: string };

// Cached on globalThis so dev hot-reload and warm serverless invocations reuse one client.
const g = globalThis as typeof globalThis & {
  __podpilotMongo?: Promise<MongoClient>;
  __podpilotData?: { at: number; state: DataSource; pending?: Promise<DataSource> };
};

export const mongoConfigured = () => Boolean(process.env.MONGODB_URI);

export async function getDb(): Promise<Db> {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not set");
  g.__podpilotMongo ??= new MongoClient(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 6_000,
    maxPoolSize: 5,
    appName: "podpilot",
  }).connect();
  try {
    return (await g.__podpilotMongo).db(process.env.MONGODB_DB || "podpilot");
  } catch (e) {
    g.__podpilotMongo = undefined; // let the next request retry
    throw e;
  }
}

/** Close the shared client (scripts only; the web server keeps it open). */
export async function closeDb() {
  const c = await g.__podpilotMongo?.catch(() => undefined);
  g.__podpilotMongo = undefined;
  await c?.close();
}

/** Allocations have no natural id; every other record carries its own `id`. */
const docId = (key: ListKey, r: Record<string, unknown>) =>
  key === "allocations" ? `${r.personId}:${r.projectId}` : String(r.id);

/** Replace the stored company with `c` (used by the seed script). */
export async function writeCompany(c: Company) {
  const db = await getDb();
  for (const key of COLLECTIONS) {
    const rows = (c[key] ?? []) as unknown as Record<string, unknown>[];
    const col = db.collection(key);
    await col.deleteMany({});
    if (rows.length) await col.insertMany(rows.map((r) => ({ _id: docId(key, r), ...r }) as never));
  }
  await db.collection("meta").updateOne(
    { _id: "company" as never },
    { $set: { name: c.name, today: c.today, seededAt: new Date().toISOString(), counts: Object.fromEntries(COLLECTIONS.map((k) => [k, (c[k] ?? []).length])) } },
    { upsert: true },
  );
  await db.collection("issues").createIndex({ projectId: 1, milestoneId: 1 });
  await db.collection("allocations").createIndex({ personId: 1 });
  await db.collection("pullRequests").createIndex({ projectId: 1 });
}

export async function readCompany(): Promise<Company | null> {
  const db = await getDb();
  const meta = await db.collection("meta").findOne({ _id: "company" as never });
  if (!meta) return null;
  const out = { name: meta.name as string, today: meta.today as string } as Company;
  await Promise.all(
    COLLECTIONS.map(async (key) => {
      const rows = await db.collection(key).find({}, { projection: { _id: 0 } }).toArray();
      (out as unknown as Record<string, unknown>)[key] = rows;
    }),
  );
  return out;
}

const APPLIED = Symbol.for("podpilot.applied");
const gl = globalThis as typeof globalThis & { __podpilotLoaded?: Company };

function apply(c: Company) {
  // Load into the shared base object (never into a run's working copy). The loaded data is kept
  // on globalThis too, so a fresh base object (dev hot reload) can be refilled without a query.
  Object.assign(baseCompany, c);
  (baseCompany as unknown as Record<symbol, boolean>)[APPLIED] = true;
  gl.__podpilotLoaded = c;
}

const TTL_MS = 60_000;

/** Make sure `company` reflects MongoDB (refreshed at most once per TTL). Never throws. */
export async function ensureCompany(): Promise<DataSource> {
  const now = Date.now();
  const cur = g.__podpilotData;
  // A re-created base object (module reloaded) must be refilled even while the cache is fresh.
  if (!(baseCompany as unknown as Record<symbol, boolean>)[APPLIED] && gl.__podpilotLoaded) apply(gl.__podpilotLoaded);
  if (cur && now - cur.at < TTL_MS && (baseCompany as unknown as Record<symbol, boolean>)[APPLIED]) return cur.state;
  if (cur?.pending) return cur.pending;

  const pending = (async (): Promise<DataSource> => {
    if (!mongoConfigured()) return { source: "built-in", loadedAt: new Date().toISOString(), note: "MONGODB_URI not set" };
    try {
      const c = await readCompany();
      if (!c || !c.people.length) {
        apply(builtInCompany());
        return { source: "built-in", loadedAt: new Date().toISOString(), note: "database is empty; run npm run seed:mongo" };
      }
      apply(c);
      return { source: "mongodb", loadedAt: new Date().toISOString() };
    } catch (e) {
      apply(builtInCompany());
      return { source: "built-in", loadedAt: new Date().toISOString(), note: `MongoDB unreachable: ${(e as Error).message.slice(0, 120)}` };
    }
  })();
  g.__podpilotData = { at: cur?.at ?? 0, state: cur?.state ?? { source: "built-in", loadedAt: "" }, pending };
  const state = await pending;
  g.__podpilotData = { at: Date.now(), state };
  return state;
}

// ---------- Agent run history ----------

export type RunTrigger = "scheduled" | "on-demand";
export interface StoredRun {
  scopeKey: string; // e.g. "PD:pd-daniel"
  /** Set for on-demand runs (they include that session's approvals); scheduled runs are shared. */
  sessionId?: string;
  trigger: RunTrigger;
  at: string; // ISO time the run finished
  mode: string;
  brief: string[];
  stats: { durationMs: number; toolCalls: number; agents: number };
  findings: number;
  rejected: number;
  risks: number;
  actions: number;
  /** Full result + events, so the War Room can replay a scheduled run. */
  result: unknown;
  events: unknown[];
}

/** Save a finished agent run (best effort: a database problem never breaks the run itself). */
export async function saveRun(run: StoredRun): Promise<boolean> {
  if (!mongoConfigured()) return false;
  try {
    const db = await getDb();
    await db.collection("agentRuns").insertOne({ ...run, savedAt: new Date() });
    await db.collection("agentRuns").createIndex({ scopeKey: 1, at: -1 });
    // Keep 30 days of run history.
    await db.collection("agentRuns").createIndex({ savedAt: 1 }, { expireAfterSeconds: 30 * 86_400 });
    return true;
  } catch {
    return false;
  }
}

/** Remove one visitor's on-demand runs (the shared 08:00 runs have no sessionId and stay). */
export async function deleteSessionRuns(sessionId: string): Promise<void> {
  if (!mongoConfigured() || !sessionId) return;
  await (await getDb()).collection("agentRuns").deleteMany({ sessionId });
}

/** The latest saved run for a scope (result included; the event list only when asked). */
export async function latestRun(scopeKey: string, withEvents = false, sid?: string): Promise<StoredRun | null> {
  if (!mongoConfigured()) return null;
  try {
    const db = await getDb();
    return await db
      .collection<StoredRun>("agentRuns")
      .findOne({ scopeKey, $or: [{ sessionId: { $exists: false } }, ...(sid ? [{ sessionId: sid }] : [])] }, { sort: { at: -1 }, projection: withEvents ? { _id: 0 } : { _id: 0, events: 0 } });
  } catch {
    return null;
  }
}

/** Recent saved runs (shared and this session's), newest first, without heavy fields. */
export async function recentRuns(limit = 10, sid?: string) {
  if (!mongoConfigured()) return [];
  try {
    return await (await getDb())
      .collection<StoredRun>("agentRuns")
      .find({ $or: [{ sessionId: { $exists: false } }, ...(sid ? [{ sessionId: sid }] : [])] }, { projection: { _id: 0, events: 0, result: 0, brief: 0 } })
      .sort({ at: -1 })
      .limit(limit)
      .toArray();
  } catch {
    return [];
  }
}

/** Latest accuracy-harness result (null when none stored). */
export async function latestEval(): Promise<Record<string, unknown> | null> {
  if (!mongoConfigured()) return null;
  try {
    return await (await getDb()).collection("evalResults").findOne({ mode: "simulated" }, { sort: { ranAt: -1 }, projection: { _id: 0 } });
  } catch {
    return null;
  }
}

/** Force the next ensureCompany() to reload from MongoDB (after a sync). */
export function invalidateCompany() {
  if (g.__podpilotData) g.__podpilotData = { ...g.__podpilotData, at: 0, pending: undefined };
}
