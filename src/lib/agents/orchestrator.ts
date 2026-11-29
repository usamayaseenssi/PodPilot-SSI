// Orchestrator, built as a LangGraph StateGraph:
//   plan → 6 analysts in parallel (fan-out, then join) → Evidence Critic ⇄ analyst re-check
//   (conditional loop, max 2 rounds) → Risk Correlator → Action Planner (what-if) → Brief Writer.
// Every node emits to the War Room timeline. LLM calls inside nodes go through our own router
// (src/lib/llm.ts, the openai library), so the hackathon's LiteLLM rule holds.
import { company } from "../data/seed";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { applyScenario, describe, parseScenario, PRESETS, type ScenarioOp } from "../curveball";
import { withCompany, workingCopy } from "../data/context";
import { complete, isLive, parseJson } from "../llm";
import { tokensToday } from "../usage";
import { allocationPct, idleCapacity, pdRollup, projectHealth, scopedProjects, whatIfAddPerson } from "../metrics";
import type { Action, AgentEvent, Conversation, Finding, HandoffCard, Risk, Scope, Severity } from "../types";
import { analysts, reviseFinding, runAnalyst } from "./analysts";
import { runChaser } from "./chaser";
import { createContext, pace, type RunContext } from "./context";
import { verify } from "./critic";
import { nDays } from "../dates";

export type PlannedAction = Action & { whatIf?: ReturnType<typeof whatIfAddPerson> };

export interface RunResult {
  scope: Scope;
  mode: "live" | "simulated";
  findings: Finding[];
  rejected: { finding: Finding; reason: string; outcome: "withdrawn" | "corrected" | "dropped" }[];
  risks: Risk[];
  actions: PlannedAction[];
  brief: string[];
  stats: { durationMs: number; toolCalls: number; agents: number };
  /** Set when the run followed a curveball. */
  scenario?: { text: string; changes: string[] };
  /** Interviews the Chaser held during this run. */
  conversations?: Conversation[];
  /** Model tokens used (approximate when runs overlap); 0 in simulated mode. */
  tokens?: number;
}

const SEV: Record<Severity, number> = { low: 0, medium: 1, high: 2, critical: 3 };
const nameOf = (id: string) => company.people.find((p) => p.id === id)?.name ?? id;
const projectOf = (id: string) => company.projects.find((p) => p.id === id)!;

function label(f: Finding): string {
  const m = f.metric;
  if (m?.name === "slipDays") return `${m.value}-day slip`;
  if (m?.name === "allocationPct") return `${nameOf(m.subjectId)} at ${m.value}%`;
  if (m?.name === "effortGapPct") return `effort ${m.value} pts ahead of progress`;
  if (m?.name === "topReviewerSharePct") return "review bottleneck";
  if (f.agent === "Status Auditor") return f.severity === "critical" ? "reported Green, actually Red" : "";
  if (f.agent === "Commitments Analyst") return f.claim.includes("no matching Jira") ? "promise missing from Jira" : "client date at risk";
  if (f.claim.includes("overdue")) return "overdue dependencies";
  if (f.claim.includes("critical bugs")) return "critical bugs open";
  if (f.agent === "Chaser Agent")
    return /weeks of leave|my leave|taking .{0,20}leave/i.test(f.claim) ? "unrecorded leave (interview)" : /holiday/i.test(f.claim) ? "client contact away (interview)" : "hidden blocker (interview)";
  if (/planned hours|effort/i.test(f.claim)) return "effort overrun";
  if (/review/i.test(f.claim)) return "review bottleneck";
  // Never show an agent's name as a risk signal: unlabelled findings stay in the evidence only.
  return "";
}

