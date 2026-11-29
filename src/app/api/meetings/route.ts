// /api/meetings: workflow 2, client meeting notes -> change cards, stored per demo session.
//   GET     ?pdId=...   this session's cards for a PD's projects
//           ?leadId=... this session's cards for a lead's project (their inbox)
//   POST    {pdId, projectId, text}: draft the update -- runs the Decision Extractor and the
//            Impact Analyst, and routes each item to the project's lead.
//   DELETE  reset this session's cards ("Reset demo")
import { company } from "@/lib/data/seed";
import { ensureCompany } from "@/lib/data/store";
import { extractItems, parseDateMention } from "@/lib/agents/decisionExtractor";
import { badRequest, clientIp, rateLimited } from "@/lib/guard";
import { checkNewDate, guessMilestone, hoursToPoints, impactOf, leadOf, listChangeCards, clearMeetings, saveChangeCard } from "@/lib/meetings";
import { sessionIdFrom } from "@/lib/session";
import type { ChangeCard } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureCompany();
  const url = new URL(req.url);
  const pdId = url.searchParams.get("pdId");
  const leadId = url.searchParams.get("leadId");
  const all = await listChangeCards(sessionIdFrom(req));
  if (leadId) return Response.json(all.filter((c) => c.leadId === leadId));
  if (pdId) return Response.json(all.filter((c) => c.pdId === pdId));
  return badRequest("Pass pdId or leadId");
}

export async function POST(req: Request) {
  await ensureCompany();
  const body = await req.json().catch(() => null);
  const project = company.projects.find((p) => p.id === body?.projectId);
  if (!project) return badRequest("Unknown projectId");
  if (project.pdId !== body?.pdId) return badRequest("Only the project's PD can draft its update", 403);
  const text = typeof body?.text === "string" ? body.text.slice(0, 4000).trim() : "";
  if (text.length < 15) return badRequest("Paste a few sentences of meeting notes first.");
  const sid = sessionIdFrom(req);
  if (await rateLimited(`meetings:${clientIp(req)}`, 10, 60_000)) return badRequest("Too many updates; try again in a minute.", 429);

  const { items, source } = await extractItems(text, project.id);
  if (!items.length) return badRequest("No actionable request found in that text -- try including what the client asked for, agreed or wants changed.", 422);

  const now = new Date().toISOString();
  const leadId = leadOf(project.id);
  const cards: ChangeCard[] = items.map((item, i) => {
    const base = {
      id: `cc-${Date.now().toString(36)}${i}`,
      sessionId: sid,
      projectId: project.id,
      pdId: project.pdId,
      leadId,
      type: item.type,
      summary: item.summary,
      quote: item.quote,
      linkedIssueKeys: item.linkedIssueKeys,
      state: "sent" as const,
      source,
      createdAt: now,
      updatedAt: now,
    };
    if (item.type === "date") {
      const m = guessMilestone(project.id);
      const newDate = parseDateMention(item.quote);
      return { ...base, milestoneId: m?.id, newDate, dateCheck: newDate ? checkNewDate(project.id, newDate) : undefined };
    }
    if (item.type === "decision") return base;
    const points = hoursToPoints(item.mostLikelyHours, project.id);
    return { ...base, impact: impactOf(project.id, points), mostLikelyHours: item.mostLikelyHours, complexity: item.complexity, skill: item.skill };
  });
  for (const c of cards) await saveChangeCard(c);
  return Response.json(cards);
}

export async function DELETE(req: Request) {
  await clearMeetings(sessionIdFrom(req));
  return Response.json({ ok: true });
}
