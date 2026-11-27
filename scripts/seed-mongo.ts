// Loads the fictional demo company into MongoDB Atlas, then reads it back and re-runs the seed
// check against what is actually stored. Safe to rerun: each collection is replaced.
//   npm run seed:mongo
import { builtInCompany } from "../src/lib/data/seed";
import { closeDb, COLLECTIONS, ensureCompany, readCompany, writeCompany } from "../src/lib/data/store";
import { checkSeed } from "../src/lib/metrics";

(async () => {
  const c = builtInCompany();
  // Keep links to real Jira/GitHub records made by the integration seeds.
  const prev = await readCompany().catch(() => null);
  if (prev) {
    type Linked = { id: string; jira?: unknown; github?: unknown };
    for (const key of ["projects", "milestones", "issues", "pullRequests"] as const) {
      const old = new Map((prev[key] as Linked[]).map((r) => [r.id, r]));
      for (const r of c[key] as Linked[]) {
        const o = old.get(r.id);
        if (o?.jira) r.jira = o.jira;
        if (o?.github) r.github = o.github;
      }
    }
  }
  await writeCompany(c);
  const stored = await readCompany();
  if (!stored) throw new Error("Nothing read back from MongoDB");
  for (const k of COLLECTIONS) console.log(`${k.padEnd(14)} ${String((stored[k] ?? []).length).padStart(4)} documents`);

  const state = await ensureCompany();
  console.log(`\nApp data source: ${state.source}${state.note ? ` (${state.note})` : ""}`);
  const errors = checkSeed();
  if (errors.length) {
    console.error("Seed check FAILED on MongoDB data:\n- " + errors.join("\n- "));
    process.exitCode = 1;
  } else console.log("Seed check passed on MongoDB data.");
  await closeDb();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
