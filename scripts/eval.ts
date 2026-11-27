// Accuracy harness: run the agent pipeline on N random companies with injected issues and decoys,
// then score recall (injected issues found) and precision (reports that were real).
//   npm run eval                 10 companies, deterministic agents
//   npm run eval -- 20           20 companies
//   npm run eval -- 3 --live     3 companies with the live model (slow; uses tokens)
// Results go to eval/results.json and (if configured) MongoDB, and are shown on the Proof page.
import { mkdirSync, writeFileSync } from "node:fs";
import { runBrief } from "../src/lib/agents/orchestrator";
import { withCompany } from "../src/lib/data/context";
import { closeDb, getDb, mongoConfigured } from "../src/lib/data/store";
import { generateCompany, ISSUE_TYPES, type IssueType } from "../src/lib/eval/generate";
import type { Finding } from "../src/lib/types";

process.env.PODPILOT_NO_PACE = "1";

/** Map a verified finding to the issue type it reports (null = not a scored type). */
function keysOf(f: Finding): string[] {
  const m = f.metric;
  if (m?.name === "slipDays") return [`slip:${f.projectId}`];
  if (m?.name === "allocationPct") return [`overload:${m.subjectId}`];
  if (m?.name === "effortGapPct") return [`effort:${f.projectId}`];
  if (m?.name === "topReviewerSharePct") return [`review:${f.projectId}`];
  if (f.agent === "Status Auditor" && f.severity === "critical") return [`watermelon:${f.projectId}`];
  if (f.agent === "Commitments Analyst" && f.claim.includes("no matching Jira")) return [`promise:${f.projectId}`];
  if (f.agent === "Delivery Analyst" && f.claim.includes("overdue")) return [`deps:${f.projectId}`];
  if (f.agent === "Delivery Analyst" && f.claim.includes("critical bugs")) return [`bugs:${f.projectId}`];
  return [];
}

(async () => {
  const args = process.argv.slice(2);
  const n = Number(args.find((a) => /^\d+$/.test(a)) ?? 10);
  const live = args.includes("--live");
  const per: Record<IssueType, { tp: number; fp: number; fn: number }> = Object.fromEntries(ISSUE_TYPES.map((t) => [t, { tp: 0, fp: 0, fn: 0 }])) as never;
  const misses: string[] = [];
  const falseAlarms: string[] = [];
  let decoysTotal = 0;
  const started = Date.now();

  for (let i = 0; i < n; i++) {
    const seed = 1000 + i;
    const g = generateCompany(seed);
    decoysTotal += g.decoys.length;
    // One run per PD (each PD sees only their own projects), findings merged.
    const pdIds = g.company.people.filter((p) => p.role === "PD").map((p) => p.id);
    const results = [];
    for (const id of pdIds) results.push(await withCompany(g.company, () => runBrief({ role: "PD", id }, () => {}, { simulated: !live })));
    const found = new Set(results.flatMap((x) => x.findings).flatMap(keysOf));
    for (const t of ISSUE_TYPES) {
      const truthT = [...g.truth].filter((k) => k.startsWith(`${t}:`));
      const foundT = [...found].filter((k) => k.startsWith(`${t}:`));
      for (const k of truthT) {
        if (found.has(k)) per[t].tp++;
        else {
          per[t].fn++;
          misses.push(`company ${seed}: missed ${k}`);
        }
      }
      for (const k of foundT)
        if (!g.truth.has(k)) {
          per[t].fp++;
          falseAlarms.push(`company ${seed}: false alarm ${k}${g.decoys.includes(k) ? " (decoy)" : ""}`);
        }
    }
    process.stdout.write(`company ${seed}: ${g.truth.size} injected, ${g.decoys.length} decoys, ${found.size} reported\n`);
  }

  const sum = Object.values(per).reduce((a, x) => ({ tp: a.tp + x.tp, fp: a.fp + x.fp, fn: a.fn + x.fn }), { tp: 0, fp: 0, fn: 0 });
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 100);
  const results = {
    ranAt: new Date().toISOString(),
    mode: live ? "live" : "simulated",
    companies: n,
    seeds: `1000-${1000 + n - 1}`,
    injected: sum.tp + sum.fn,
    decoys: decoysTotal,
    recall: pct(sum.tp, sum.tp + sum.fn),
    precision: pct(sum.tp, sum.tp + sum.fp),
    issuesFoundPerCompany: Math.round((sum.tp / n) * 10) / 10,
    falseAlarmsPerCompany: Math.round((sum.fp / n) * 10) / 10,
    byType: Object.fromEntries(ISSUE_TYPES.map((t) => [t, { ...per[t], recall: pct(per[t].tp, per[t].tp + per[t].fn), precision: pct(per[t].tp, per[t].tp + per[t].fp) }])),
    misses,
    falseAlarms,
    durationMs: Date.now() - started,
  };
  mkdirSync("eval", { recursive: true });
  writeFileSync("eval/results.json", JSON.stringify(results, null, 2) + "\n");
  if (mongoConfigured()) {
    try {
      await (await getDb()).collection("evalResults").insertOne({ ...results });
    } catch {
      /* file copy is enough */
    }
    await closeDb();
  }
  console.log(`\n${n} companies (${results.mode}): recall ${results.recall}% · precision ${results.precision}% · ${results.issuesFoundPerCompany} found and ${results.falseAlarmsPerCompany} false alarms per company`);
  for (const t of ISSUE_TYPES) console.log(`  ${t.padEnd(11)} recall ${String(results.byType[t].recall).padStart(5)}%  precision ${String(results.byType[t].precision).padStart(5)}%  (tp ${per[t].tp}, fn ${per[t].fn}, fp ${per[t].fp})`);
  if (misses.length) console.log("\nMisses:\n  " + misses.join("\n  "));
  if (falseAlarms.length) console.log("\nFalse alarms:\n  " + falseAlarms.join("\n  "));
})();
