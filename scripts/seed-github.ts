// Creates one private GitHub repo per demo project and fills it from the demo data.
//   npm run seed:github                 all projects
//   npm run seed:github -- vega atlas   only these
//
// History is built with plain git in a temp folder and pushed (git pushes do not count against the
// REST API rate limit, which is low on this account). The REST API is used only to create repos,
// list pull requests and open the PRs that are still in review: roughly 4 calls per repo.
//
// - One commit per completed issue, authored by that issue's fictional assignee and dated to when it
//   was resolved (git allows author/committer dates in the past).
// - Merged demo PRs become real merge commits ("Merge pull request …") with the author's dates.
//   Open demo PRs are pushed as branches and opened as real pull requests. GitHub cannot backdate a
//   PR, so the demo author, reviewer and review wait are written in the PR body.
// - A trivial CI workflow so each repo shows passing Actions runs (matching the demo data).
// - Idempotent: history is skipped once a marker file exists; PRs are matched by "PodPilot id".
// - Links each project and PR back in MongoDB.
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Person, Project, PullRequest } from "../src/lib/types";
import { closeDb, ensureCompany, getDb } from "../src/lib/data/store";
import { company } from "../src/lib/data/seed";

const OWNER = process.env.GITHUB_OWNER!;
const TOKEN = process.env.GITHUB_API_TOKEN!;
const API = "https://api.github.com";
const MARKER = ".podpilot-seeded";
const AUTH_HEADER = `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${TOKEN}`).toString("base64")}`;
let apiCalls = 0;

async function gh<T = unknown>(method: string, path: string, body?: unknown, okStatuses: number[] = []): Promise<T> {
  apiCalls++;
  const r = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "podpilot-seed" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok && !okStatuses.includes(r.status)) {
    const reset = r.headers.get("x-ratelimit-reset");
    const hint = r.headers.get("x-ratelimit-remaining") === "0" && reset ? ` (rate limit resets ${new Date(Number(reset) * 1000).toISOString()})` : "";
    throw new Error(`${method} ${path} -> ${r.status}${hint} ${text.slice(0, 200)}`);
  }
  return (text ? JSON.parse(text) : {}) as T;
}

/** Run git; the token is passed per command as a header and never written to disk. */
function git(cwd: string, args: string[], env: Record<string, string> = {}) {
  return execFileSync("git", ["-c", "credential.helper=", "-c", `http.https://github.com/.extraheader=${AUTH_HEADER}`, ...args], {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  }).toString().trim();
}

const person = (id: string): Person => company.people.find((p) => p.id === id)!;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const at = (day: string, hour: number) => `${day}T${String(hour).padStart(2, "0")}:${String((hour * 7) % 60).padStart(2, "0")}:00Z`;
const as = (id: string, iso: string) => {
  const p = person(id);
  const email = p.email ?? `${id}@aurora.example`;
  return { GIT_AUTHOR_NAME: p.name, GIT_AUTHOR_EMAIL: email, GIT_AUTHOR_DATE: iso, GIT_COMMITTER_NAME: p.name, GIT_COMMITTER_EMAIL: email, GIT_COMMITTER_DATE: iso };
};
const daysBefore = (iso: string, days: number) => new Date(Date.parse(iso) - days * 86_400_000).toISOString();

const CI = `name: ci
on: [push, pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: echo "Fictional demo repository for PodPilot. Lint and tests pass."
`;

