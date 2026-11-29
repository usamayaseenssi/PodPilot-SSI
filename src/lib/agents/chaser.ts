// Chaser ⇄ Persona: the agents interview the team.
// The Chaser picks the owners of stale or blocked work and asks them directly (comms.ask_person).
// A Persona agent answers as that fictional employee, from their records plus what only they know
// (privateContext). What the interview reveals becomes evidence of type "conversation".
// Caps: 3 interviews per run, 2 turns each.
import { company } from "../data/seed";
import { complete } from "../llm";
import { allocationPct, scopedProjects } from "../metrics";
import type { Conversation, Finding, Person } from "../types";
import type { RunContext } from "./context";

const C = "Chaser Agent";
const P = "Persona Agent";
const MAX_INTERVIEWS = 3;
const STALE_DAYS = 7;
const daysSince = (iso: string) => Math.round((Date.parse(company.today) - Date.parse(iso)) / 86_400_000);
const BLOCK_WORDS = /block|waiting|stuck|leave|holiday|haven'?t|won'?t|not in|need|out \d|only one/i;
const ALL_CLEAR = /nothing block|no block|not blocked|nothing to add|all good|on track/i;
/** An answer reveals something only if it signals a blocker and is not an "all clear". */
const reveals = (s: string) => BLOCK_WORDS.test(s) && !ALL_CLEAR.test(s);

interface Target {
  person: Person;
  projectId: string;
  issueId?: string;
  about: string;
  question: string;
}

/** Who to interview: stale in-progress work first, then overdue dependencies, then heavy over-booking. */
function pickTargets(projectIds: string[]): Target[] {
  const out: Target[] = [];
  const seen = new Set<string>();
  const add = (t: Target) => {
    if (seen.has(t.person.id) || out.length >= MAX_INTERVIEWS) return;
    seen.add(t.person.id);
    out.push(t);
  };
  const person = (id: string) => company.people.find((p) => p.id === id);
  const open = company.issues.filter((i) => projectIds.includes(i.projectId) && i.status !== "Done");

  for (const i of open.filter((x) => x.status === "In Progress" && x.startedAt && daysSince(x.startedAt) > STALE_DAYS).sort((a, b) => a.startedAt!.localeCompare(b.startedAt!))) {
    const p = person(i.assigneeId);
    if (p) add({ person: p, projectId: i.projectId, issueId: i.id, about: `${i.id} "${i.title}" in progress for ${daysSince(i.startedAt!)} days`, question: `Hi ${p.name.split(" ")[0]}, ${i.id} "${i.title}" has been in progress for ${daysSince(i.startedAt!)} days with no update. What's holding it up?` });
  }
  for (const i of open.filter((x) => x.type === "Dependency" && x.dueDate && x.dueDate < company.today).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))) {
    const p = person(i.assigneeId);
    if (p) add({ person: p, projectId: i.projectId, issueId: i.id, about: `${i.id} "${i.title}" overdue`, question: `Hi ${p.name.split(" ")[0]}, ${i.id} "${i.title}" was due ${daysSince(i.dueDate!)} days ago. Do we know when it will arrive?` });
  }
  const inScope = new Set(company.allocations.filter((a) => projectIds.includes(a.projectId)).map((a) => a.personId));
  for (const id of [...inScope].filter((x) => allocationPct(x) >= 130)) {
    const p = person(id);
    const projectId = company.allocations.find((a) => a.personId === id && projectIds.includes(a.projectId))!.projectId;
    if (p) add({ person: p, projectId, about: `${p.name} booked at ${allocationPct(id)}%`, question: `Hi ${p.name.split(" ")[0]}, you're booked at ${allocationPct(id)}% across projects. Is anything slipping that we can't see in Jira?` });
  }
  return out;
}

