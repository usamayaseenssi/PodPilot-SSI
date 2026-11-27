// Creates the fictional Aurora projects in Jira Cloud and links each record back in MongoDB.
//   npm run seed:jira                 all projects
//   npm run seed:jira -- atlas nova   only these
//
// - One team-managed Scrum project per Aurora project (key = our project key, e.g. ATL).
// - Each milestone becomes an Epic; each issue becomes a Story or Task under its epic, with story
//   points, priority, due date and labels. Bugs and dependencies are Tasks labelled "bug" /
//   "dependency" (team-managed projects start without a Bug type). "Blocked" = To Do + label.
// - The demo assignee is a fictional person, so it is a label (person-<id>) and a line in the
//   description: the Jira Free plan allows 10 users.
// - Idempotent: every issue carries a seed-<our id> label; reruns update instead of duplicating.
// - MongoDB stays the authority for dates and history (Jira cannot backdate); this only links.
import type { Issue, Milestone, Project } from "../src/lib/types";
import { closeDb, ensureCompany, getDb } from "../src/lib/data/store";
import { company } from "../src/lib/data/seed";

const BASE = process.env.JIRA_BASE_URL!;
const AUTH = "Basic " + Buffer.from(`${process.env.JIRA_EMAIL}:${process.env.JIRA_API_TOKEN}`).toString("base64");
const TEMPLATE = "com.pyxis.greenhopper.jira:gh-simplified-agility-scrum"; // team-managed Scrum

