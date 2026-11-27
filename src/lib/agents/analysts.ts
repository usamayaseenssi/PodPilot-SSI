// Six specialist analysts. Each reads its own systems through MCP-shaped tools and returns
// typed findings with evidence ids. In live mode the model drives the tool calls; in simulated
// mode the same tools are called by deterministic logic.
import { company } from "../data/seed";
import { parseJson, runToolAgent } from "../llm";
import { scopedProjects, type ProjectHealth } from "../metrics";
import type { Finding, Severity } from "../types";
import type { RunContext } from "./context";
import { z } from "zod";

/** Typed contract between agents: model output must match this or it is dropped (never trusted). */
const MetricSchema = z.object({
  name: z.enum(["slipDays", "allocationPct", "effortGapPct", "topReviewerSharePct"]),
  value: z.coerce.number(),
  subjectId: z.string().min(1),
});
const DraftSchema = z.object({
  projectId: z.string().min(1),
  claim: z.string().min(5).max(500),
  severity: z.enum(["low", "medium", "high", "critical"]).catch("medium"),
  evidence: z.array(z.string().min(1)).max(12),
  metric: MetricSchema.optional().catch(undefined),
});

/** Validate a model reply's findings; returns the valid drafts and how many were dropped. */
export function validateFindings(raw: unknown): { drafts: Draft[]; dropped: number } {
  const list = Array.isArray((raw as { findings?: unknown })?.findings) ? ((raw as { findings: unknown[] }).findings) : [];
  const drafts: Draft[] = [];
  for (const item of list) {
    const r = DraftSchema.safeParse(item);
    if (r.success) drafts.push(r.data as Draft);
  }
  return { drafts, dropped: list.length - drafts.length };
}

type Health = Omit<ProjectHealth, "project" | "milestones"> & { projectId: string; name: string };
type Draft = Omit<Finding, "id" | "agent">;

export interface Analyst {
  name: string;
  focus: string;
  tools: string[];
  simulate: (ctx: RunContext) => Promise<Draft[]>;
  /** Re-check a rejected finding. Return a corrected draft, or null to withdraw it. */
  reviseSimulated?: (ctx: RunContext, f: Finding, reason: string) => Promise<Draft | null>;
}

const fmt = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const personName = (id: string) => company.people.find((p) => p.id === id)?.name ?? id;
const projectName = (id: string) => company.projects.find((p) => p.id === id)?.name ?? id;

const delivery: Analyst = {
  name: "Delivery Analyst",
  focus: "milestone plan vs actual, forecast slips, overdue dependencies and critical bugs",
  tools: ["jira.get_milestones", "jira.search_issues", "metrics.project_health", "metrics.delay_analysis", "jira.get_issue_live"],
  async simulate(ctx) {
    await ctx.call(this.name, "jira.get_milestones");
    const health = await ctx.call<Health[]>(this.name, "metrics.project_health");
    await ctx.call(this.name, "jira.search_issues", { type: "Dependency", openOnly: true });
    const out: Draft[] = [];
    for (const h of health) {
      const a = h.active;
      if (a.slipDays > 0)
        out.push({
          projectId: h.projectId,
          claim: `${h.name} ${a.name} is ${a.pctDone}% done vs ${a.pctExpected}% planned; forecast finish ${fmt(a.forecastDate)} is ${a.slipDays} days after the ${fmt(a.dueDate)} due date.`,
          severity: a.slipDays > 5 ? "high" : "medium",
          evidence: [a.milestoneId],
          metric: { name: "slipDays", value: a.slipDays, subjectId: h.projectId },
        });
      if (h.overdueDepIds.length)
        out.push({
          projectId: h.projectId,
          claim: `${h.name} has ${h.overdueDepIds.length} overdue blocking dependencies (${h.overdueDepIds.join(", ")}).`,
          severity: h.overdueDepIds.length >= 3 ? "high" : "medium",
          evidence: h.overdueDepIds,
        });
      if (h.criticalBugIds.length)
        out.push({
          projectId: h.projectId,
          claim: `${h.name} has ${h.criticalBugIds.length} open critical bugs ahead of ${a.name}.`,
          severity: "high",
          evidence: h.criticalBugIds,
        });
    }
    return out;
  },
};

