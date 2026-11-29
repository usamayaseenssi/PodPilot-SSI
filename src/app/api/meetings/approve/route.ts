// POST /api/meetings/approve {cardId, leadId}
// The lead approves a card's draft tickets. Every sub-task must have a person (the Critic's hard
// gate: an unassigned sub-task can never reach Jira). Tickets are created in the "PodPilot Demo"
// Jira project (key PPD), never the client's own board -- this is visitor-created content during
// judging, kept separate from the seeded client boards (see PODPILOT_V2_PLAN.html §11b).
import { company } from "@/lib/data/seed";
import { ensureCompany } from "@/lib/data/store";
import { badRequest } from "@/lib/guard";
import { createJiraTask, jiraConfigured } from "@/lib/jira";
import { getChangeCard, saveChangeCard } from "@/lib/meetings";
import { sessionIdFrom } from "@/lib/session";
import { callTool } from "@/lib/tools/registry";

const DEMO_PROJECT_KEY = "PPD";
const personName = (id?: string) => (id ? (company.people.find((p) => p.id === id)?.name ?? id) : "unassigned");

export async function POST(req: Request) {
  await ensureCompany();
  const body = await req.json().catch(() => null);
  const sid = sessionIdFrom(req);
  const card = await getChangeCard(sid, String(body?.cardId ?? ""));
  if (!card) return badRequest("Unknown card");
  if (card.leadId !== body?.leadId) return badRequest("Only this card's lead can approve it", 403);
  if (card.state !== "accepted" || !card.subtasks?.length) return badRequest("Accept the card and review the draft first.", 409);
  if (card.subtasks.some((s) => !s.personId)) return badRequest("Every sub-task needs a person before you can approve. Assign the unassigned one first.", 409);

  const project = company.projects.find((p) => p.id === card.projectId)!;
  const requester = { role: "PD" as const, id: card.pdId };
  let subtasks: typeof card.subtasks;
  try {
    subtasks = await Promise.all(
      card.subtasks.map(async (s) => {
        const summary = `[${project.key}] ${s.title}`;
        const lines = [
          `From ${company.people.find((p) => p.id === card.pdId)?.name}'s client meeting update for ${project.name} (${project.client}).`,
          `"${card.quote}"`,
          `Assignee (demo person): ${personName(s.personId)}.`,
          `Estimate: ${s.hoursP50}-${s.hoursP85} hours. ${s.start ? `Start ${s.start}, finish by ${s.finishP85}.` : ""}`,
          `${s.reason ?? ""}`,
          "Fictional demo data.",
        ];
        const labels = [`source-${project.key.toLowerCase()}`, `card-${card.id}`, `person-${s.personId}`, `session-${sid.slice(0, 8)}`];
        if (jiraConfigured()) {
          const t = await createJiraTask({ projectKey: DEMO_PROJECT_KEY, summary, lines, labels, idemKey: `wf2-${sid.slice(0, 8)}-${card.id}-${s.id}` });
          return { ...s, jira: { key: t.key, url: t.url } };
        }
        const sim = callTool("jira.create_issue", { projectId: card.projectId, title: summary, assigneeId: s.personId }, requester) as { key: string };
        return { ...s, jira: { key: sim.key, url: "" } };
      }),
    );
  } catch (e) {
    return badRequest(`Jira did not accept one of the tickets: ${(e as Error).message}`, 502);
  }

  const updated = { ...card, subtasks, state: "in_jira" as const, updatedAt: new Date().toISOString() };
  await saveChangeCard(updated);
  return Response.json(updated);
}
