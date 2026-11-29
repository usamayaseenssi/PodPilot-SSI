// POST /api/escalations/approve {requestId, pdId, decision: "approve" | "decline", reason?}
// The lending PD answers a request. Approve creates a real Jira task for the borrowing project (in the demo project PPD) when
// Jira is configured (idempotent), drafts messages to both PDs, and applies the move to this
// session's data. Only the PD who owns the person's home project can answer.
import { company } from "@/lib/data/seed";
import { ensureCompany } from "@/lib/data/store";
import { buildLendRequest } from "@/lib/escalation";
import { badRequest, parseScope } from "@/lib/guard";
import { createVisitorTask, jiraConfigured } from "@/lib/jira";
import { homePdOf, idleCapacity, whatIfAddPerson } from "@/lib/metrics";
import { sessionIdFrom } from "@/lib/session";
import { callTool } from "@/lib/tools/registry";
import { listLendRequests, saveLendRequest } from "@/lib/workflow";

const nameOf = (id: string) => company.people.find((p) => p.id === id)?.name ?? id;

export async function POST(req: Request) {
  await ensureCompany();
  const body = await req.json().catch(() => null);
  const approver = parseScope("PD", body?.pdId);
  if (!approver) return badRequest("Only a PD can answer a lending request", 403);
  const sid = sessionIdFrom(req);
  const stored = (await listLendRequests(sid)).find((e) => e.id === body?.requestId);
  const [, projectId, ...rest] = String(body?.requestId ?? "").split("-");
  const r = stored ?? (projectId ? buildLendRequest(projectId, rest.join("-")) : null);
  if (!r) return badRequest("Unknown request");
  if (r.status !== "open") return badRequest(`This request is already ${r.status}`, 409);
  if (r.toPdId !== approver.id || homePdOf(r.personId) !== approver.id) return badRequest(`Only ${nameOf(r.toPdId)} can answer this request`, 403);
  const project = company.projects.find((p) => p.id === r.projectId)!;
  const base = { ...r, sessionId: sid, updatedAt: new Date().toISOString() };

  if (body?.decision === "decline") {
    const reason = String(body?.reason ?? "").slice(0, 300) || "Needed on my own projects.";
    const messages = [`To ${nameOf(r.fromPdId)}: ${nameOf(approver.id)} declined lending ${nameOf(r.personId)} to ${project.name}. Reason: ${reason}`];
    await saveLendRequest({ ...base, status: "declined", outcome: { messages, reason } });
    return Response.json({ status: "declined", messages });
  }

  const option = idleCapacity().find((c) => c.person.id === r.personId);
  if (!option) return badRequest(`${nameOf(r.personId)} no longer has free time`, 409);
  const home = company.projects.find((p) => p.id === company.allocations.find((a) => a.personId === option.person.id)?.projectId);
  const summary = `Onboard ${option.person.name} (${option.freePct}%) to ${project.name} until the milestone ships`;
  const requester = { role: "PD" as const, id: project.pdId };
  let ticket: { key: string; url?: string; real: boolean };
  if (jiraConfigured()) {
    try {
      const t = await createVisitorTask({
        sourceKey: project.key,
        summary,
        lines: [
          `Requested by ${nameOf(r.fromPdId)}; approved by ${nameOf(approver.id)} (lending PD) in PodPilot.`,
          `Lends ${option.freePct}% of ${option.person.name}'s idle time from ${home?.name ?? "the bench"}; ${home?.name ?? "no project"} keeps its current plan.`,
          "Fictional demo data.",
        ],
        labels: [`session-${sid.slice(0, 8)}`],
        idemKey: `lend-${sid.slice(0, 8)}-${project.id}-${option.person.id}`,
      });
      ticket = { key: t.key, url: t.url, real: true };
    } catch (e) {
      return badRequest(`Jira did not accept the ticket: ${(e as Error).message}`, 502);
    }
  } else ticket = { ...(callTool("jira.create_issue", { projectId: project.id, title: summary, assigneeId: project.pmId }, requester) as { key: string }), real: false };

  const messages = [r.fromPdId, approver.id].map((toId) => {
    const text = `${nameOf(approver.id)} approved: ${option.person.name} supports ${project.name} at ${option.freePct}% until the milestone ships. Tracking in ${ticket.key}.`;
    callTool("comms.draft_message", { toId, text }, requester);
    return `To ${nameOf(toId)}: ${text}`;
  });

  // Record the staffing change so this session's data reflects it everywhere (pages and agent runs).
  const w = whatIfAddPerson(project.id, option.person.id, option.freePct);
  const lend = { personId: option.person.id, projectId: project.id, pct: option.freePct, velocityBoost: Math.round((w.target.after.velocity - w.target.before.velocity) * 10) / 10 };
  const outcome = { ticketKey: ticket.key, ticketUrl: ticket.url, real: ticket.real, messages, lend };
  await saveLendRequest({ ...base, status: "approved", outcome });
  return Response.json({ status: "approved", ...outcome });
}