const engineering: Analyst = {
  name: "Engineering Analyst",
  focus: "pull-request flow, review bottlenecks and CI health",
  tools: ["github.list_pull_requests", "github.list_workflow_runs", "metrics.project_health"],
  async simulate(ctx) {
    await ctx.call(this.name, "github.list_pull_requests");
    const health = await ctx.call<Health[]>(this.name, "metrics.project_health");
    const out: Draft[] = [];
    for (const h of health) {
      const r = h.reviews;
      if (r.topReviewerSharePct >= 60 && r.medianWaitDays > 3)
        out.push({
          projectId: h.projectId,
          claim: `${h.name}: ${personName(r.topReviewerId)} reviews ${r.topReviewerSharePct}% of pull requests; median review wait is ${r.medianWaitDays} days.`,
          severity: "medium",
          evidence: [r.topReviewerId, ...r.prIds.slice(0, 3)],
          metric: { name: "topReviewerSharePct", value: r.topReviewerSharePct, subjectId: h.projectId },
        });
    }
    // Simulated mode only: one deliberately unsupported claim (a CI run id that does not exist)
    // so the Critic's reject → re-check → withdraw loop is visible without a live model.
    // Never injected when this logic runs as a live-mode fallback.
    const first = health[0];
    if (!ctx.live && first) out.push({
      projectId: first.projectId,
      claim: `${first.name} CI pipeline has been failing for 3 days, blocking releases.`,
      severity: "high",
      evidence: [`CI-${first.projectId}-991`],
    });
    return out;
  },
  async reviseSimulated(ctx, f) {
    const runs = await ctx.call<{ conclusion: string }[]>(this.name, "github.list_workflow_runs", { projectId: f.projectId });
    if (runs.every((r) => r.conclusion === "success")) return null;
    return { ...f, evidence: [] };
  },
};

const capacity: Analyst = {
  name: "Capacity Analyst",
  focus: "allocation, over-booking and team load",
  tools: ["people.get_allocations", "metrics.skill_coverage", "people.find_best_fit"],
  async simulate(ctx) {
    const people = await ctx.call<{ personId: string; name: string; totalPct: number; projects: { projectId: string; pct: number }[] }[]>(
      this.name,
      "people.get_allocations",
    );
    const inScope = new Set(company.projects.filter((p) => p.pdId === ctx.scope.id).map((p) => p.id));
    return people
      .filter((p) => p.totalPct > 100)
      .map((p) => ({
        projectId: p.projects.find((x) => inScope.has(x.projectId))!.projectId,
        claim: `${p.name} is booked at ${p.totalPct}% (${p.projects.map((x) => `${projectName(x.projectId)} ${x.pct}%`).join(", ")}).`,
        severity: (p.totalPct >= 130 ? "high" : "medium") as Severity,
        evidence: [p.personId],
        metric: { name: "allocationPct" as const, value: p.totalPct, subjectId: p.personId },
      }));
  },
};

/** Words that never identify a work item (built per call: names depend on the current company). */
const stopWords = () => new Set([
  "confirmed", "will", "live", "ready", "next", "call", "thursday", "expects", "expect", "board", "counting",
  "agreed", "please", "still", "track", "thanks", "update", "with", "that", "the", "our", "are", "out", "for",
  "go", "and", "as", "we", "be", "by", "on", "nov", "dec", "jan", "release", "integration",
  ...company.people.map((p) => p.name.split(" ")[0].toLowerCase()),
  ...company.projects.flatMap((p) => p.client.toLowerCase().split(" ")),
]);
const MONTHS: Record<string, number> = { Nov: 10, Dec: 11, Jan: 0 };

