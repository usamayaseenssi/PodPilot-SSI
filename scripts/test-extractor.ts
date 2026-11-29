// Checks the Decision Extractor against a labelled set of real meeting sentences (type accuracy; see
// PODPILOT_V2_PLAN.html section 11d).
//   rules:  npx tsx scripts/test-extractor.ts
//   model:  npx tsx --env-file=.env scripts/test-extractor.ts --live   (falls back to rules per note if the model fails)
import { company } from "../src/lib/data/seed";
import { extractItems, ruleBasedExtract } from "../src/lib/agents/decisionExtractor";
import { isLive } from "../src/lib/llm";

const live = process.argv.includes("--live");
if (live && !isLive()) {
  console.log("--live needs a model key in .env");
  process.exit(1);
}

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

(async () => {
let total = 0;
let correct = 0;
let falsePositives = 0;
for (const c of cases) {
  const note = company.meetingNotes.find((n) => n.id === c.note)!;
  const { items, source } = live ? await extractItems(note.text, note.projectId) : { items: ruleBasedExtract(note.projectId, note.text), source: "rules" };
  console.log(`\n${c.note} via ${source} (${items.length} items found, ${c.expect.length} expected):`);
  for (const it of items) console.log(`  [${it.type}] ${it.summary}`);
  for (const e of c.expect) {
    total++;
    const hit = items.find((it) => it.type === e.type && it.quote.includes(e.contains));
    if (hit) correct++;
    else console.log(`  MISS: expected [${e.type}] containing "${e.contains}"`);
  }
  falsePositives += Math.max(0, items.length - c.expect.length);
}
console.log(`
${live ? "model" : "rules"}: ${correct}/${total} correct (${Math.round((correct / total) * 100)}%), ${falsePositives} unexpected items`);
if (!live && correct < total) process.exit(1);
})();
