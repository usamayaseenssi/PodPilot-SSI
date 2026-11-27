// GET /api/runs/latest?role=PD&id=pd-daniel: the latest saved run (this session's on-demand run or
// the shared 08:00 run), with its events, so the War Room can replay it on any device.
import { ensureCompany, latestRun } from "@/lib/data/store";
import { badRequest, parseScope } from "@/lib/guard";
import { sessionIdFrom } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureCompany();
  const url = new URL(req.url);
  const scope = parseScope(url.searchParams.get("role"), url.searchParams.get("id"));
  if (!scope) return badRequest("role must be PD, and id must be a PD");
  const run = await latestRun(`${scope.role}:${scope.id}`, true, sessionIdFrom(req));
  return run ? Response.json({ at: run.at, trigger: run.trigger, events: run.events, result: run.result }) : Response.json(null);
}