/** Promises with a date found in meeting notes or emails (also used by the issue detector). */
export function commitmentsIn(text: string) {
  const STOP = stopWords();
  return text
    .split(/(?<=\.)\s+/)
    .map((sentence) => {
      const m = sentence.match(/\b(\d{1,2}) (Nov|Dec|Jan)\b/);
      if (!m || !/\b(will|by|on)\b/.test(sentence)) return null;
      const year = MONTHS[m[2]] === 0 ? 2027 : 2026;
      const date = new Date(Date.UTC(year, MONTHS[m[2]], Number(m[1]))).toISOString().slice(0, 10);
      const tokens = sentence
        .split(/[^A-Za-z]+/)
        .filter((w) => (w.length >= 4 || /^[A-Z]{2,}$/.test(w)) && !STOP.has(w.toLowerCase()))
        .map((w) => w.toLowerCase());
      return { sentence: sentence.trim(), date, tokens };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}

const commitments: Analyst = {
  name: "Commitments Analyst",
  focus: "promises made in meetings and client email, matched against Jira and the forecast",
  tools: ["comms.list_meeting_notes", "comms.list_client_emails", "jira.search_issues", "jira.get_milestones", "metrics.project_health"],
  async simulate(ctx) {
    const notes = await ctx.call<{ id: string; projectId: string; text: string }[]>(this.name, "comms.list_meeting_notes");
    const emails = await ctx.call<{ id: string; projectId: string; body: string }[]>(this.name, "comms.list_client_emails");
    const health = await ctx.call<Health[]>(this.name, "metrics.project_health");
    type IssueHit = { id: string; milestoneId: string; title: string };
    const searchJira = async (projectId: string, tokens: string[]): Promise<IssueHit | undefined> => {
      for (const text of tokens) {
        const hits = await ctx.call<IssueHit[]>(this.name, "jira.search_issues", { projectId, text });
        if (hits.length) return hits[0];
      }
    };
    const sources = [...notes.map((n) => ({ id: n.id, projectId: n.projectId, text: n.text })), ...emails.map((e) => ({ id: e.id, projectId: e.projectId, text: e.body }))];
    const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z]+/));

    const atRisk = new Map<string, { projectId: string; date: string; sources: string[]; sentence: string }>();
    const out: Draft[] = [];
    for (const src of sources) {
      for (const c of commitmentsIn(src.text)) {
        const ms = company.milestones.find((m) => m.projectId === src.projectId && c.tokens.some((t) => words(m.name).has(t)));
        const issue = ms ? undefined : await searchJira(src.projectId, c.tokens);
        const milestoneId = ms?.id ?? issue?.milestoneId;
        if (!milestoneId) {
          out.push({
            projectId: src.projectId,
            claim: `${projectName(src.projectId)}: promise "${c.sentence}" has no matching Jira work item.`,
            severity: "high",
            evidence: [src.id],
          });
          continue;
        }
        const h = health.find((x) => x.projectId === src.projectId)!;
        if (h.active.milestoneId === milestoneId && h.active.forecastDate > c.date) {
          const prev = atRisk.get(milestoneId);
          atRisk.set(milestoneId, {
            projectId: src.projectId,
            date: prev && prev.date < c.date ? prev.date : c.date,
            sources: [...(prev?.sources ?? []), src.id],
            sentence: c.sentence,
          });
        }
      }
    }
    for (const [milestoneId, r] of atRisk) {
      const h = health.find((x) => x.projectId === r.projectId)!;
      out.push({
        projectId: r.projectId,
        claim: `${h.name}: client was promised ${fmt(r.date)}, but the forecast is ${fmt(h.active.forecastDate)}.`,
        severity: "high",
        evidence: [...r.sources, milestoneId],
      });
    }
    return out;
  },
};

const effort: Analyst = {
  name: "Effort Analyst",
  focus: "effort hours used (timesheets) vs work actually done",
  tools: ["effort.get_hours", "metrics.project_health"],
  async simulate(ctx) {
    await ctx.call(this.name, "effort.get_hours");
    const health = await ctx.call<Health[]>(this.name, "metrics.project_health");
    return health
      .filter((h) => h.effortGapPct > 10)
      .map((h) => ({
        projectId: h.projectId,
        claim: `${h.name} has used ${h.effortPct}% of its planned hours at ${h.progressPct}% complete (effort ${h.effortGapPct} points ahead of progress).`,
        severity: (h.effortGapPct > 20 ? "high" : "medium") as Severity,
        evidence: [h.projectId],
        metric: { name: "effortGapPct" as const, value: h.effortGapPct, subjectId: h.projectId },
      }));
  },
};

const statusAuditor: Analyst = {
  name: "Status Auditor",
  focus: "reported status vs computed status (green-reported projects that are really red)",
  tools: ["comms.list_status_reports", "metrics.project_health"],
  async simulate(ctx) {
    await ctx.call(this.name, "comms.list_status_reports");
    const health = await ctx.call<Health[]>(this.name, "metrics.project_health");
    const rank = { Green: 0, Amber: 1, Red: 2 } as const;
    return health
      .filter((h) => rank[h.computedStatus] > rank[h.reportedStatus])
      .map((h) => {
        const gap = rank[h.computedStatus] - rank[h.reportedStatus];
        return {
          projectId: h.projectId,
          claim:
            gap >= 2
              ? `${h.name} was reported Green last week but the data says Red (slip ${h.active.slipDays} days, ${h.overdueDepIds.length} overdue dependencies).`
              : `${h.name} was reported ${h.reportedStatus}; the data says ${h.computedStatus}.`,
          severity: (gap >= 2 ? "critical" : "low") as Severity,
          evidence: [h.reportId!, h.active.milestoneId, ...h.overdueDepIds],
        };
      });
  },
};

