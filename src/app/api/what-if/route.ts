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

export async function POST(req: Request) {
  await ensureCompany();
  const b = (await req.json().catch(() => null)) as WhatIfInput | null;
  if (!b) return badRequest("Send {moves?, shifts?, cuts?}");
  const input: WhatIfInput = {
    moves: (b.moves ?? []).slice(0, 5).map((m) => ({ personId: String(m.personId), projectId: String(m.projectId), pct: num(m.pct, 0, 100) })),
    shifts: (b.shifts ?? []).slice(0, 5).map((s) => ({ projectId: String(s.projectId), days: num(s.days, -60, 60) })),
    cuts: (b.cuts ?? []).slice(0, 5).map((c) => ({ projectId: String(c.projectId), points: num(c.points, 0, 200) })),
  };
  const view = overlayFor(baseCompany, await loadSessionState(sessionIdFrom(req))) ?? baseCompany;
  return Response.json(withCompany(view, () => runWhatIf(input)));
}
