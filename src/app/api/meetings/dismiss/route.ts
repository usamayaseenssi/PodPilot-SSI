// POST /api/meetings/dismiss {cardId, leadId, reason?}
// The lead rejects a card (misread notes, already covered, not doing it). Allowed until tickets exist.
import { ensureCompany } from "@/lib/data/store";
import { badRequest } from "@/lib/guard";
import { getChangeCard, saveChangeCard } from "@/lib/meetings";
import { sessionIdFrom } from "@/lib/session";

export async function POST(req: Request) {
  await ensureCompany();
  const body = await req.json().catch(() => null);
  const card = await getChangeCard(sessionIdFrom(req), String(body?.cardId ?? ""));
  if (!card) return badRequest("Unknown card");
  if (card.leadId !== body?.leadId) return badRequest("Only this card's lead can dismiss it", 403);
  if (card.state !== "sent" && card.state !== "accepted") return badRequest(`This card is already ${card.state}`, 409);
  const reason = typeof body?.reason === "string" ? body.reason.slice(0, 200).trim() : "";
  const updated = { ...card, state: "dismissed" as const, dismissReason: reason || undefined, updatedAt: new Date().toISOString() };
  await saveChangeCard(updated);
  return Response.json(updated);
}
