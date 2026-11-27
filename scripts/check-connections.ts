// Checks every external connection without printing secrets: npm run check:connections
import { MongoClient } from "mongodb";

const env = process.env;
const ok = (name: string, msg: string) => console.log(`OK   ${name.padEnd(8)} ${msg}`);
const fail = (name: string, msg: string) => console.log(`FAIL ${name.padEnd(8)} ${msg}`);

async function mongo() {
  const c = new MongoClient(env.MONGODB_URI!, { serverSelectionTimeoutMS: 10_000 });
  try {
    await c.connect();
    const db = c.db(env.MONGODB_DB ?? "podpilot");
    await db.command({ ping: 1 });
    ok("MongoDB", `connected, database "${db.databaseName}", collections: ${(await db.listCollections().toArray()).length}`);
  } finally {
    await c.close();
  }
}
async function jira() {
  const base = env.JIRA_BASE_URL;
  const auth = Buffer.from(`${env.JIRA_EMAIL}:${env.JIRA_API_TOKEN}`).toString("base64");
  const r = await fetch(`${base}/rest/api/3/myself`, { headers: { Authorization: `Basic ${auth}`, Accept: "application/json" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const me = await r.json();
  const p = await fetch(`${base}/rest/api/3/project/search`, { headers: { Authorization: `Basic ${auth}`, Accept: "application/json" } }).then((x) => x.json());
  ok("Jira", `signed in as ${me.displayName}; ${p.total ?? 0} projects on the site`);
}
async function github() {
  const r = await fetch("https://api.github.com/user", { headers: { Authorization: `Bearer ${env.GITHUB_API_TOKEN}`, "User-Agent": "podpilot" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const u = await r.json();
  ok("GitHub", `signed in as ${u.login}; scopes: ${r.headers.get("x-oauth-scopes") || "(fine-grained token)"}`);
}
async function groq() {
  const r = await fetch("https://api.groq.com/openai/v1/models", { headers: { Authorization: `Bearer ${env.GROQ_API_KEY}` } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const ids: string[] = (await r.json()).data.map((m: { id: string }) => m.id);
  ok("Groq", `${ids.length} models; gpt-oss: ${ids.filter((i) => i.includes("gpt-oss")).join(", ") || "none"}`);
}

(async () => {
  for (const [name, fn] of [["MongoDB", mongo], ["Jira", jira], ["GitHub", github], ["Groq", groq]] as const) {
    try { await fn(); } catch (e) { fail(name, (e as Error).message); }
  }
})();
