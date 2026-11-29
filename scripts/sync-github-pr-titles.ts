// Keeps the titles of the demo repos' open pull requests in line with the demo data, without touching
// history (merged PRs live in git history and are left as they are). Idempotent; ~2 API calls a repo.
//   npx tsx --env-file=.env scripts/sync-github-pr-titles.ts [--dry]
import { company } from "../src/lib/data/seed";

const OWNER = process.env.GITHUB_OWNER;
const TOKEN = process.env.GITHUB_API_TOKEN;
const dry = process.argv.includes("--dry");

async function gh<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`https://api.github.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "podpilot-seed" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return (await r.json()) as T;
}

(async () => {
  if (!OWNER || !TOKEN) throw new Error("GITHUB_OWNER and GITHUB_API_TOKEN must be set");
  let renamed = 0;
  for (const p of company.projects) {
    const prs = company.pullRequests.filter((x) => x.projectId === p.id);
    if (!prs.length) continue;
    const repo = `aurora-${p.id}`;
    const open = await gh<{ number: number; title: string; body: string | null }[]>("GET", `/repos/${OWNER}/${repo}/pulls?state=open&per_page=100`);
    for (const o of open) {
      const id = /PodPilot id: (\S+)/.exec(o.body ?? "")?.[1];
      const want = prs.find((x) => x.id === id)?.title;
      if (!want || want === o.title) continue;
      console.log(`${repo} #${o.number}: "${o.title}" -> "${want}"${dry ? " (dry run)" : ""}`);
      if (!dry) await gh("PATCH", `/repos/${OWNER}/${repo}/pulls/${o.number}`, { title: want });
      renamed++;
    }
  }
  console.log(`${renamed} pull request${renamed === 1 ? "" : "s"} ${dry ? "would be " : ""}renamed`);
})();
