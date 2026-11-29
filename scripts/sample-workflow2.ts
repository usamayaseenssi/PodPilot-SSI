// End-to-end dry run of the meeting-to-Jira chain (no Jira writes): extract, size impact, plan,
// assign.  npx tsx scripts/test-workflow2.ts
import { company } from "../src/lib/data/seed";
import { ruleBasedExtract } from "../src/lib/agents/decisionExtractor";
import { planSubtasks } from "../src/lib/agents/planner";
import { assignSubtask } from "../src/lib/agents/assignment";
import { impactOf, hoursToPoints, leadOf } from "../src/lib/meetings";

(async () => {
  for (const note of company.meetingNotes.filter((n) => n.id.startsWith("MTG-") && ["phoenix", "atlas", "lyra", "nova", "kite"].includes(n.projectId))) {
    if (!["MTG-phoenix-12", "MTG-atlas-09", "MTG-lyra-04", "MTG-kite-02"].includes(note.id)) continue;
    console.log(`\n=== ${note.id} (${note.projectId}, lead ${company.people.find((p) => p.id === leadOf(note.projectId))?.name}) ===`);
    const items = ruleBasedExtract(note.projectId, note.text);
    for (const item of items) {
      console.log(`\n[${item.type}] ${item.summary}`);
      if (item.type === "feature" || item.type === "change" || item.type === "rework") {
        const points = hoursToPoints(item.mostLikelyHours, note.projectId);
        const impact = impactOf(note.projectId, points);
        console.log(`  +${points} pts  P50 ${impact.before.p50}->${impact.after.p50}  P85 ${impact.before.p85}->${impact.after.p85}`);
        const { subtasks, source } = await planSubtasks(item, note.projectId);
        console.log(`  ${subtasks.length} subtask(s) via ${source}`);
        for (const st of subtasks) {
          const assigned = await assignSubtask(st, note.projectId);
          console.log(`    - ${assigned.title} [${assigned.skill}] ${assigned.hoursP50}-${assigned.hoursP85}h -> ${assigned.personId ? company.people.find((p) => p.id === assigned.personId)?.name : "UNASSIGNED"} (${assigned.start}..${assigned.finishP85}) via ${assigned.source}`);
          console.log(`      reason: ${assigned.reason}`);
        }
      } else if (item.type === "date") {
        console.log(`  linked milestone: ${note.projectId}`);
      } else {
        console.log(`  (decision only, logged)`);
      }
    }
  }
})();
