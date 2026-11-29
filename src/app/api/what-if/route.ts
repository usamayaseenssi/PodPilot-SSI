// POST /api/what-if {moves?, shifts?, cuts?}: before/after for every affected project, on this
// viewer's data (shared data + their session's approvals). Nothing is saved.
import { withCompany } from "@/lib/data/context";
import { baseCompany } from "@/lib/data/seed";
import { ensureCompany } from "@/lib/data/store";
import { badRequest } from "@/lib/guard";
import { sessionIdFrom } from "@/lib/session";
import { loadSessionState, overlayFor } from "@/lib/view";
import { runWhatIf, type WhatIfInput } from "@/lib/whatif";

export const dynamic = "force-dynamic";

const num = (v: unknown, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v.slice(0, 5) as T[]) : []);

export async function POST(req: Request) {
  await ensureCompany();
  const b = (await req.json().catch(() => null)) as WhatIfInput | null;
  if (!b || typeof b !== "object") return badRequest("Send {moves?, shifts?, cuts?}");
  const input: WhatIfInput = {
    moves: list<{ personId: unknown; projectId: unknown; pct: unknown }>(b.moves).map((m) => ({ personId: String(m.personId), projectId: String(m.projectId), pct: num(m.pct, 0, 100) })),
    shifts: list<{ projectId: unknown; days: unknown }>(b.shifts).map((s) => ({ projectId: String(s.projectId), days: num(s.days, -60, 60) })),
    cuts: list<{ projectId: unknown; points: unknown }>(b.cuts).map((c) => ({ projectId: String(c.projectId), points: num(c.points, 0, 200) })),
  };
  const view = overlayFor(baseCompany, await loadSessionState(sessionIdFrom(req))) ?? baseCompany;
  return Response.json(withCompany(view, () => runWhatIf(input)));
}
