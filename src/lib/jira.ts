// Real Jira Cloud writes for approved actions. Used only after a human approves in the app.
// Idempotent: each action carries an "idem-<key>" label, and an existing issue with that label is
// returned instead of creating a second one (double clicks, retries).
const base = () => process.env.JIRA_BASE_URL;
const auth = () => "Basic " + Buffer.from(`${process.env.JIRA_EMAIL}:${process.env.JIRA_API_TOKEN}`).toString("base64");

export const jiraConfigured = () => Boolean(process.env.JIRA_BASE_URL && process.env.JIRA_EMAIL && process.env.JIRA_API_TOKEN);

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(base() + path, {
    method,
    headers: { Authorization: auth(), Accept: "application/json", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Jira ${r.status}: ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

export interface JiraTicket {
  key: string;
  url: string;
  created: boolean;
}

export async function createJiraTask(opts: { projectKey: string; summary: string; lines: string[]; labels: string[]; idemKey: string }): Promise<JiraTicket> {
  const idem = `idem-${opts.idemKey.replace(/[^a-zA-Z0-9-]/g, "-").slice(0, 60)}`;
  const found = await call<{ issues: { key: string }[] }>("POST", "/rest/api/3/search/jql", { jql: `labels = "${idem}"`, fields: ["key"], maxResults: 1 });
  if (found.issues[0]) return { key: found.issues[0].key, url: `${base()}/browse/${found.issues[0].key}`, created: false };
  const meta = await call<{ issueTypes?: { id: string; name: string }[]; values?: { id: string; name: string }[] }>("GET", `/rest/api/3/issue/createmeta/${opts.projectKey}/issuetypes`);
  const task = (meta.issueTypes ?? meta.values ?? []).find((t) => t.name === "Task");
  const res = await call<{ key: string }>("POST", "/rest/api/3/issue", {
    fields: {
      project: { key: opts.projectKey },
      issuetype: { id: task?.id },
      summary: opts.summary.slice(0, 250),
      labels: ["podpilot-action", idem, ...opts.labels],
      description: { type: "doc", version: 1, content: opts.lines.map((t) => ({ type: "paragraph", content: [{ type: "text", text: t }] })) },
    },
  });
  return { key: res.key, url: `${base()}/browse/${res.key}`, created: true };
}

/** Visitors' approvals during judging land in one separate project, never a client's board. */
export const DEMO_PROJECT_KEY = "PPD";

/** A ticket a visitor's approval creates: always in the demo project, tagged with the client project
 * it is about (summary prefix + `source-<key>` label) so it reads as that project's work. */
export function createVisitorTask(opts: { sourceKey: string; summary: string; lines: string[]; labels: string[]; idemKey: string }): Promise<JiraTicket> {
  return createJiraTask({
    projectKey: DEMO_PROJECT_KEY,
    summary: opts.summary.startsWith(`[${opts.sourceKey}]`) ? opts.summary : `[${opts.sourceKey}] ${opts.summary}`,
    lines: opts.lines,
    labels: [`source-${opts.sourceKey.toLowerCase()}`, ...opts.labels],
    idemKey: opts.idemKey,
  });
}

export interface LiveIssue {
  key: string;
  summary: string;
  status: string;
  labels: string[];
  updated: string;
  url: string;
}

/** Read issues straight from Jira (JQL), newest first. */
export async function searchLive(jql: string, max = 100): Promise<LiveIssue[]> {
  const out: LiveIssue[] = [];
  let token: string | undefined;
  do {
    const page = await call<{ issues: { key: string; fields: { summary: string; status: { name: string }; labels: string[]; updated: string } }[]; nextPageToken?: string }>(
      "POST",
      "/rest/api/3/search/jql",
      { jql, fields: ["summary", "status", "labels", "updated"], maxResults: Math.min(100, max - out.length), nextPageToken: token },
    );
    for (const i of page.issues) out.push({ key: i.key, summary: i.fields.summary, status: i.fields.status.name, labels: i.fields.labels, updated: i.fields.updated, url: `${base()}/browse/${i.key}` });
    token = page.nextPageToken;
  } while (token && out.length < max);
  return out;
}

export async function getIssueLive(key: string): Promise<LiveIssue | null> {
  const r = await searchLive(`key = "${key.replace(/[^A-Z0-9-]/gi, "")}"`, 1);
  return r[0] ?? null;
}
