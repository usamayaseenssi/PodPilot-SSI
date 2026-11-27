// Daily model-token budget, shared by all server instances (MongoDB). When the cap is reached the
// agents fall back to deterministic analysis (labelled in the War Room) until the next UTC day.
import { getDb, mongoConfigured } from "./data/store";

const cap = () => Number(process.env.LLM_DAILY_TOKEN_CAP ?? 2_000_000);
const day = () => new Date().toISOString().slice(0, 10);
let cached: { day: string; tokens: number; at: number } | null = null;

export async function tokensToday(): Promise<number> {
  if (cached && cached.day === day() && Date.now() - cached.at < 20_000) return cached.tokens;
  if (!mongoConfigured()) return cached?.day === day() ? cached.tokens : 0;
  try {
    const doc = await (await getDb()).collection<{ _id: string; tokens: number }>("llmUsage").findOne({ _id: day() });
    cached = { day: day(), tokens: doc?.tokens ?? 0, at: Date.now() };
    return cached.tokens;
  } catch {
    return cached?.tokens ?? 0;
  }
}

export async function overDailyCap(): Promise<boolean> {
  return (await tokensToday()) >= cap();
}

export function recordTokens(n: number) {
  if (!n) return;
  cached = { day: day(), tokens: (cached?.day === day() ? cached.tokens : 0) + n, at: cached?.at ?? Date.now() };
  if (!mongoConfigured()) return;
  getDb()
    .then((db) => db.collection<{ _id: string; tokens: number }>("llmUsage").updateOne({ _id: day() }, { $inc: { tokens: n } }, { upsert: true }))
    .catch(() => {});
}
