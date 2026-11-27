// Developer check: is Jira configured and are project links loaded?
import { company } from "../src/lib/data/seed";
import { closeDb, ensureCompany } from "../src/lib/data/store";
import { jiraConfigured } from "../src/lib/jira";
import { portfolioVelocity } from "../src/lib/charts";
(async () => {
  const d = await ensureCompany();
  console.log("data", d.source, "jiraConfigured", jiraConfigured(), "atlas.jira", JSON.stringify(company.projects.find((p) => p.id === "atlas")?.jira));
  const ids = company.projects.map((p) => p.id);
  console.log("velocity totals", portfolioVelocity(ids).map((w) => w.total).join(","));
  console.log("resolvedAt sample", company.issues.filter((i) => i.resolvedAt).slice(0, 3).map((i) => i.resolvedAt).join(","));
  await closeDb();
})();
