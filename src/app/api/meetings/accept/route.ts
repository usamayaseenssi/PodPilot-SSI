// POST /api/meetings/accept {cardId, leadId}
// The lead accepts a change card: for feature/change/rework items this runs the Planner (breakdown +
// PERT estimate) and the Assignment agent, attaching sub-tasks with a proposed person each. A
// decision/date item has no work to plan; accepting it logs it with nothing further to approve.
import { ensureCompany } from "@/lib/data/store";
import { planSubtasks } from "@/lib/agents/planner";
import { assignSubtask } from "@/lib/agents/assignment";
import { badRequest, clientIp, rateLimited } from "@/lib/guard";
import { getChangeCard, saveChangeCard } from "@/lib/meetings";
import { sessionIdFrom } from "@/lib/session";
import type { ExtractedItem } from "@/lib/agents/decisionExtractor";

export async function POST(req: Request) {
  await ensureCompany();
  const body = await req.json().catch(() => null);
  const sid = sessionIdFrom(req);
  const card = await getChangeCard(sid, String(body?.cardId ?? ""));
  if (!card) return badRequest("Unknown card");
  if (card.leadId !== body?.leadId) return badRequest("Only this card's lead can act on it", 403);
  if (card.state !== "sent") return badRequest(`This card is already ${card.state}`, 409);
  if (await rateLimited(`meetings-accept:${clientIp(req)}`, 15, 60_000)) return badRequest("Too many requests; try again in a minute.", 429);

  if (card.type === "decision" || card.type === "date") {
    const updated = { ...card, state: "logged" as const, updatedAt: new Date().toISOString() };
    await saveChangeCard(updated);
    return Response.json(updated);
  }

  const item: ExtractedItem = {
    type: card.type,
    summary: card.summary,
    quote: card.quote,
    linkedIssueKeys: card.linkedIssueKeys,
    mostLikelyHours: card.mostLikelyHours ?? 10,
    complexity: card.complexity ?? 3,
    skill: card.skill ?? "backend",
  };
  const { subtasks } = await planSubtasks(item, card.projectId);
  const assigned = await Promise.all(subtasks.map((s) => assignSubtask(s, card.projectId)));
  const updated = { ...card, subtasks: assigned, state: "accepted" as const, updatedAt: new Date().toISOString() };
  await saveChangeCard(updated);
  return Response.json(updated);
}
