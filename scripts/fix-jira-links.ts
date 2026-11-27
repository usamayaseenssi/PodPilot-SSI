// Points each project's Jira link at its board by id (".../boards/3"), without re-seeding Jira.
//   npx tsx --env-file=.env scripts/fix-jira-links.ts
import { closeDb, getDb } from "../src/lib/data/store";

const BASE = process.env.JIRA_BASE_URL!;
const AUTH = "Basic " + Buffer.from(`${process.env.JIRA_EMAIL}:${process.env.JIRA_API_TOKEN}`).toString("base64");

(async () => {
  const db = await getDb();
  const projects = await db.collection<{ id: string; key: string }>("projects").find({}, { projection: { _id: 0, id: 1, key: 1 } }).toArray();
  for (const p of projects) {
    const r = await fetch(`${BASE}/rest/agile/1.0/board?projectKeyOrId=${p.key}`, { headers: { Authorization: AUTH, Accept: "application/json" } });
    const j = (await r.json().catch(() => ({}))) as { values?: { id: number }[] };
    const url = j.values?.[0] ? `${BASE}/jira/software/projects/${p.key}/boards/${j.values[0].id}` : `${BASE}/browse/${p.key}`;
    await db.collection("projects").updateOne({ id: p.id }, { $set: { jira: { key: p.key, url } } });
    console.log(`${p.key}: ${url}`);
  }
  await closeDb();
})();
