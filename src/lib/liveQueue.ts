// Live-run queue: at most LIVE_RUN_CONCURRENCY (default 2) model-backed agent runs at once, across
// every visitor and server instance (MongoDB when configured, memory otherwise). One live run makes
// 20-40 model calls, so a few judges pressing Run together would otherwise exceed the gateway's
// rate limit and fail. Waiting runs see their place in line; entries that stop sending heartbeats
// (closed tab, dropped stream) expire, so the line never jams.
import { getDb, mongoConfigured } from "./data/store";

export const MAX_LIVE_RUNS = Math.max(1, Number(process.env.LIVE_RUN_CONCURRENCY ?? 2));
/** Typical length of one live run, used for the "about N s" estimate. */
export const TYPICAL_RUN_S = 45;
const STALE_MS = 20_000;

interface Entry {
  id: string;
  sessionId: string;
  status: "waiting" | "running";
  createdAt: number;
  /** Join order within the same millisecond (createdAt alone ties when visitors click together). */
  seq: number;
  heartbeat: number;
}

let counter = 0;

const memory: Entry[] = [];
const col = async () => (await getDb()).collection<Entry>("liveQueue");

async function prune(now = Date.now()) {
  const cutoff = now - STALE_MS;
  if (!mongoConfigured()) {
    for (let i = memory.length - 1; i >= 0; i--) if (memory[i].heartbeat < cutoff) memory.splice(i, 1);
    return;
  }
  await (await col()).deleteMany({ heartbeat: { $lt: cutoff } });
}

export async function joinQueue(sessionId: string): Promise<string> {
  const now = Date.now();
  const e: Entry = { id: `lq-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`, sessionId, status: "waiting", createdAt: now, seq: ++counter, heartbeat: now };
  if (!mongoConfigured()) memory.push(e);
  else await (await col()).insertOne({ ...e });
  return e.id;
}

export async function heartbeat(id: string) {
  const now = Date.now();
  if (!mongoConfigured()) {
    const e = memory.find((x) => x.id === id);
    if (e) e.heartbeat = now;
    return;
  }
  await (await col()).updateOne({ id }, { $set: { heartbeat: now } });
}

export async function leaveQueue(id: string) {
  if (!mongoConfigured()) {
    const i = memory.findIndex((x) => x.id === id);
    if (i >= 0) memory.splice(i, 1);
    return;
  }
  await (await col()).deleteOne({ id });
}

/** Start this run if a slot is free and it is first in line; otherwise report its place. */
export async function tryStart(id: string): Promise<{ started: true } | { started: false; position: number; etaSec: number }> {
  await prune();
  const all = !mongoConfigured() ? [...memory] : await (await col()).find({}, { projection: { _id: 0 } }).toArray();
  const running = all.filter((e) => e.status === "running").length;
  const waiting = all.filter((e) => e.status === "waiting").sort((a, b) => a.createdAt - b.createdAt || a.seq - b.seq || a.id.localeCompare(b.id));
  const index = waiting.findIndex((e) => e.id === id);
  if (index < 0) {
    // Pruned (missed heartbeats, e.g. a paused server): rejoin at the back rather than spin until the deadline.
    const now = Date.now();
    const e: Entry = { id, sessionId: "rejoined", status: "waiting", createdAt: now, seq: ++counter, heartbeat: now };
    if (!mongoConfigured()) memory.push(e);
    else await (await col()).insertOne({ ...e });
    return { started: false, position: waiting.length + 1, etaSec: Math.ceil((waiting.length + 1) / MAX_LIVE_RUNS) * TYPICAL_RUN_S };
  }
  if (running < MAX_LIVE_RUNS && index === 0) {
    if (!mongoConfigured()) {
      const e = memory.find((x) => x.id === id);
      if (e) e.status = "running";
    } else {
      // Conditional update: two instances racing for the last slot cannot both claim the same entry.
      const r = await (await col()).updateOne({ id, status: "waiting" }, { $set: { status: "running", heartbeat: Date.now() } });
      if (!r.modifiedCount) return { started: false, position: 1, etaSec: TYPICAL_RUN_S };
    }
    return { started: true };
  }
  // Every MAX_LIVE_RUNS runs ahead of me take about one typical run to clear.
  const position = index + 1;
  return { started: false, position, etaSec: Math.ceil(position / MAX_LIVE_RUNS) * TYPICAL_RUN_S };
}
