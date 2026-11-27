// Runs one agent pipeline in the terminal: npm run brief -- PD pd-daniel
import { runBrief } from "../src/lib/agents/orchestrator";
import { closeDb, ensureCompany } from "../src/lib/data/store";

const [, id = "pd-daniel"] = process.argv.slice(2);

(async () => {
  const data = await ensureCompany();
  console.log(`data: ${data.source}${data.note ? ` (${data.note})` : ""}`);
  const r = await runBrief({ role: "PD", id }, (e) => {
    if (e.type !== "tool_call") console.log(`${(e.t / 1000).toFixed(1).padStart(5)}s  ${e.agent.padEnd(28)} ${e.type.padEnd(8)} ${e.message}`);
  });
  console.log("\n--- BRIEF ---\n" + r.brief.join("\n"));
  await closeDb();
})();
