// End-to-end test of workflow 2 (meeting notes -> lead inbox -> Jira), driven through the real route
// handlers, same pattern as test-lending.ts. Jira and the model are both switched off, so the run is
// deterministic (the rule-based extractor/planner) and no real tickets are created:
//   npx tsx --env-file=.env -e "for (const k of ['JIRA_API_TOKEN','JIRA_BASE_URL','JIRA_EMAIL','GEMINI_API_KEY','GROQ_API_KEY','LITELLM_API_KEY']) delete process.env[k]; import(\"./scripts/test-meetings.ts\")"
import { GET, POST, DELETE } from "../src/app/api/meetings/route";
import { POST as ACCEPT } from "../src/app/api/meetings/accept/route";
import { POST as STORY } from "../src/app/api/meetings/story/route";
import { POST as ASSIGN } from "../src/app/api/meetings/assign/route";
import { POST as APPROVE } from "../src/app/api/meetings/approve/route";
import { POST as DISMISS } from "../src/app/api/meetings/dismiss/route";
import { closeDb } from "../src/lib/data/store";
import type { ChangeCard } from "../src/lib/types";

const sid = "abcdef00-" + Math.random().toString(16).slice(2, 14);
const req = (url: string, method = "GET", body?: unknown) =>
  new Request(`http://x${url}`, { method, headers: { cookie: `pp_sid=${sid}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const ok = (label: string, cond: boolean, extra = "") => console.log(`${cond ? "PASS" : "FAIL"}  ${label} ${extra}`);

(async () => {
  // 1. A PD drafts the update from real client meeting notes.
  const notes =
    "Kestrel asked for a store locator page on Storefront v2 before 12 Dec. They also want the order export to include store codes. Agreed that SSO for store staff moves to January.";
  const draft = await POST(req("/api/meetings", "POST", { pdId: "pd-ayesha", projectId: "phoenix", text: notes }));
  const cards = (await draft.json()) as ChangeCard[];
  ok("3 items extracted", draft.status === 200 && cards.length === 3, `(${cards.map((c) => c.type).join(",")})`);
  const feature = cards.find((c) => c.type === "feature")!;
  const decision = cards.find((c) => c.type === "decision")!;
  ok("routed to the project's lead", !!feature.leadId && cards.every((c) => c.leadId === feature.leadId));
  ok("impact computed on the feature", !!feature.impact && feature.impact.pointsAdded > 0);

  // 2. Only that lead can see/act on it.
  const wrongLead = await GET(req(`/api/meetings?leadId=not-the-lead`));
  ok("a different lead sees nothing", (await wrongLead.json()).length === 0);
  const inbox = await GET(req(`/api/meetings?leadId=${feature.leadId}`));
  ok("the right lead sees all 3", (await inbox.json()).length === 3);

  // 3. Lead accepts the decision item: logs it, no planning needed.
  const accDec = await ACCEPT(req("/api/meetings/accept", "POST", { cardId: decision.id, leadId: decision.leadId }));
  const decAfter = await accDec.json();
  ok("decision item just gets logged", decAfter.state === "logged" && !decAfter.subtasks);

  // 4. Lead accepts the feature: Planner + Assignment run.
  const wrongAccept = await ACCEPT(req("/api/meetings/accept", "POST", { cardId: feature.id, leadId: "someone-else" }));
  ok("only the card's lead can accept it", wrongAccept.status === 403);
  const acc = await ACCEPT(req("/api/meetings/accept", "POST", { cardId: feature.id, leadId: feature.leadId }));
  const accepted = (await acc.json()) as ChangeCard;
  ok("feature breaks into sub-tasks with hours", accepted.state === "accepted" && !!accepted.subtasks?.length && accepted.subtasks!.every((s) => s.hoursP50 > 0));
  const unassigned = accepted.subtasks!.find((s) => !s.personId);

  // 5. Approving with an unassigned sub-task is refused (the Critic's hard gate).
  if (unassigned) {
    const blocked = await APPROVE(req("/api/meetings/approve", "POST", { cardId: feature.id, leadId: feature.leadId }));
    ok("approval refused while a sub-task is unassigned", blocked.status === 409);
    const reassign = await ASSIGN(req("/api/meetings/assign", "POST", { cardId: feature.id, leadId: feature.leadId, subtaskId: unassigned.id, personId: "eng-usman" }));
    const reassigned = (await reassign.json()) as ChangeCard;
    ok("lead can manually assign the gap", reassigned.subtasks!.find((s) => s.id === unassigned.id)?.personId === "eng-usman");
  } else ok("(no unassigned sub-task this run; skipping the reassignment check)", true);

  // 6. Approve creates tickets (Jira switched off -> simulated) and the card reaches a terminal state.
  const approved = await APPROVE(req("/api/meetings/approve", "POST", { cardId: feature.id, leadId: feature.leadId }));
  const final = (await approved.json()) as ChangeCard;
  ok("approve creates a ticket per sub-task", approved.status === 200 && final.state === "in_jira" && final.subtasks!.every((s) => !!s.jira?.key));

  // 7. A lead adds their own story directly (no PD involved) and it's ready to approve immediately.
  const story = await STORY(req("/api/meetings/story", "POST", { leadId: feature.leadId, title: "Add a loyalty points banner" }));
  const storyCard = (await story.json()) as ChangeCard;
  ok("lead's own story is accepted straight away", story.status === 200 && storyCard.state === "accepted" && !!storyCard.subtasks?.length);

  // 8. Assign only accepts someone ranked or on the project team (not a made-up id, not a PD).
  const sub0 = storyCard.subtasks![0];
  const bogus = await ASSIGN(req("/api/meetings/assign", "POST", { cardId: storyCard.id, leadId: feature.leadId, subtaskId: sub0.id, personId: "nobody" }));
  const pd = await ASSIGN(req("/api/meetings/assign", "POST", { cardId: storyCard.id, leadId: feature.leadId, subtaskId: sub0.id, personId: "pd-ayesha" }));
  ok("assign rejects an unknown person and a PD", bogus.status === 400 && pd.status === 400);
  ok("every sub-task offers someone to pick", storyCard.subtasks!.every((s) => (s.candidates?.length ?? 0) > 0));

  // 9. The lead can dismiss a card; it can't be acted on afterwards.
  const change = cards.find((c) => c.type === "change")!;
  const dis = await DISMISS(req("/api/meetings/dismiss", "POST", { cardId: change.id, leadId: change.leadId, reason: "Already in the backlog" }));
  const disCard = (await dis.json()) as ChangeCard;
  const afterDis = await ACCEPT(req("/api/meetings/accept", "POST", { cardId: change.id, leadId: change.leadId }));
  ok("lead can dismiss a card, and it stays dismissed", disCard.state === "dismissed" && disCard.dismissReason === "Already in the backlog" && afterDis.status === 409);

  // 10. A date change is checked against the forecast.
  const kite = await POST(req("/api/meetings", "POST", { pdId: "pd-daniel", projectId: "kite", text: "Aurora ops confirmed the approvals workflow release moves to 18 Dec." }));
  const kiteCards = (await kite.json()) as ChangeCard[];
  const dc = kiteCards.find((c) => c.type === "date");
  ok("date change checked against the forecast", !!dc?.newDate && dc.newDate.endsWith("-12-18") && !!dc.dateCheck?.verdict, `(${dc?.dateCheck?.verdict}, P85 ${dc?.dateCheck?.p85})`);
  const fake = await POST(req("/api/meetings", "POST", { pdId: "pd-ayesha", projectId: "kite", text: "Aurora ops confirmed the approvals workflow release moves to 18 Dec." }));
  ok("only the project's PD can draft its update", fake.status === 403);

  // 11. Reset clears this session only.
  await DELETE(req("/api/meetings", "DELETE"));
  const afterReset = await GET(req(`/api/meetings?leadId=${feature.leadId}`));
  ok("reset clears this session's cards", (await afterReset.json()).length === 0);
  await closeDb();
})();
