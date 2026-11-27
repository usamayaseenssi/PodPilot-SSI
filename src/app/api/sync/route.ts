// /api/sync
//   GET   last sync report
//   POST  pull live status and titles from Jira into MongoDB (rate limited)
import { ensureCompany } from "@/lib/data/store";
import { badRequest, clientIp, rateLimited } from "@/lib/guard";
import { lastSync, syncFromJira } from "@/lib/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET() {
  return Response.json(await lastSync());
}

export async function POST(req: Request) {
  if (await rateLimited(`sync:${clientIp(req)}`, 3, 60_000)) return badRequest("Sync at most 3 times a minute.", 429);
  await ensureCompany();
  return Response.json(await syncFromJira());
}
