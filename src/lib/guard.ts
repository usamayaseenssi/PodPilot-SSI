import { getDb, mongoConfigured } from "./data/store";
import { company } from "./data/seed";
import type { Scope } from "./types";

export function parseScope(role: unknown, id: unknown): Scope | null {
  if (role !== "PD") return null;
  const person = company.people.find((p) => p.id === id && p.role === "PD");
  return person ? { role: "PD", id: person.id } : null;
}

// Rate limit shared by every server instance (MongoDB, documents expire after 2 minutes).
// Falls back to an in-memory window when MongoDB is not configured or unreachable.
const hits = new Map<string, number[]>();
function memoryLimited(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  return recent.length > max;
}

export async function rateLimited(key: string, max = 6, windowMs = 60_000): Promise<boolean> {
  if (!mongoConfigured()) return memoryLimited(key, max, windowMs);
  try {
    const col = (await getDb()).collection<{ key: string; at: Date }>("rateLimits");
    await col.createIndex({ at: 1 }, { expireAfterSeconds: 120 });
    await col.insertOne({ key, at: new Date() });
    return (await col.countDocuments({ key, at: { $gt: new Date(Date.now() - windowMs) } })) > max;
  } catch {
    return memoryLimited(key, max, windowMs);
  }
}

export const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";

export const badRequest = (message: string, status = 400) => Response.json({ error: message }, { status });