/** The Persona agent: answers as the employee (model when live, their private context otherwise). */
async function personaAnswer(ctx: RunContext, t: Target, question: string, turn: number): Promise<string> {
  const known = t.person.privateContext;
  if (ctx.live) {
    try {
      const myWork = company.issues.filter((i) => i.assigneeId === t.person.id && i.status !== "Done").map((i) => `${i.id} ${i.title} (${i.status})`).slice(0, 6);
      const out = await complete(
        `You are ${t.person.name}, ${t.person.role} at Aurora Tech Partners (a fictional company). A delivery assistant is messaging you. Reply like a busy colleague on chat: one or two short sentences, plain, sometimes vague. ${known ? `Things only you know: ${known}` : "Nothing is blocking you; things are just slow."} Your open work: ${myWork.join("; ") || "none"}.`,
        question,
        500,
        "fast",
      );
      if (out.text.trim()) return out.text.trim();
    } catch {
      /* fall through to the recorded context */
    }
  }
  if (!known) return turn === 0 ? "It's moving, just slower than I'd like. Nothing blocking." : "No, nothing to add.";
  const sentences = known.split(/(?<=[.!?])\s+/);
  return turn === 0 ? sentences[0] : sentences.slice(1).join(" ") || "That's it, really.";
}

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const sentencesOf = (t: string) => t.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);

/** The two replies as one quote, without the sentences the second reply only repeats. */
function joinAnswers(a1: string, a2: string): string {
  const said = norm(a1);
  const fresh = sentencesOf(a2).filter((x) => !said.includes(norm(x)));
  return [a1, ...fresh].join(" ");
}

/** Shorten at a sentence (or word) boundary, never mid-word. */
function clip(t: string, max: number): string {
  if (t.length <= max) return t;
  let out = "";
  for (const x of sentencesOf(t)) {
    if ((out + " " + x).trim().length > max - 1) break;
    out = (out + " " + x).trim();
  }
  return out ? `${out}…` : `${t.slice(0, t.lastIndexOf(" ", max - 1))}…`;
}

export async function runChaser(ctx: RunContext, nextId: () => string): Promise<Finding[]> {
  const ids = scopedProjects(ctx.scope).map((p) => p.id);
  const targets = pickTargets(ids);
  ctx.emit(C, "start", targets.length ? `Interviewing ${targets.length} people about stale or blocked work (max ${MAX_INTERVIEWS}, 2 turns each).` : "No stale or blocked work to chase.");
  const findings: Finding[] = [];
  company.conversations = company.conversations ?? [];

  for (const [n, t] of targets.entries()) {
    const conv: Conversation = { id: `CONV-${t.person.id}-${n + 1}`, personId: t.person.id, projectId: t.projectId, about: t.about, turns: [] };
    ctx.toolCalls++;
    ctx.emit(C, "tool_call", `comms.ask_person(${JSON.stringify({ personId: t.person.id })})`);
    ctx.emit(C, "message", `To ${t.person.name}: ${t.question}`, { conversationId: conv.id });
    conv.turns.push({ from: "Chaser", text: t.question });
    const a1 = await personaAnswer(ctx, t, t.question, 0);
    ctx.emit(P, "message", `${t.person.name}: ${a1}`, { conversationId: conv.id });
    conv.turns.push({ from: "Persona", text: a1 });
    let answer = a1;
    if (reveals(a1)) {
      const follow = "Thanks. What would unblock it, and is there anything else we should know?";
      ctx.emit(C, "message", `To ${t.person.name}: ${follow}`, { conversationId: conv.id });
      conv.turns.push({ from: "Chaser", text: follow });
      const a2 = await personaAnswer(ctx, t, follow, 1);
      ctx.emit(P, "message", `${t.person.name}: ${a2}`, { conversationId: conv.id });
      conv.turns.push({ from: "Persona", text: a2 });
      answer = joinAnswers(a1, a2);
    }
    const revealed = reveals(a1);
    if (revealed) conv.revealed = answer;
    company.conversations.push(conv);
    if (revealed) {
      const project = company.projects.find((p) => p.id === t.projectId)!;
      const quote = clip(answer, 220);
      findings.push({
        id: nextId(),
        agent: C,
        projectId: t.projectId,
        claim: `${project.name}: ${t.person.name} says "${quote}"`,
        severity: /leave|holiday|out \d/i.test(answer) ? "high" : "medium",
        evidence: [conv.id, ...(t.issueId ? [t.issueId] : [])],
      });
      ctx.emit(C, "finding", `${t.person.name} revealed a blocker that is in no system.`, findings[findings.length - 1]);
    }
  }
  ctx.emit(C, "done", `${targets.length} interviews, ${findings.length} hidden blocker(s) found.`);
  return findings;
}