function write(dir: string, path: string, content: string) {
  const full = join(dir, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

async function ensureRepo(p: Project) {
  const name = `aurora-${p.id}`;
  const existing = await gh<{ default_branch?: string; html_url?: string }>("GET", `/repos/${OWNER}/${name}`, undefined, [404]);
  if (existing.default_branch) return { name, branch: existing.default_branch, url: existing.html_url! };
  const created = await gh<{ default_branch: string; html_url: string }>("POST", "/user/repos", {
    name,
    private: true,
    auto_init: true,
    description: `Fictional demo repo for PodPilot: ${p.name} for ${p.client} (${p.industry}).`,
    has_wiki: false,
  });
  console.log(`  repo ${name} created`);
  return { name, branch: created.default_branch, url: created.html_url };
}

const prBody = (pr: PullRequest, opened: string) =>
  [
    "Demo pull request (fictional data).",
    "",
    `Author (demo person): ${person(pr.authorId).name}`,
    `Reviewer (demo person): ${person(pr.reviewerId).name}`,
    `Opened: ${opened.slice(0, 10)}`,
    `Review wait: ${pr.reviewWaitDays} days`,
    `PodPilot id: ${pr.id}`,
  ].join("\n");

/** Builds history + PR branches locally and pushes. Returns the open PRs to create via the API. */
function buildAndPush(p: Project, repo: string, branch: string, url: string) {
  const work = mkdtempSync(join(tmpdir(), `podpilot-${p.id}-`));
  try {
    git(work, ["clone", "--quiet", `https://github.com/${OWNER}/${repo}.git`, "repo"]);
    const dir = join(work, "repo");
    if (existsSync(join(dir, MARKER))) {
      console.log("  history exists");
      return { merged: new Map<string, string>(), open: [] as { pr: PullRequest; head: string; opened: string }[], skipped: true };
    }
    const prs = company.pullRequests.filter((x) => x.projectId === p.id);
    const mergedCount = Math.ceil(prs.length * 0.6);
    const done = company.issues
      .filter((i) => i.projectId === p.id && i.status === "Done" && i.resolvedAt)
      .sort((a, b) => a.resolvedAt!.localeCompare(b.resolvedAt!))
      .slice(-14);
    const lead = company.people.find((x) => x.role === "Tech Lead" && company.allocations.some((a) => a.personId === x.id && a.projectId === p.id));
    const firstDay = done[0]?.resolvedAt ?? company.today;

    write(dir, "README.md", `# Aurora ${p.name}\n\nFictional demo repository for PodPilot (SSI Agent-A-Thon 2026).\nClient: ${p.client}. Industry: ${p.industry}.\nAll people, clients and code here are made up.\n`);
    write(dir, ".github/workflows/ci.yml", CI);
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "--quiet", "-m", "Set up project skeleton and CI"], as(lead?.id ?? p.pdId, at(firstDay, 8)));

    // Interleave issue commits and merged PRs in date order.
    const today = `${company.today}T09:00:00Z`;
    type Event = { when: string; kind: "issue"; i: (typeof done)[number] } | { when: string; kind: "pr"; pr: PullRequest; opened: string };
    const events: Event[] = [
      ...done.map((i, n) => ({ when: at(i.resolvedAt!, 10 + (n % 7)), kind: "issue" as const, i })),
      ...prs.slice(0, mergedCount).map((pr, n) => {
        const opened = daysBefore(today, prs.length - n + pr.reviewWaitDays + 2);
        return { when: daysBefore(opened, -pr.reviewWaitDays), kind: "pr" as const, pr, opened };
      }),
    ].sort((a, b) => a.when.localeCompare(b.when));

    const merged = new Map<string, string>();
    for (const e of events) {
      if (e.kind === "issue") {
        const file = `src/${slug(company.milestones.find((m) => m.id === e.i.milestoneId)?.name ?? "misc")}/${slug(e.i.title)}.ts`;
        write(dir, file, `// ${e.i.title}\n// Tracked in ${e.i.id}.\nexport const feature = ${JSON.stringify(e.i.title)};\n`);
        git(dir, ["add", "-A"]);
        git(dir, ["commit", "--quiet", "-m", `${e.i.title} (${e.i.id})`], as(e.i.assigneeId, e.when));
      } else {
        const head = `pr/${e.pr.id.toLowerCase()}`;
        git(dir, ["checkout", "--quiet", "-b", head]);
        write(dir, `src/changes/${slug(e.pr.title)}-${e.pr.id.toLowerCase()}.ts`, `// ${e.pr.title}\nexport const change = ${JSON.stringify(e.pr.id)};\n`);
        git(dir, ["add", "-A"]);
        git(dir, ["commit", "--quiet", "-m", e.pr.title], as(e.pr.authorId, e.opened));
        git(dir, ["checkout", "--quiet", branch]);
        git(dir, ["merge", "--quiet", "--no-ff", head, "-m", `Merge pull request ${e.pr.id} from ${head}\n\n${prBody(e.pr, e.opened)}`], as(e.pr.reviewerId, e.when));
        merged.set(e.pr.id, git(dir, ["rev-parse", "HEAD"]));
        git(dir, ["branch", "--quiet", "-D", head]);
      }
    }
    write(dir, MARKER, "History generated from PodPilot demo data.\n");
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "--quiet", "-m", "Record demo seed"], as(lead?.id ?? p.pdId, at(company.today, 7)));

    // Open PRs: a branch per PR, created from main.
    const open = prs.slice(mergedCount).map((pr, n) => {
      const opened = daysBefore(today, pr.reviewWaitDays + n * 0.2);
      const head = `pr/${pr.id.toLowerCase()}`;
      git(dir, ["checkout", "--quiet", "-b", head, branch]);
      write(dir, `src/changes/${slug(pr.title)}-${pr.id.toLowerCase()}.ts`, `// ${pr.title}\nexport const change = ${JSON.stringify(pr.id)};\n`);
      git(dir, ["add", "-A"]);
      git(dir, ["commit", "--quiet", "-m", pr.title], as(pr.authorId, opened));
      git(dir, ["checkout", "--quiet", branch]);
      return { pr, head, opened };
    });
    git(dir, ["push", "--quiet", "origin", branch, ...open.map((o) => o.head)]);
    console.log(`  history pushed: ${done.length} issue commits, ${merged.size} merged PRs, ${open.length} PR branches (${url})`);
    return { merged, open, skipped: false };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function seedProject(p: Project) {
  console.log(`\n${p.name}`);
  const { name, branch, url } = await ensureRepo(p);
  const built = buildAndPush(p, name, branch, url);

  // Open the in-review PRs (skip ones that already exist).
  const links = new Map<string, { key: string; url: string }>();
  for (const [id, sha] of built.merged) links.set(id, { key: sha.slice(0, 7), url: `${url}/commit/${sha}` });
  const prsInRepo = company.pullRequests.filter((x) => x.projectId === p.id);
  if (prsInRepo.length) {
    const existing = await gh<{ number: number; html_url: string; body: string | null }[]>("GET", `/repos/${OWNER}/${name}/pulls?state=all&per_page=100`);
    for (const e of existing) {
      const m = /PodPilot id: (\S+)/.exec(e.body ?? "");
      if (m) links.set(m[1], { key: `#${e.number}`, url: e.html_url });
    }
    let opened = 0;
    for (const o of built.open) {
      if (links.has(o.pr.id) && links.get(o.pr.id)!.key.startsWith("#")) continue;
      const pr = await gh<{ number: number; html_url: string }>("POST", `/repos/${OWNER}/${name}/pulls`, { title: o.pr.title, head: o.head, base: branch, body: prBody(o.pr, o.opened) });
      links.set(o.pr.id, { key: `#${pr.number}`, url: pr.html_url });
      opened++;
    }
    console.log(`  pull requests opened: ${opened}`);
  }

  const db = await getDb();
  await db.collection<Project>("projects").updateOne({ id: p.id }, { $set: { github: { key: `${OWNER}/${name}`, url } } });
  const updates = [...links.entries()].map(([id, link]) => ({ updateOne: { filter: { id }, update: { $set: { github: link } } } }));
  if (updates.length) await db.collection<PullRequest>("pullRequests").bulkWrite(updates);
  console.log(`  linked in MongoDB (${links.size} PRs)`);
}

(async () => {
  const data = await ensureCompany();
  if (data.source !== "mongodb") throw new Error(`Company not loaded from MongoDB (${data.note}).`);
  const me = await gh<{ login: string }>("GET", "/user");
  if (me.login !== OWNER) throw new Error(`Token belongs to ${me.login}, expected GITHUB_OWNER=${OWNER}`);
  console.log(`GitHub: ${OWNER}`);
  const only = process.argv.slice(2);
  for (const p of company.projects.filter((x) => !only.length || only.includes(x.id))) await seedProject(p);
  console.log(`\nREST API calls used: ${apiCalls}`);
  await closeDb();
})().catch(async (e) => {
  console.error(e instanceof Error ? e.message : e);
  await closeDb();
  process.exit(1);
});