export const analysts: Analyst[] = [delivery, engineering, capacity, commitments, effort, statusAuditor];

const FINDINGS_FORMAT = `Return ONLY JSON: {"findings":[{"projectId":"...","claim":"one sentence with numbers","severity":"low|medium|high|critical","evidence":["record ids exactly as returned by tools"],"metric":{"name":"slipDays|allocationPct|effortGapPct|topReviewerSharePct","value":0,"subjectId":"project or person id"}}]}. "metric" is optional; its subjectId is a person id for allocationPct and a project id for every other metric. Use only numbers returned by tools; never compute or invent numbers. Every finding must cite at least one record id.`;

/** The model must know the exact project ids it may query, or it guesses and hits scope errors. */
function scopePrompt(ctx: RunContext) {
  const list = scopedProjects(ctx.scope)
    .map((p) => `${p.id} (${p.name}, client ${p.client})`)
    .join("; ");
  return `Scope: ${ctx.scope.role} ${ctx.scope.id}. Today is ${company.today}. Projects in scope, by projectId: ${list}. Call your tools with these projectId values (or with no projectId to get all of them). Investigate every project, then report findings. Report each real problem the tool data shows; if a project is healthy, report nothing for it.`;
}

export async function runAnalyst(a: Analyst, ctx: RunContext): Promise<Draft[]> {
  if (!ctx.live) return a.simulate(ctx);
  try {
    const out = await runToolAgent({
      system: `You are the ${a.name} in PodPilot, a delivery-management agent team. Your focus: ${a.focus}. Use your tools to investigate the projects in scope, then report only real problems. ${FINDINGS_FORMAT}`,
      user: scopePrompt(ctx),
      toolNames: a.tools,
      scope: ctx.scope,
      requireJson: true,
      onToolCall: (name, args) => {
        ctx.toolCalls++;
        ctx.emit(a.name, "tool_call", `${name}(${Object.keys(args).length ? JSON.stringify(args) : ""})`);
      },
    });
    ctx.emit(a.name, "model", `Answered by ${out.model} via ${out.provider}.`, { provider: out.provider, model: out.model });
    const parsed = parseJson<{ findings: unknown[] }>(out.text);
    if (parsed && Array.isArray(parsed.findings)) {
      const { drafts, dropped } = validateFindings(parsed);
      if (dropped) ctx.emit(a.name, "info", `Dropped ${dropped} finding(s) that did not match the schema (zod).`);
      return drafts;
    }
    ctx.emit(a.name, "fallback", "Model reply was not valid findings JSON; using deterministic analysis for this agent.");
  } catch (e) {
    ctx.emit(a.name, "fallback", `Model unavailable (${(e as Error).message}); using deterministic analysis for this agent.`);
  }
  return a.simulate(ctx);
}

export async function reviseFinding(a: Analyst, ctx: RunContext, f: Finding, reason: string): Promise<Draft | null> {
  if (!ctx.live) return a.reviseSimulated ? a.reviseSimulated(ctx, f, reason) : null;
  try {
    const out = await runToolAgent({
      system: `You are the ${a.name}. The Critic rejected one of your findings. Re-check it with your tools. If it is not supported, withdraw it. ${FINDINGS_FORMAT} Return {"findings":[]} to withdraw.`,
      user: `Rejected finding: ${JSON.stringify(f)}
Critic's reason: ${reason}`,
      toolNames: a.tools,
      scope: ctx.scope,
      requireJson: true,
      onToolCall: (name, args) => {
        ctx.toolCalls++;
        ctx.emit(a.name, "tool_call", `${name}(${JSON.stringify(args)})`);
      },
      maxSteps: 3,
    });
    return validateFindings(parseJson<{ findings: unknown[] }>(out.text)).drafts[0] ?? null;
  } catch {
    return null; // cannot re-check: withdraw rather than keep an unverified claim
  }
}
