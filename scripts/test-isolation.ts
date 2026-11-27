// Proves runs are isolated: a curveball run and a normal run in parallel must not see each
// other's data, and the shared base must be unchanged afterwards.  npx tsx scripts/test-isolation.ts
import { runBrief } from "../src/lib/agents/orchestrator";
import { allocationPct } from "../src/lib/metrics";

(async () => {
  const scope = { role: "PD" as const, id: "pd-daniel" };
  const [normal, curve] = await Promise.all([
    runBrief(scope, () => {}),
    runBrief(scope, () => {}, { curveball: { presetId: "bilal-resigns" } }),
  ]);
  const mentionsBilal = (r: typeof normal) => r.findings.some((f) => f.claim.includes("Bilal Ahmed is booked"));
  const checks: [string, boolean][] = [
    ["normal run still flags Bilal at 120%", mentionsBilal(normal)],
    ["curveball run no longer has Bilal over-booked", !mentionsBilal(curve)],
    ["curveball run reports the scenario", !!curve.scenario?.changes.length],
    ["shared data unchanged after both runs (Bilal 120%)", allocationPct("qa-bilal") === 120],
  ];
  for (const [label, ok] of checks) console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (checks.some(([, ok]) => !ok)) process.exit(1);
})();
