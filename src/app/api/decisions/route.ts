// /api/decisions: approve, edit-then-approve, or dismiss an issue's recommended fix.
//   GET   this session's decisions
//   POST  {key, projectId, action: "approve"|"dismiss", title, text, reason?}
// Approve creates a real Jira task (idempotent) when Jira is configured -- in the demo project PPD,
// tagged with the client project, never on the client's own board.
import { company } from "@/lib/data/seed";
import { ensureCompany } from "@/lib/data/store";
import { badRequest, clientIp, rateLimited } from "@/lib/guard";
import { createVisitorTask, jiraConfigured } from "@/lib/jira";
import { sessionIdFrom } from "@/lib/session";
import { listDecisions, saveDecision, type Decision } from "@/lib/workflow";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return Response.json(await listDecisions(sessionIdFrom(req)));
}

export async function POST(req: Request) {
  await ensureCompany();
  const b = await req.json().catch(() => null);
  const project = company.projects.find((p) => p.id === b?.projectId);
  if (!project || typeof b?.key !== "string" || !["approve", "dismiss"].includes(b?.action)) return badRequest("Need key, projectId and action approve|dismiss");
  const title = String(b.title ?? "").slice(0, 200);
  const text = String(b.text ?? "").slice(0, 1000);
  const sid = sessionIdFrom(req);
  const decision: Decision = { sessionId: sid, key: b.key.slice(0, 120), projectId: project.id, status: b.action === "approve" ? "approved" : "dismissed", title, text, reason: b.reason ? String(b.reason).slice(0, 300) : undefined, at: new Date().toISOString() };

  if (b.action === "approve") {
    if (await rateLimited(`decisions:${clientIp(req)}`, 10, 60_000)) return badRequest("Too many approvals; try again in a minute.", 429);
    if (jiraConfigured()) {
      try {
        const t = await createVisitorTask({
          sourceKey: project.key,
          summary: `${title}: ${text}`.slice(0, 250),
          lines: [`Action approved by the PD in PodPilot.`, `Issue: ${title}`, `Action: ${text}`, "Fictional demo data."],
          labels: [`session-${sid.slice(0, 8)}`],
          idemKey: `dec-${sid.slice(0, 8)}-${decision.key}`,
        });
        decision.ticket = { key: t.key, url: t.url, real: true };
      } catch (e) {
        return badRequest(`Jira did not accept the ticket: ${(e as Error).message}`, 502);
      }
    } else decision.ticket = { key: `${project.key}-${300 + Math.floor(Math.random() * 600)}`, url: "", real: false };
  }
  await saveDecision(decision);
  return Response.json(decision);
}
