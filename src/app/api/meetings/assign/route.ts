// POST /api/meetings/assign {cardId, leadId, subtaskId, personId}
// The lead overrides the Assignment agent's suggestion for one sub-task. Hard limits are shown, not
// enforced here: a human who knowingly picks someone over 100% is allowed to, and the ticket created
// afterwards says so.
import { ensureCompany } from "@/lib/data/store";
import { reassignSubtask, teamFallback } from "@/lib/agents/assignment";
import { badRequest, clientIp, rateLimited } from "@/lib/guard";
import { getChangeCard, saveChangeCard } from "@/lib/meetings";
import { sessionIdFrom } from "@/lib/session";

export async function POST(req: Request) {
  await ensureCompany();
  const body = await req.json().catch(() => null);
  const sid = sessionIdFrom(req);
  const card = await getChangeCard(sid, String(body?.cardId ?? ""));
  if (!card) return badRequest("Unknown card");
  if (card.leadId !== body?.leadId) return badRequest("Only this card's lead can act on it", 403);
  if (card.state !== "accepted" || !card.subtasks) return badRequest("Accept the card first.", 409);
  const personId = String(body?.personId ?? "");
  const idx = card.subtasks.findIndex((s) => s.id === body?.subtaskId);
  if (idx < 0) return badRequest("Unknown sub-task");

  const sub = card.subtasks[idx];
  // Only someone the Assignment agent ranked, or someone on this project's team, can be picked.
  const allowed = [...(sub.candidates ?? []), ...teamFallback(card.projectId, sub.skill)];
  if (!allowed.some((c) => c.personId === personId)) return badRequest("Pick someone from the suggested list or the project team.");
  if (await rateLimited(`meetings-assign:${clientIp(req)}`, 30, 60_000)) return badRequest("Too many changes; try again in a minute.", 429);

  const subtasks = [...card.subtasks];
  subtasks[idx] = reassignSubtask(subtasks[idx], card.projectId, personId);
  const updated = { ...card, subtasks, updatedAt: new Date().toISOString() };
  await saveChangeCard(updated);
  return Response.json(updated);
}
