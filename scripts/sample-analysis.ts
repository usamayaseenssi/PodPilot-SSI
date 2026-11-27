// Prints the delay analysis and skill coverage for a few projects (developer check).
//   npx tsx scripts/sample-analysis.ts atlas nova phoenix
import { delayAnalysis } from "../src/lib/delay";
import { bestFit, skillCoverage } from "../src/lib/skills";

for (const p of process.argv.slice(2).length ? process.argv.slice(2) : ["atlas", "nova", "phoenix"]) {
  const d = delayAnalysis(p);
  console.log(`\n== ${d.name}: slip ${d.slipDays}d, velocity ${d.velocity}, needed ${d.needed}`);
  for (const x of d.drivers) console.log(`  cause ${x.key}: ${x.impactDays ?? "-"}d | ${x.detail}`);
  for (const o of d.options) console.log(`  fix ${o.key}: ${o.title} -> slip ${o.newSlipDays}, saves ${o.daysSaved}, forecast ${o.forecastAfter} | ${o.owner}`);
  console.log(
    "  coverage:",
    skillCoverage(p)
      .map((c) => `${c.skill} ${c.best}/${c.min}${c.covered ? (c.thin ? " thin" : "") : " GAP"}${c.outside.length ? " -> " + c.outside.map((o) => o.name).join("/") : ""}`)
      .join(" | "),
  );
}
console.log("\nbest for payments:", bestFit("payments", { limit: 5 }).map((c) => `${c.name} L${c.level} free ${c.freePct}%`).join(", "));
