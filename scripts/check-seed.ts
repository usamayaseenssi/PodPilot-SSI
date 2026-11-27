// Asserts every planted demo figure.
//   npm run check:seed   built-in data
//   npm run check:data   the data the app actually serves (MongoDB), plus external-link coverage
import { company } from "../src/lib/data/seed";
import { closeDb, ensureCompany } from "../src/lib/data/store";
import { checkSeed } from "../src/lib/metrics";

(async () => {
  if (process.argv.includes("--mongo")) {
    const data = await ensureCompany();
    console.log(`data: ${data.source}${data.note ? ` (${data.note})` : ""}`);
    if (data.source !== "mongodb") process.exitCode = 1;
    const linked = company.issues.filter((i) => i.jira).length;
    console.log(`Jira links: ${linked}/${company.issues.length} issues, ${company.milestones.filter((m) => m.jira).length}/${company.milestones.length} epics, ${company.projects.filter((p) => p.jira).length}/${company.projects.length} projects`);
    await closeDb();
  }
  const errors = checkSeed();
  // Stories added on top of the spec: each PD's projects show a different kind of problem.
  const { projectIssues } = await import("../src/lib/issues");
  const { delayAnalysis } = await import("../src/lib/delay");
  const { skillCoverage } = await import("../src/lib/skills");
  const has = (pid: string, kind: string, text: string) => projectIssues(pid).some((i) => i.kind === kind && i.title.includes(text));
  if (!has("phoenix", "commitment", "no Jira")) errors.push("Phoenix: SSO promise without Jira work not detected");
  if (!has("lyra", "effort", "ahead of progress")) errors.push("Lyra: effort overrun not detected");
  if (!has("vega", "review", "wait")) errors.push("Vega: review bottleneck not detected");
  if (!has("nova", "status", "Reported Green")) errors.push("Nova: reported Green / actually Red not detected");
  if (skillCoverage("nova").find((c) => c.skill === "react")?.covered !== false) errors.push("Nova: react skill gap not detected");
  if (!delayAnalysis("atlas").options[0]?.title.includes("Sana Javed")) errors.push("Atlas: best recovery option should be borrowing Sana Javed");
  if (projectIssues("orion").some((i) => i.severity === "high" || i.severity === "medium")) errors.push("Orion must stay a clean control project");
  if (projectIssues("kite").some((i) => i.severity === "high" || i.severity === "medium")) errors.push("Kite must stay healthy");
  if (errors.length) {
    console.error("Seed check FAILED:\n" + errors.map((e) => `  - ${e}`).join("\n"));
    process.exit(1);
  }
  console.log("Seed check passed: all demo figures match the spec.");
})();
