// Read-only: summarise what is in each seeded Jira project (counts by status, a sample issue).
const base = process.env.JIRA_BASE_URL!;
const auth = "Basic " + Buffer.from(`${process.env.JIRA_EMAIL}:${process.env.JIRA_API_TOKEN}`).toString("base64");
const post = (path: string, body: unknown) =>
  fetch(base + path, { method: "POST", headers: { Authorization: auth, Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
(async () => {
  for (const key of process.argv.slice(2)) {
    const res = await post("/rest/api/3/search/jql", { jql: `project = ${key} ORDER BY key`, fields: ["status", "issuetype", "labels", "parent", "priority", "customfield_10016", "duedate", "summary"], maxResults: 100 });
    const by: Record<string, number> = {};
    for (const i of res.issues) by[`${i.fields.issuetype.name}/${i.fields.status.name}`] = (by[`${i.fields.issuetype.name}/${i.fields.status.name}`] ?? 0) + 1;
    console.log(key, res.issues.length, "issues", by);
    const s = res.issues.find((i: { fields: { issuetype: { name: string } } }) => i.fields.issuetype.name !== "Epic");
    if (s) console.log("  sample:", s.key, "|", s.fields.summary, "| points", s.fields.customfield_10016, "| parent", s.fields.parent?.key, "| priority", s.fields.priority?.name, "| labels", s.fields.labels.join(","));
  }
})();

export {};
