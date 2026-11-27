// Read-only probe of the Jira site: projects, story-point field, issue types, permissions.
const base = process.env.JIRA_BASE_URL!;
const auth = "Basic " + Buffer.from(`${process.env.JIRA_EMAIL}:${process.env.JIRA_API_TOKEN}`).toString("base64");
const get = (path: string) => fetch(base + path, { headers: { Authorization: auth, Accept: "application/json" } }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
(async () => {
  const me = await get("/rest/api/3/myself");
  console.log("me:", me.body.displayName, "| accountId set:", !!me.body.accountId);
  const projects = await get("/rest/api/3/project/search?expand=description,lead,issueTypes");
  for (const p of projects.body.values) console.log("project:", p.key, p.name, "| style:", p.style, "| type:", p.projectTypeKey, "| issue types:", p.issueTypes?.map((t: { name: string }) => t.name).join(", "));
  const fields = await get("/rest/api/3/field");
  console.log("point fields:", fields.body.filter((f: { name: string }) => /point|estimate/i.test(f.name)).map((f: { id: string; name: string }) => `${f.id}=${f.name}`).join(" | "));
  const perms = await get("/rest/api/3/mypermissions?permissions=ADMINISTER,CREATE_ISSUES,TRANSITION_ISSUES");
  console.log("permissions:", Object.entries(perms.body?.permissions ?? {}).map(([k, v]) => `${k}=${(v as { havePermission: boolean }).havePermission}`).join(" "));
  const tmpl = await get("/rest/api/3/project/type");
  console.log("project types:", tmpl.body?.map?.((t: { key: string }) => t.key).join(", "));
  const users = await get("/rest/api/3/users/search?maxResults=50");
  console.log("human users on site:", users.body?.filter?.((u: { accountType: string; active: boolean }) => u.accountType === "atlassian" && u.active).length);
})();

export {};