async function correlate(ctx: RunContext, findings: Finding[]): Promise<Risk[]> {
  const A = "Risk Correlator";
  ctx.emit(A, "start", "Linking findings from different systems into project risks…");
  await pace(ctx.live, 500);
  const byProject = new Map<string, Finding[]>();
  for (const f of findings) byProject.set(f.projectId, [...(byProject.get(f.projectId) ?? []), f]);
  const risks: Risk[] = [...byProject.entries()].map(([projectId, fs]) => {
    const sorted = [...fs].sort((a, b) => SEV[b.severity] - SEV[a.severity]);
    return {
      id: `risk-${projectId}`,
      projectId,
      headline: `${projectOf(projectId).name}: ${[...new Set(sorted.map(label).filter(Boolean))].join(" · ")}`,
      severity: sorted[0].severity,
      slipDays: Math.max(0, projectHealth(projectId).active.slipDays),
      findingIds: fs.map((f) => f.id),
    };
  });
  // Ranked by days late, then by the worst finding's severity.
  risks.sort((a, b) => b.slipDays - a.slipDays || SEV[b.severity] - SEV[a.severity]);
  for (const r of risks)
    ctx.emit(A, "risk", `${r.headline} (${fsCount(r)} signals from ${sources(findings, r)} agents)`, r);
  return risks;
}
const fsCount = (r: Risk) => r.findingIds.length;
const sources = (fs: Finding[], r: Risk) => new Set(fs.filter((f) => r.findingIds.includes(f.id)).map((f) => f.agent)).size;

