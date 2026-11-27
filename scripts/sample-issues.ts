// Prints the issues each project raises (developer check): npx tsx scripts/sample-issues.ts
import { company } from "../src/lib/data/seed";
import { projectIssues } from "../src/lib/issues";

for (const pd of company.people.filter((p) => p.role === "PD")) {
  console.log(`\n### ${pd.name}`);
  for (const p of company.projects.filter((x) => x.pdId === pd.id)) {
    console.log(`  ${p.name}:`);
    for (const i of projectIssues(p.id)) console.log(`    [${i.severity}] ${i.kind}: ${i.title} | ${i.fix}`);
  }
}
