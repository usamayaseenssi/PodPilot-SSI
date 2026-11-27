// Creates the "PodPilot Demo" Jira project (key PPD). Tickets created by visitors during judging go
// here, so the seeded client boards stay untouched. Safe to rerun.
//   npx tsx --env-file=.env scripts/create-demo-jira.ts
const BASE = process.env.JIRA_BASE_URL!;
const AUTH = "Basic " + Buffer.from(`${process.env.JIRA_EMAIL}:${process.env.JIRA_API_TOKEN}`).toString("base64");
const TEMPLATE = "com.pyxis.greenhopper.jira:gh-simplified-agility-scrum"; // team-managed Scrum

async function jira<T>(method: string, path: string, body?: unknown): Promise<{ ok: boolean; status: number; data: T }> {
  const r = await fetch(BASE + path, {
    method,
    headers: { Authorization: AUTH, Accept: "application/json", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  return { ok: r.ok, status: r.status, data: (text ? JSON.parse(text) : {}) as T };
}

(async () => {
  const existing = await jira<{ key: string }>("GET", "/rest/api/3/project/PPD");
  if (existing.ok) {
    console.log("PPD already exists");
  } else {
    const me = await jira<{ accountId: string }>("GET", "/rest/api/3/myself");
    const created = await jira<{ key: string }>("POST", "/rest/api/3/project", {
      key: "PPD",
      name: "PodPilot Demo",
      projectTypeKey: "software",
      projectTemplateKey: TEMPLATE,
      leadAccountId: me.data.accountId,
      assigneeType: "UNASSIGNED",
      description: "Tickets created by visitors trying PodPilot (fictional demo data). Emptied after judging.",
    });
    if (!created.ok) throw new Error(`Create failed: ${created.status} ${JSON.stringify(created.data).slice(0, 300)}`);
    console.log("PPD created");
  }
  const boards = await jira<{ values: { id: number }[] }>("GET", "/rest/agile/1.0/board?projectKeyOrId=PPD");
  const id = boards.data.values?.[0]?.id;
  console.log(`Board: ${id ? `${BASE}/jira/software/projects/PPD/boards/${id}` : `${BASE}/browse/PPD`}`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