async function planActions(ctx: RunContext, risks: Risk[], findings: Finding[]): Promise<PlannedAction[]> {
  const A = "Action Planner";
  ctx.emit(A, "start", "Choosing actions and owners; running what-if checks for staffing moves…");
  await pace(ctx.live, 400);
  const actions: PlannedAction[] = [];
  const lent = new Set<string>();
  const add = (a: Omit<PlannedAction, "id">) => {
    if (actions.some((x) => x.projectId === a.projectId && x.title === a.title)) return; // same fix found twice
    const action = { ...a, id: `act-${actions.length + 1}` };
    actions.push(action);
    ctx.emit(A, "action", `${action.title} → owner ${nameOf(action.ownerId)}${action.approverPdId ? ` (needs ${nameOf(action.approverPdId)}'s OK)` : ""}`, action);
  };

  for (const r of risks) {
    const p = projectOf(r.projectId);
    const h = projectHealth(p.id);
    const fs = findings.filter((f) => r.findingIds.includes(f.id));
    if (h.active.slipDays > 0) {
      const needQa = h.criticalBugIds.length > 0 || h.overloadedIds.some((id) => company.people.find((x) => x.id === id)?.skills.includes("qa"));
      const options = idleCapacity()
        .filter((c) => !lent.has(c.person.id) && (!needQa || c.person.skills.includes("qa")))
        .map((c) => whatIfAddPerson(p.id, c.person.id, c.freePct))
        .filter((w) => w.target.after.slipDays < w.target.before.slipDays)
        .sort((a, b) => a.target.after.slipDays - b.target.after.slipDays);
      const best = options[0];
      if (best) {
        lent.add(best.person.id);
        const home = best.home ? projectOf(best.home.projectId) : undefined;
        const crossPd = home ? home.pdId !== p.pdId : false;
        const days = `${best.target.before.slipDays}→${nDays(Math.max(best.target.after.slipDays, 0))} late`;
        add({
          riskId: r.id, projectId: p.id, ownerId: p.pdId, approverPdId: crossPd ? home!.pdId : undefined, whatIf: best,
          title: crossPd
            ? `Ask ${nameOf(home!.pdId)} to lend ${best.person.name} (${home!.name}, ${best.pct}% free) to ${p.name}: ${days}`
            : `Move ${best.person.name} (${home?.name ?? "bench"}, ${best.pct}% free) onto ${p.name}: ${days}`,
        });
      }
    }
    if (h.overdueDepIds.length)
      add({ riskId: r.id, projectId: p.id, ownerId: p.pdId, title: `Escalate ${h.overdueDepIds.length} overdue dependencies with ${p.client} and agree a new ${h.active.name.replace(/^M\d+ /, "")} date` });
    if (fs.some((f) => f.agent === "Status Auditor" && f.severity === "critical"))
      add({ riskId: r.id, projectId: p.id, ownerId: p.pdId, title: `Correct ${p.name}'s status to ${h.computedStatus} in this week's client report` });
    if (fs.some((f) => f.agent === "Commitments Analyst" && f.claim.includes("no matching Jira")))
      add({ riskId: r.id, projectId: p.id, ownerId: p.pmId, title: `Add the promised scope to Jira and confirm the date with ${p.client}` });
    // Guards re-check the computed data, so an action is never planned for a non-problem.
    if (fs.some((f) => f.metric?.name === "topReviewerSharePct") && h.reviews.medianWaitDays > 3)
      add({ riskId: r.id, projectId: p.id, ownerId: p.pdId, title: `Add a second reviewer on ${p.name} to cut the ${h.reviews.medianWaitDays}-day review wait` });
    for (const f of fs.filter((x) => x.metric?.name === "allocationPct" && allocationPct(x.metric.subjectId) > 100))
      add({ riskId: r.id, projectId: p.id, ownerId: p.pdId, title: `Rebalance ${nameOf(f.metric!.subjectId)}'s allocation (now ${f.metric!.value}%)` });
    if (fs.some((f) => f.metric?.name === "effortGapPct") && h.effortGapPct > 10)
      add({ riskId: r.id, projectId: p.id, ownerId: p.pdId, title: `Re-estimate ${p.name}'s remaining effort: ${h.effortPct}% of hours used at ${h.progressPct}% complete` });
  }
  return actions;
}

function simulatedBrief(scope: Scope, risks: Risk[], actions: PlannedAction[], findings: Finding[]): string[] {
  const cite = (r: Risk) => [...new Set(findings.filter((f) => r.findingIds.includes(f.id)).flatMap((f) => f.evidence))].slice(0, 3).join(", ");
  const lines: string[] = [];
  const r = pdRollup(scope.id);
  lines.push(
    `Today's brief for ${nameOf(scope.id)}: ${r.health.length} projects, ${r.lateProjects} late (${nDays(r.daysLate)} late in total), on-time milestones ${r.onTimePct}%.`,
  );
  for (const k of risks.slice(0, 4)) lines.push(`- ${k.headline} [${cite(k)}]`);
  const own = actions.filter((a) => !a.approverPdId).slice(0, 3);
  if (own.length) {
    lines.push("Your next actions:");
    for (const a of own) lines.push(`- ${a.title}`);
  }
  for (const a of actions.filter((x) => x.approverPdId)) lines.push(`- Send a lending request: ${a.title}`);
  return lines;
}

async function writeBrief(ctx: RunContext, risks: Risk[], actions: PlannedAction[], findings: Finding[]): Promise<string[]> {
  const A = "Brief Writer";
  ctx.emit(A, "start", `Writing the ${ctx.scope.role} brief with a citation on every line…`);
  if (!ctx.live) {
    await pace(false, 500);
    return simulatedBrief(ctx.scope, risks, actions, findings);
  }
  const facts = {
    viewer: { role: ctx.scope.role, name: nameOf(ctx.scope.id) },
    risks,
    findings: findings.map(({ id, claim, evidence }) => ({ id, claim, evidence })),
    actions: actions.map(({ title, approverPdId, ownerId }) => ({ title, owner: nameOf(ownerId), needsOkFrom: approverPdId ? nameOf(approverPdId) : undefined })),
  };
  try {
    const out = await complete(
      `You write today's delivery brief for a Project Director at a software delivery firm. Use ONLY the facts provided. Plain text, at most 170 words. First line: one-sentence summary. Then bullets starting with "- " for the top risks, each ending with evidence ids in [brackets]. End with the actions for this reader; an action with needsOkFrom is a lending request to that PD. Talk about days, people and work items; never mention money, cost, budget or penalties.`,
      JSON.stringify(facts),
    );
    ctx.emit(A, "model", `Answered by ${out.model} via ${out.provider}.`, { provider: out.provider, model: out.model });
    const lines = out.text.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length) return lines;
    ctx.emit(A, "fallback", "Model returned an empty brief; using the template brief.");
  } catch (e) {
    ctx.emit(A, "fallback", `Model unavailable (${(e as Error).message}); using the template brief.`);
  }
  return simulatedBrief(ctx.scope, risks, actions, findings);
}

// ---------------------------------------------------------------------------------------------
// The agent graph (LangGraph). State is plain data; the War Room emitter and the tool context
// live in the closure, so every node can stream its steps.
// ---------------------------------------------------------------------------------------------

type Rejection = RunResult["rejected"][number];
type SendBack = { f: Finding; reason: string };

const replace = <T,>(init: () => T) => Annotation<T>({ reducer: (_old, next) => next, default: init });
const append = <T,>() => Annotation<T[]>({ reducer: (old, next) => old.concat(next), default: () => [] });

export const AgentState = Annotation.Root({
  drafts: append<Finding>(), // analysts write here in parallel; the reducer merges their branches
  queue: replace<Finding[]>(() => []), // revised findings waiting for the next Critic round
  accepted: append<Finding>(),
  rejected: append<Rejection>(),
  sendBack: replace<SendBack[]>(() => []),
  round: replace<number>(() => 0),
  risks: replace<Risk[]>(() => []),
  actions: replace<PlannedAction[]>(() => []),
  brief: replace<string[]>(() => []),
});
type S = typeof AgentState.State;

/** Node ids, also shown on the How it works page. */
export const analystNodeId = (name: string) => name.toLowerCase().replace(/&/g, "and").replace(/[^a-z]+/g, "_").replace(/^_|_$/g, "");

export function buildAgentGraph(ctx: RunContext) {
  const O = "Orchestrator";
  const C = "Evidence Critic";
  let seq = 0;
  const g = new StateGraph(AgentState);
  /** Every hand-off between agents is a typed card, streamed and saved with the run. */
  const handoff = (card: HandoffCard) =>
    ctx.emit(card.from, "handoff", `${card.from} → ${card.to}: ${card.intent} · ${card.subject}`, { ...card, evidence: [...new Set(card.evidence)].slice(0, 8) });

  g.addNode("plan", async () => {
    const projects = scopedProjects(ctx.scope);
    ctx.emit(O, "plan", `Scope: ${ctx.scope.role} ${nameOf(ctx.scope.id)} → ${projects.length} projects (${projects.map((p) => p.name).join(", ")}). Dispatching ${analysts.length} analysts in parallel.`, {
      analysts: analysts.map((a) => ({ name: a.name, tools: a.tools })),
    });
    handoff({ from: O, to: "Analyst team", intent: "investigate", subject: `${projects.length} projects for ${nameOf(ctx.scope.id)}`, evidence: projects.map((p) => p.id), facts: { analysts: analysts.length }, state: "handed_off" });
    return {};
  });

  for (const a of analysts) {
    g.addNode(analystNodeId(a.name), async () => {
      ctx.emit(a.name, "start", `Investigating ${a.focus}.`);
      try {
        const out = await runAnalyst(a, ctx);
        const fs = out.map((d) => ({ ...d, id: `f${++seq}`, agent: a.name }) as Finding);
        for (const f of fs) ctx.emit(a.name, "finding", f.claim, f);
        ctx.emit(a.name, "done", `${fs.length} finding(s).`);
        if (fs.length) handoff({ from: a.name, to: C, intent: "verify", subject: `${fs.length} finding${fs.length > 1 ? "s" : ""}`, evidence: fs.flatMap((f) => f.evidence), facts: { findings: fs.length }, state: "in_review" });
        return { drafts: fs };
      } catch (e) {
        ctx.emit(a.name, "error", (e as Error).message);
        return { drafts: [] };
      }
    });
  }

  // Evidence Critic: deterministic code, not a model. Round 1 checks the analysts' drafts; round 2
  // checks the re-checked versions; anything still failing in round 2 is dropped.
  g.addNode("critic", async (s: S) => {
    const round = s.round + 1;
    const queue = round === 1 ? s.drafts : s.queue;
    if (round === 1) ctx.emit(C, "start", `Checking ${queue.length} findings: every evidence id must exist, every number must re-compute.`);
    const accepted: Finding[] = [];
    const failed: SendBack[] = [];
    for (const f of queue) {
      const v = verify(f, ctx.scope);
      if (v.ok) accepted.push(f);
      else {
        ctx.emit(C, "reject", `Round ${round}: rejected ${f.agent}'s claim "${f.claim}" because ${v.reason}`, { findingId: f.id });
        if (round < 2) handoff({ from: C, to: f.agent, intent: "re-check", subject: f.claim.slice(0, 90), evidence: f.evidence, facts: { reason: v.reason ?? "" }, state: "sent_back" });
        failed.push({ f, reason: v.reason! });
      }
    }
    await pace(ctx.live, 300);
    const dropped: Rejection[] = round >= 2 ? failed.map(({ f, reason }) => ({ finding: f, reason, outcome: "dropped" })) : [];
    const sendBack = round >= 2 ? [] : failed;
    if (!sendBack.length) {
      const total = s.accepted.length + accepted.length;
      const rejectedCount = s.rejected.length + dropped.length;
      ctx.emit(C, "accept", `${total} findings verified, ${rejectedCount} rejected.`);
      handoff({ from: C, to: "Risk Correlator", intent: "correlate", subject: `${total} verified findings`, evidence: [...s.accepted, ...accepted].flatMap((f) => f.evidence), facts: { verified: total, rejected: rejectedCount }, state: "handed_off" });
    }
    return { round, accepted, rejected: dropped, sendBack, queue: [] };
  });

  // Each rejected finding goes back to the analyst that made it, in parallel.
  g.addNode("recheck", async (s: S) => {
    const rejected: Rejection[] = [];
    const revised = await Promise.all(
      s.sendBack.map(async ({ f, reason }) => {
        const owner = analysts.find((a) => a.name === f.agent)!;
        ctx.emit(owner.name, "revise", "Re-checking rejected claim against source systems…");
        const draft = await reviseFinding(owner, ctx, f, reason);
        if (!draft) {
          ctx.emit(owner.name, "revise", "Withdrawn: re-check found no supporting record.");
          rejected.push({ finding: f, reason, outcome: "withdrawn" });
          return null;
        }
        ctx.emit(owner.name, "revise", `Corrected: ${draft.claim}`);
        handoff({ from: owner.name, to: C, intent: "verify", subject: `corrected: ${draft.claim.slice(0, 80)}`, evidence: draft.evidence, state: "in_review" });
        rejected.push({ finding: f, reason, outcome: "corrected" });
        return { ...draft, id: `${f.id}r`, agent: f.agent } as Finding;
      }),
    );
    return { queue: revised.filter((x): x is Finding => x !== null), rejected, sendBack: [] };
  });

  // Chaser ⇄ Persona: interview the owners of stale or blocked work; findings join the Critic queue.
  g.addNode("chaser", async () => {
    const drafts = await runChaser(ctx, () => `f${++seq}`);
    if (drafts.length) handoff({ from: "Chaser Agent", to: C, intent: "verify", subject: `${drafts.length} finding${drafts.length > 1 ? "s" : ""} from interviews`, evidence: drafts.flatMap((f) => f.evidence), state: "in_review" });
    return { drafts };
  });

  g.addNode("correlate", async (s: S) => ({ risks: await correlate(ctx, s.accepted) }));
  g.addNode("plan_actions", async (s: S) => {
    handoff({ from: "Risk Correlator", to: "Action Planner", intent: "plan actions", subject: `${s.risks.length} risks, ranked by days late`, evidence: s.risks.map((r) => r.projectId), facts: { risks: s.risks.length }, state: "handed_off" });
    return { actions: await planActions(ctx, s.risks, s.accepted) };
  });
  g.addNode("write_brief", async (s: S) => {
    handoff({ from: "Action Planner", to: "Brief Writer", intent: "write brief", subject: `${s.actions.length} actions checked with what-if`, evidence: s.actions.map((a) => a.projectId), facts: { actions: s.actions.length }, state: "handed_off" });
    const brief = await writeBrief(ctx, s.risks, s.actions, s.accepted);
    ctx.emit("Brief Writer", "brief", brief[0] ?? "", brief);
    handoff({ from: "Brief Writer", to: nameOf(ctx.scope.id), intent: "deliver", subject: "Today's brief", evidence: [], facts: { lines: brief.length }, state: "done" });
    return { brief };
  });

  const ids = analysts.map((a) => analystNodeId(a.name));
  // LangGraph's builder types each node name as it is added; node ids generated in a loop need a
  // loose builder reference for wiring.
  const w = g as unknown as {
    addEdge: (from: string | string[], to: string) => void;
    addConditionalEdges: (from: string, route: (s: S) => string, targets: string[]) => void;
    compile: () => { invoke: (input: Partial<S>, cfg?: { recursionLimit?: number }) => Promise<S>; getGraph: () => { drawMermaid: () => string } };
  };
  w.addEdge(START, "plan");
  for (const id of ids) w.addEdge("plan", id); // fan-out: all analysts run in the same step
  w.addEdge(ids, "chaser"); // join: the Chaser waits for every analyst
  w.addEdge("chaser", "critic");
  w.addConditionalEdges("critic", (s) => (s.sendBack.length ? "recheck" : "correlate"), ["recheck", "correlate"]);
  w.addEdge("recheck", "critic"); // the loop
  w.addEdge("correlate", "plan_actions");
  w.addEdge("plan_actions", "write_brief");
  w.addEdge("write_brief", END);
  return w.compile();
}

/** Mermaid source of the agent graph, generated by LangGraph itself (for the How it works page). */
export function agentGraphMermaid(): string {
  return buildAgentGraph(createContext({ role: "PD", id: "" }, false, () => {})).getGraph().drawMermaid();
}

export interface RunOptions {
  /** A curveball: preset id or free text describing an event. Applied to this run's copy only. */
  curveball?: { presetId?: string; text?: string };
  /** Force deterministic agents (accuracy tests). */
  simulated?: boolean;
}

/** The Scenario agent turns an event into data changes (model when live, rules otherwise). */
async function scenarioOps(ctx: RunContext, cb: NonNullable<RunOptions["curveball"]>): Promise<{ text: string; ops: ScenarioOp[] }> {
  const S = "Scenario Agent";
  const preset = PRESETS.find((p) => p.id === cb.presetId);
  if (preset) return { text: preset.text, ops: preset.ops };
  const text = (cb.text ?? "").slice(0, 300);
  ctx.emit(S, "start", `Reading the event: "${text}"`);
  let ops = parseScenario(text);
  if (ctx.live) {
    try {
      const out = await complete(
        `Convert a delivery event into JSON data changes. Reply ONLY with {"ops":[...]} where each op is one of: {"type":"remove-person","personId":"..."}, {"type":"shift-due","projectId":"...","days":-7}, {"type":"incident","projectId":"...","bugs":3}, {"type":"scope-add","projectId":"...","points":20}. People: ${company.people.map((p) => `${p.id}=${p.name}`).join(", ")}. Projects: ${company.projects.map((p) => `${p.id}=${p.name}/${p.client}`).join(", ")}.`,
        text,
        1200,
        "fast",
      );
      const parsed = parseJson<{ ops: ScenarioOp[] }>(out.text)?.ops ?? [];
      const valid = parsed.filter(
        (o) =>
          (o.type === "remove-person" && company.people.some((p) => p.id === o.personId)) ||
          (["shift-due", "incident", "scope-add"].includes(o.type) && "projectId" in o && company.projects.some((p) => p.id === o.projectId)),
      );
      if (valid.length) ops = valid;
      ctx.emit(S, "model", `Answered by ${out.model} via ${out.provider}.`);
    } catch (e) {
      ctx.emit(S, "fallback", `Model unavailable (${(e as Error).message.slice(0, 80)}); using rule-based reading.`);
    }
  }
  return { text, ops };
}

export async function runBrief(scope: Scope, send: (e: AgentEvent) => void, opts: RunOptions = {}): Promise<RunResult> {
  // Each run works on its own copy: curveballs and interviews never leak into other viewers' data.
  return withCompany(workingCopy(company), async () => {
    const live = !opts.simulated && isLive();
    const ctx = createContext(scope, live, send);
    const tokensBefore = live ? await tokensToday() : 0;
    let scenario: RunResult["scenario"];
    if (opts.curveball && (opts.curveball.presetId || opts.curveball.text?.trim())) {
      const { text, ops } = await scenarioOps(ctx, opts.curveball);
      if (ops.length) {
        const changes = ops.map(describe);
        applyScenario(company, ops);
        ctx.emit("Scenario Agent", "plan", `Curveball: ${text}. ${changes.join(" ")} Re-planning with the agent team.`, { ops });
        scenario = { text, changes };
      } else ctx.emit("Scenario Agent", "error", "Could not map that event to data changes; running on the current data.");
    }
    const final = await buildAgentGraph(ctx).invoke({}, { recursionLimit: 40 });

    const result: RunResult = {
      scope,
      mode: live ? "live" : "simulated",
      findings: final.accepted,
      rejected: final.rejected,
      risks: final.risks,
      actions: final.actions,
      brief: final.brief,
      stats: { durationMs: Date.now() - ctx.startedAt, toolCalls: ctx.toolCalls, agents: analysts.length + 7 },
      scenario,
      conversations: company.conversations ?? [],
      tokens: live ? Math.max(0, (await tokensToday()) - tokensBefore) : 0,
    };
    ctx.emit("Orchestrator", "done", `Run complete in ${(result.stats.durationMs / 1000).toFixed(1)}s: ${ctx.toolCalls} tool calls, ${result.findings.length} verified findings, ${result.risks.length} risks, ${result.actions.length} actions.`, result);
    return result;
  });
}
