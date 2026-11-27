// /api/escalations: lending requests between PDs, stored per demo session in MongoDB.
//   GET     this session's requests (plus the Atlas → Sana demo request until it is handled)
//   POST    {projectId, pdId, personId?}: a PD asks the person's home PD to lend them
//   DELETE  reset this session's requests and decisions ("Reset demo")
import { company } from "@/lib/data/seed";
import { ensureCompany } from "@/lib/data/store";
import { buildLendRequest, canRequestHelp } from "@/lib/escalation";
import { badRequest } from "@/lib/guard";
import { sessionIdFrom } from "@/lib/session";
import { clearSession, listLendRequests, saveLendRequest } from "@/lib/workflow";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureCompany();
  const list = (await listLendRequests(sessionIdFrom(req))).filter((e) => e.toPdId);
  const demo = list.some((e) => e.projectId === "atlas") ? null : buildLendRequest("atlas");
  return Response.json(demo ? [{ ...demo, demo: true }, ...list] : list);
}

export async function POST(req: Request) {
  await ensureCompany();
  const body = await req.json().catch(() => null);
  const project = company.projects.find((p) => p.id === body?.projectId);
  if (!project) return badRequest("Unknown projectId");
  if (project.pdId !== body?.pdId) return badRequest("Only the project's PD can ask for help", 403);
  if (!canRequestHelp(project.id)) return badRequest(`${project.name} is on schedule or nobody from another PD would help`, 409);
  const r = buildLendRequest(project.id, typeof body?.personId === "string" ? body.personId : undefined);
  if (!r) return badRequest("That person would not shorten the slip, or is on your own team", 409);
  const stored = { ...r, sessionId: sessionIdFrom(req), updatedAt: new Date().toISOString() };
  await saveLendRequest(stored);
  return Response.json(stored);
}

export async function DELETE(req: Request) {
  await clearSession(sessionIdFrom(req));
  return Response.json({ ok: true });
}
