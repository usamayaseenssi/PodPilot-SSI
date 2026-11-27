// GET /api/portfolio?role=PD&id=pd-daniel — computed roll-up for one PD's projects (no LLM).
import { badRequest, parseScope } from "@/lib/guard";
import { pdRollup } from "@/lib/metrics";
import { ensureCompany } from "@/lib/data/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureCompany();
  const url = new URL(req.url);
  const scope = parseScope(url.searchParams.get("role"), url.searchParams.get("id"));
  if (!scope) return badRequest("role must be PD, and id must be a PD");
  return Response.json({ scope, ...pdRollup(scope.id) });
}
