// Prints each project's Monte Carlo landing range:  npx tsx scripts/sample-forecast.ts
import { company } from "../src/lib/data/seed";
import { activeMilestone } from "../src/lib/metrics";
import { daysBetween } from "../src/lib/dates";
import { monteCarlo, weeklyThroughput } from "../src/lib/math/forecast";
for (const p of company.projects) {
  const m = activeMilestone(p.id); const l = monteCarlo(p.id);
  console.log(p.id.padEnd(8), "due", m.dueDate, "P50", l.p50Date, "P85", l.p85Date, "late", daysBetween(m.dueDate, l.p50Date), "rem", l.remaining, "tp", weeklyThroughput(p.id).join(","), l.confidence.level);
}
