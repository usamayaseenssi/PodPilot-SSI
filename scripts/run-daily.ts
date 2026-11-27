// Runs the scheduled morning brief locally (same code as the 08:00 cron): npm run brief:daily
import { runAndSave, scheduledScopes, scopeKey } from "../src/lib/agents/schedule";
import { closeDb, ensureCompany } from "../src/lib/data/store";

(async () => {
  const data = await ensureCompany();
  console.log(`data: ${data.source}`);
  for (const scope of scheduledScopes()) {
    const { result, saved } = await runAndSave(scope, "scheduled");
    console.log(`${scopeKey(scope).padEnd(16)} ${result.mode.padEnd(9)} ${result.findings.length} findings, ${result.actions.length} actions, ${(result.stats.durationMs / 1000).toFixed(1)}s, saved=${saved}`);
  }
  await closeDb();
})();
