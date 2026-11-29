// Checks the Decision Extractor's rule-based reader against a labelled set of real meeting
// sentences (type accuracy; see PODPILOT_V2_PLAN.html section 11d).  npx tsx scripts/test-extractor.ts
import { company } from "../src/lib/data/seed";
import { ruleBasedExtract } from "../src/lib/agents/decisionExtractor";

type Case = { note: string; expect: { type: string; contains: string }[] };

const cases: Case[] = [
  { note: "MTG-phoenix-12", expect: [
    { type: "feature", contains: "store locator" },
    { type: "change", contains: "order export" },
    { type: "decision", contains: "SSO" },
  ] },
  { note: "MTG-atlas-09", expect: [
    { type: "rework", contains: "account settings" },
    { type: "decision", contains: "5 Dec" },
  ] },
  { note: "MTG-lyra-04", expect: [
    { type: "feature", contains: "delivery time windows" },
    { type: "decision", contains: "new feature" },
    { type: "change", contains: "route summary" },
  ] },
  { note: "MTG-nova-06", expect: [
    { type: "rework", contains: "consent screen" },
  ] },
  { note: "MTG-kite-02", expect: [
    { type: "date", contains: "18 Dec" },
  ] },
];

let total = 0;
let correct = 0;
let falsePositives = 0;
for (const c of cases) {
  const note = company.meetingNotes.find((n) => n.id === c.note)!;
  const items = ruleBasedExtract(note.projectId, note.text);
  console.log(`\n${c.note} (${items.length} items found, ${c.expect.length} expected):`);
  for (const it of items) console.log(`  [${it.type}] ${it.summary}`);
  for (const e of c.expect) {
    total++;
    const hit = items.find((it) => it.type === e.type && it.quote.includes(e.contains));
    if (hit) correct++;
    else console.log(`  MISS: expected [${e.type}] containing "${e.contains}"`);
  }
  falsePositives += Math.max(0, items.length - c.expect.length);
}
console.log(`\n${correct}/${total} correct (${Math.round((correct / total) * 100)}%), ${falsePositives} unexpected items`);
if (correct < total) process.exit(1);
