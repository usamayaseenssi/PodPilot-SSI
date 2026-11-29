// GET /api/cron/daily: the scheduled morning run (Vercel Cron, 03:00 UTC = 08:00 PKT; see vercel.json).
// Runs the agent team for every PD and saves each brief, so everyone opens PodPilot
// to today's brief. Vercel sends "Authorization: Bearer $CRON_SECRET"; anything else is refused.
import { runAndSave, scheduledScopes, scopeKey } from "@/lib/agents/schedule";
import { ensureCompany } from "@/lib/data/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "unauthorized" }, { status: 401 });
  // Off unless DAILY_RUN_ENABLED=true: the schedule stays in vercel.json but spends no model
  // credit until it is switched on. Saved briefs and replays keep working either way.
  if (process.env.DAILY_RUN_ENABLED !== "true")
    return Response.json({ skipped: true, reason: "Daily run is switched off (set DAILY_RUN_ENABLED=true to turn it on)." });

  await ensureCompany();
  const started = Date.now();
  // Two scopes at a time: fits more PDs in the 300 s limit without flooding the model's rate limits.
  // Each run is saved on its own, so one failure never loses the others.
  const CONCURRENCY = Number(process.env.CRON_CONCURRENCY ?? 2);
  const scopes = scheduledScopes();
  const results: Record<string, unknown>[] = [];
  for (let i = 0; i < scopes.length; i += CONCURRENCY) {
    const batch = await Promise.all(
      scopes.slice(i, i + CONCURRENCY).map(async (scope) => {
        try {
          const { result, saved } = await runAndSave(scope, "scheduled");
          return { scope: scopeKey(scope), ok: true, saved, findings: result.findings.length, mode: result.mode, ms: result.stats.durationMs };
        } catch (e) {
          return { scope: scopeKey(scope), ok: false, error: (e as Error).message };
        }
      }),
    );
    results.push(...batch);
  }
  return Response.json({ ranAt: new Date().toISOString(), durationMs: Date.now() - started, results });
}