async function jira<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    let r: Response;
    try {
      r = await fetch(BASE + path, {
        method,
        headers: { Authorization: AUTH, Accept: "application/json", "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      // Network blip: retry with backoff (reruns are safe anyway).
      if (attempt < 4) {
        await new Promise((res) => setTimeout(res, 1500 * (attempt + 1)));
        continue;
      }
      throw e;
    }
    if (r.status === 429 && attempt < 5) {
      await new Promise((res) => setTimeout(res, 1000 * Number(r.headers.get("retry-after") ?? 2)));
      continue;
    }
    const text = await r.text();
    if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${text.slice(0, 400)}`);
    return (text ? JSON.parse(text) : {}) as T;
  }
}

const adf = (lines: string[]) => ({
  type: "doc",
  version: 1,
  content: lines.map((t) => ({ type: "paragraph", content: [{ type: "text", text: t }] })),
});
const browse = (key: string) => `${BASE}/browse/${key}`;
const priorityName: Record<Issue["priority"], string> = { Critical: "Highest", High: "High", Medium: "Medium", Low: "Low" };
const personName = (id: string) => company.people.find((p) => p.id === id)?.name ?? id;

async function ensureProject(p: Project, leadAccountId: string) {
  try {
    await jira("GET", `/rest/api/3/project/${p.key}`);
    console.log(`  project ${p.key} exists`);
  } catch {
    await jira("POST", "/rest/api/3/project", {
      key: p.key,
      name: `Aurora ${p.name}`,
      projectTypeKey: "software",
      projectTemplateKey: TEMPLATE,
      leadAccountId,
      assigneeType: "UNASSIGNED",
      description: `Fictional demo project for PodPilot. Client: ${p.client} (${p.industry}).`,
    });
    console.log(`  project ${p.key} created`);
  }
}

/** Issue type ids and the story-points field for this project. */
async function projectMeta(key: string) {
  const types = await jira<{ issueTypes?: { id: string; name: string }[]; values?: { id: string; name: string }[] }>(
    "GET",
    `/rest/api/3/issue/createmeta/${key}/issuetypes`,
  );
  const list = types.issueTypes ?? types.values ?? [];
  const id = (name: string) => list.find((t) => t.name === name)?.id;
  const storyId = id("Story")!;
  const fields = await jira<{ fields?: { fieldId: string; name: string }[]; values?: { fieldId: string; name: string }[] }>(
    "GET",
    `/rest/api/3/issue/createmeta/${key}/issuetypes/${storyId}`,
  );
  const fl = fields.fields ?? fields.values ?? [];
  const points = fl.find((f) => /story point/i.test(f.name))?.fieldId;
  return { epic: id("Epic")!, story: storyId, task: id("Task")!, pointsField: points, hasPriority: fl.some((f) => f.fieldId === "priority"), hasDue: fl.some((f) => f.fieldId === "duedate") };
}

/** Existing seeded issues in a project, by seed label. */
async function existing(key: string) {
  const out = new Map<string, { key: string; status: string; summary: string; labels: string[] }>();
  let token: string | undefined;
  do {
    const page = await jira<{ issues: { key: string; fields: { labels: string[]; status: { name: string }; summary: string } }[]; nextPageToken?: string }>(
      "POST",
      "/rest/api/3/search/jql",
      { jql: `project = ${key} AND labels in (podpilot-seed)`, fields: ["labels", "status", "summary"], maxResults: 100, nextPageToken: token },
    );
    for (const i of page.issues) {
      const seed = i.fields.labels.find((l) => l.startsWith("seed-"));
      if (seed) out.set(seed.slice(5), { key: i.key, status: i.fields.status.name, summary: i.fields.summary, labels: i.fields.labels });
    }
    token = page.nextPageToken;
  } while (token);
  return out;
}

async function bulkCreate(issueUpdates: unknown[]): Promise<string[]> {
  const keys: string[] = [];
  for (let i = 0; i < issueUpdates.length; i += 50) {
    const res = await jira<{ issues: { key: string }[]; errors: { status: number; elementErrors: unknown }[] }>("POST", "/rest/api/3/issue/bulk", {
      issueUpdates: issueUpdates.slice(i, i + 50),
    });
    if (res.errors?.length) throw new Error("Bulk create errors: " + JSON.stringify(res.errors).slice(0, 600));
    keys.push(...res.issues.map((x) => x.key));
  }
  return keys;
}

const targetStatus = (i: Issue) => (i.status === "Done" ? "Done" : i.status === "In Progress" ? "In Progress" : "To Do");

async function moveTo(key: string, want: string) {
  const { transitions } = await jira<{ transitions: { id: string; to: { name: string } }[] }>("GET", `/rest/api/3/issue/${key}/transitions`);
  const t = transitions.find((x) => x.to.name.toLowerCase() === want.toLowerCase());
  if (!t) throw new Error(`${key}: no transition to "${want}" (have ${transitions.map((x) => x.to.name).join(", ")})`);
  await jira("POST", `/rest/api/3/issue/${key}/transitions`, { transition: { id: t.id } });
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  }));
}

async function seedProject(p: Project, leadAccountId: string) {
  console.log(`\n${p.name} (${p.key})`);
  await ensureProject(p, leadAccountId);
  const meta = await projectMeta(p.key);
  if (!meta.pointsField) console.log("  note: no story-points field on this project; points go in a label");
  const have = await existing(p.key);

  const milestones = company.milestones.filter((m) => m.projectId === p.id);
  const epicKeys = new Map<string, string>();
  const newEpics = milestones.filter((m) => !have.has(m.id));
  const createdEpics = await bulkCreate(
    newEpics.map((m) => ({
      fields: {
        project: { key: p.key },
        issuetype: { id: meta.epic },
        summary: m.name,
        description: adf([`Milestone ${m.id}: ${m.startDate} to ${m.dueDate}.`, "Fictional demo data (PodPilot)."]),
        labels: ["podpilot-seed", `seed-${m.id}`],
        ...(meta.hasDue ? { duedate: m.dueDate } : {}),
      },
    })),
  );
  newEpics.forEach((m, i) => epicKeys.set(m.id, createdEpics[i]));
  for (const m of milestones) if (have.has(m.id)) epicKeys.set(m.id, have.get(m.id)!.key);

  const issues = company.issues.filter((i) => i.projectId === p.id);
  const fresh = issues.filter((i) => !have.has(i.id));
  const created = await bulkCreate(
    fresh.map((i) => {
      const labels = ["podpilot-seed", `seed-${i.id}`, `person-${i.assigneeId}`];
      if (i.type !== "Story") labels.push(i.type.toLowerCase());
      if (i.status === "Blocked") labels.push("blocked");
      if (!meta.pointsField) labels.push(`pts-${i.points}`);
      return {
        fields: {
          project: { key: p.key },
          issuetype: { id: i.type === "Story" ? meta.story : meta.task },
          summary: i.title,
          description: adf([
            `Assignee (demo person): ${personName(i.assigneeId)} (${i.assigneeId}).`,
            `PodPilot id ${i.id}; milestone ${i.milestoneId}. Fictional demo data.`,
          ]),
          labels,
          parent: { key: epicKeys.get(i.milestoneId) },
          ...(meta.pointsField ? { [meta.pointsField]: i.points } : {}),
          ...(meta.hasPriority ? { priority: { name: priorityName[i.priority] } } : {}),
          ...(meta.hasDue && i.dueDate ? { duedate: i.dueDate } : {}),
        },
      };
    }),
  );
  const keyOf = new Map<string, { key: string; status: string }>([...have].map(([k, v]) => [k, { key: v.key, status: v.status }]));
  fresh.forEach((i, n) => keyOf.set(i.id, { key: created[n], status: "To Do" }));
  console.log(`  epics: ${newEpics.length} created, ${milestones.length - newEpics.length} existing`);
  console.log(`  issues: ${fresh.length} created, ${issues.length - fresh.length} existing`);

  // Keep existing issues in line with the data (titles and labels change when the seed evolves).
  const drifted = issues.filter((i) => have.has(i.id) && have.get(i.id)!.summary !== i.title);
  await pool(drifted, 4, async (i) => {
    const labels = ["podpilot-seed", `seed-${i.id}`, `person-${i.assigneeId}`, ...(i.type !== "Story" ? [i.type.toLowerCase()] : []), ...(i.status === "Blocked" ? ["blocked"] : [])];
    await jira("PUT", `/rest/api/3/issue/${have.get(i.id)!.key}`, { fields: { summary: i.title, labels, ...(meta.pointsField ? { [meta.pointsField]: i.points } : {}) } });
  });
  if (drifted.length) console.log(`  updated ${drifted.length} existing issues to match the data`);

  // Bring statuses in line (To Do → In Progress → Done).
  const moves = issues.filter((i) => keyOf.get(i.id)!.status.toLowerCase() !== targetStatus(i).toLowerCase());
  await pool(moves, 4, async (i) => moveTo(keyOf.get(i.id)!.key, targetStatus(i)));
  const doneEpics = milestones.filter((m) => issues.filter((i) => i.milestoneId === m.id).every((i) => i.status === "Done"));
  await pool(doneEpics.filter((m) => have.get(m.id)?.status !== "Done"), 4, (m) => moveTo(epicKeys.get(m.id)!, "Done"));
  console.log(`  status changes: ${moves.length} issues, ${doneEpics.length} epics done`);

  // Link back in MongoDB.
  const db = await getDb();
  // Link to the project's board by id: ".../boards" without an id shows "board not found" for some users.
  const boards = await jira<{ values: { id: number }[] }>("GET", `/rest/agile/1.0/board?projectKeyOrId=${p.key}`).catch(() => ({ values: [] }));
  const boardUrl = boards.values[0] ? `${BASE}/jira/software/projects/${p.key}/boards/${boards.values[0].id}` : `${BASE}/browse/${p.key}`;
  await db.collection<Project>("projects").updateOne({ id: p.id }, { $set: { jira: { key: p.key, url: boardUrl } } });
  await db.collection<Milestone>("milestones").bulkWrite(
    milestones.map((m) => ({ updateOne: { filter: { id: m.id }, update: { $set: { jira: { key: epicKeys.get(m.id)!, url: browse(epicKeys.get(m.id)!) } } } } })),
  );
  await db.collection<Issue>("issues").bulkWrite(
    issues.map((i) => ({ updateOne: { filter: { id: i.id }, update: { $set: { jira: { key: keyOf.get(i.id)!.key, url: browse(keyOf.get(i.id)!.key) } } } } })),
  );
  console.log("  linked in MongoDB");
}

(async () => {
  const data = await ensureCompany();
  if (data.source !== "mongodb") throw new Error(`Company not loaded from MongoDB (${data.note}). Run npm run seed:mongo first.`);
  const me = await jira<{ accountId: string; displayName: string }>("GET", "/rest/api/3/myself");
  console.log(`Jira: ${BASE} as ${me.displayName}`);
  const only = process.argv.slice(2);
  for (const p of company.projects.filter((x) => !only.length || only.includes(x.id))) await seedProject(p, me.accountId);
  await closeDb();
})().catch(async (e) => {
  console.error(e instanceof Error ? e.message : e);
  await closeDb();
  process.exit(1);
});
