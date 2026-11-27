// Deletes Jira tasks that PodPilot created from approvals (label "podpilot-action").
//   npm run jira:cleanup                 list them (dry run)
//   npm run jira:cleanup -- --delete     delete them
//   npm run jira:cleanup -- --delete ATL-29 ATL-31   delete only these keys
const base = process.env.JIRA_BASE_URL!;
const auth = "Basic " + Buffer.from(`${process.env.JIRA_EMAIL}:${process.env.JIRA_API_TOKEN}`).toString("base64");
const headers = { Authorization: auth, Accept: "application/json", "Content-Type": "application/json" };

(async () => {
  const args = process.argv.slice(2);
  const del = args.includes("--delete");
  const only = args.filter((a) => /^[A-Z]+-\d+$/.test(a));
  const r = await fetch(`${base}/rest/api/3/search/jql`, { method: "POST", headers, body: JSON.stringify({ jql: "labels = podpilot-action ORDER BY created DESC", fields: ["summary", "labels"], maxResults: 100 }) });
  const { issues } = (await r.json()) as { issues: { key: string; fields: { summary: string } }[] };
  const targets = issues.filter((i) => !only.length || only.includes(i.key));
  for (const i of targets) {
    if (del) {
      const d = await fetch(`${base}/rest/api/3/issue/${i.key}`, { method: "DELETE", headers });
      console.log(`${d.ok ? "deleted" : `FAILED ${d.status}`}  ${i.key}  ${i.fields.summary}`);
    } else console.log(`${i.key}  ${i.fields.summary}`);
  }
  if (!targets.length) console.log("No PodPilot action tasks found.");
  if (!del && targets.length) console.log("\nDry run. Add --delete to remove them.");
})();

export {};
