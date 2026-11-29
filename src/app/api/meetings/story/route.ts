// POST /api/meetings/story {leadId, title, hours?, complexity?}
// A lead adds work directly (not from a PD's meeting notes): same Planner and Assignment agents,
// skipping the "sent" step since the lead is both the author and the one who accepts it.
import { company } from "@/lib/data/seed";
import { ensureCompany } from "@/lib/data/store";
import { teamLeads } from "@/lib/lead";
import { planSubtasks } from "@/lib/agents/planner";
import { assignSubtask } from "@/lib/agents/assignment";
import { badRequest, clientIp, rateLimited } from "@/lib/guard";
import { hoursToPoints, impactOf, saveChangeCard } from "@/lib/meetings";
import { sessionIdFrom } from "@/lib/session";
import type { ChangeCard } from "@/lib/types";

/** The frontend/backend cue a title gives, falling back to the project's domain skill (same rule
 * the Decision Extractor uses, kept local so the lead's own stories size the same way). */
function guessSkill(title: string, projectId: string): string {
  const s = title.toLowerCase();
  if (/\b(page|screen|ui|form|locator|dashboard|widget)\b/.test(s)) return "react";
  if (/\b(export|api|report|sync|metadata|pipeline)\b/.test(s)) return "node";
  if (/\bsso\b/.test(s)) return "sso";
  return company.projects.find((p) => p.id === projectId)?.requiredSkills?.[0]?.skill ?? "backend";
}

export async function POST(req: Request) {
  await ensureCompany();
  const body = await req.json().catch(() => null);
  const entry = teamLeads().find((l) => l.lead.id === body?.leadId);
  if (!entry) return badRequest("Unknown lead");
  const title = typeof body?.title === "string" ? body.title.slice(0, 200).trim() : "";
  if (title.length < 5) return badRequest("Give the story a title.");
  if (await rateLimited(`meetings-story:${clientIp(req)}`, 8, 60_000)) return badRequest("Too many stories; try again in a minute.", 429);
  const hours = Number.isFinite(body?.hours) && body.hours > 0 ? Math.min(120, Number(body.hours)) : 16;
  const complexity = Number.isFinite(body?.complexity) ? Math.max(1, Math.min(5, Math.round(Number(body.complexity)))) : 3;
  const projectId = entry.project.id;
  const skill = guessSkill(title, projectId);

  const { subtasks } = await planSubtasks({ type: "feature", summary: title, quote: title, linkedIssueKeys: [], mostLikelyHours: hours, complexity, skill }, projectId);
  const assigned = await Promise.all(subtasks.map((s) => assignSubtask(s, projectId)));
  const now = new Date().toISOString();
  const card: ChangeCard = {
    id: `cc-${Date.now().toString(36)}`,
    sessionId: sessionIdFrom(req),
    projectId,
    pdId: entry.project.pdId,
    leadId: entry.lead.id,
    type: "feature",
    summary: title,
    quote: title,
    linkedIssueKeys: [],
    impact: impactOf(projectId, hoursToPoints(hours, projectId)),
    subtasks: assigned,
    mostLikelyHours: hours,
    complexity,
    skill,
    state: "accepted",
    source: "rules",
    createdAt: now,
    updatedAt: now,
  };
  await saveChangeCard(card);
  return Response.json(card);
}
