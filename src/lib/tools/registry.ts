// Tool servers shaped like MCP servers: each tool has a name, description and JSON-schema input.
// Today they read the fictional seed data in-process; swapping a server for a real Jira/GitHub
// MCP endpoint keeps the same tool contracts.
import { company } from "../data/seed";
import { delayAnalysis } from "../delay";
import { getIssueLive, jiraConfigured } from "../jira";
import { allocationPct, projectHealth, scopedProjects } from "../metrics";
import { bestFit, skillCoverage } from "../skills";
import type { Scope } from "../types";

type JsonSchema = { type: "object"; properties: Record<string, unknown>; required?: string[] };

export interface Tool {
  server: string;
  name: string;
  description: string;
  inputSchema: JsonSchema;
  write?: boolean;
  /** May return a promise (live tools read real systems). */
  handler: (args: Record<string, unknown>, scope: Scope) => unknown;
}

const projectArg: JsonSchema = {
  type: "object",
  properties: { projectId: { type: "string", description: "Project id, e.g. atlas. Omit for all projects in scope." } },
};

function inScope(scope: Scope, projectId?: unknown): string[] {
  const ids = scopedProjects(scope).map((p) => p.id);
  if (typeof projectId === "string" && projectId) {
    if (!ids.includes(projectId)) throw new Error(`Project ${projectId} is outside your scope`);
    return [projectId];
  }
  return ids;
}

let ticketSeq = 300;

export const tools: Tool[] = [
  // ---- jira ----
  {
    server: "jira", name: "list_projects", description: "Projects in the caller's scope with client, PD and PM.",
    inputSchema: { type: "object", properties: {} },
    handler: (_a, scope) => scopedProjects(scope).map(({ id, key, name, client, pdId, pmId }) => ({ id, key, name, client, pdId, pmId })),
  },
  {
    server: "jira", name: "get_milestones", description: "Milestones with plan dates for one or all projects in scope.",
    inputSchema: projectArg,
    handler: (a, scope) => company.milestones.filter((m) => inScope(scope, a.projectId).includes(m.projectId)),
  },
  {
    server: "jira", name: "search_issues",
    description: "Search issues. Filters: projectId, type (Story|Bug|Dependency), openOnly, text (matches title).",
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string" }, type: { type: "string" }, openOnly: { type: "boolean" }, text: { type: "string" },
      },
    },
    handler: (a, scope) => {
      const ids = inScope(scope, a.projectId);
      const text = typeof a.text === "string" ? a.text.toLowerCase() : "";
      return company.issues
        .filter((i) => ids.includes(i.projectId))
        .filter((i) => !a.type || i.type === a.type)
        .filter((i) => !a.openOnly || i.status !== "Done")
        .filter((i) => !text || i.title.toLowerCase().includes(text))
        .slice(0, 50);
    },
  },
  {
    server: "jira", name: "create_issue", write: true,
    description: "Create a Jira issue. Only called after a manager approves an action.",
    inputSchema: {
      type: "object",
      properties: { projectId: { type: "string" }, title: { type: "string" }, assigneeId: { type: "string" } },
      required: ["projectId", "title"],
    },
    handler: (a, scope) => {
      const [projectId] = inScope(scope, a.projectId);
      const key = company.projects.find((p) => p.id === projectId)!.key;
      return { key: `${key}-${++ticketSeq}`, projectId, title: a.title, assigneeId: a.assigneeId, status: "To Do" };
    },
  },
  // ---- github ----
  {
    server: "github", name: "list_pull_requests", description: "Pull requests with reviewer and review wait (days).",
    inputSchema: projectArg,
    handler: (a, scope) => company.pullRequests.filter((p) => inScope(scope, a.projectId).includes(p.projectId)),
  },
  {
    server: "github", name: "list_workflow_runs", description: "Recent CI runs and their outcome.",
    inputSchema: projectArg,
    handler: (a, scope) => company.workflowRuns.filter((r) => inScope(scope, a.projectId).includes(r.projectId)),
  },
  // ---- people (HR / resourcing) ----
  {
    server: "people", name: "get_allocations",
    description: "People on projects in scope with their total allocation % across all projects.",
    inputSchema: projectArg,
    handler: (a, scope) => {
      const ids = inScope(scope, a.projectId);
      const personIds = [...new Set(company.allocations.filter((x) => ids.includes(x.projectId)).map((x) => x.personId))];
      return personIds.map((id) => {
        const p = company.people.find((x) => x.id === id)!;
        return {
          personId: id, name: p.name, role: p.role, skills: p.skills, totalPct: allocationPct(id),
          projects: company.allocations.filter((x) => x.personId === id).map(({ projectId, pct }) => ({ projectId, pct })),
        };
      });
    },
  },
  // ---- comms (meetings, email, status reports) ----
  {
    server: "comms", name: "list_meeting_notes", description: "Meeting notes for projects in scope.",
    inputSchema: projectArg,
    handler: (a, scope) => company.meetingNotes.filter((m) => inScope(scope, a.projectId).includes(m.projectId)),
  },
  {
    server: "comms", name: "list_client_emails", description: "Client emails for projects in scope.",
    inputSchema: projectArg,
    handler: (a, scope) => company.clientEmails.filter((m) => inScope(scope, a.projectId).includes(m.projectId)),
  },
  {
    server: "comms", name: "list_status_reports", description: "Last week's status report (reported RAG) per project.",
    inputSchema: projectArg,
    handler: (a, scope) => company.statusReports.filter((r) => inScope(scope, a.projectId).includes(r.projectId)),
  },
  {
    server: "comms", name: "draft_message", write: true, description: "Draft a message to a person. Sent only after approval.",
    inputSchema: {
      type: "object", properties: { toId: { type: "string" }, text: { type: "string" } }, required: ["toId", "text"],
    },
    handler: (a) => ({ to: a.toId, text: a.text, status: "drafted" }),
  },
  // ---- effort (timesheets vs estimate; hours only, no money) ----
  {
    server: "effort", name: "get_hours", description: "Planned effort hours (estimate) and hours logged so far (timesheets) per project in scope.",
    inputSchema: projectArg,
    handler: (a, scope) =>
      company.projects
        .filter((p) => inScope(scope, a.projectId).includes(p.id))
        .map(({ id, plannedHours, loggedHours }) => ({ projectId: id, plannedHours, loggedHours, usedPct: Math.round((loggedHours / plannedHours) * 100) })),
  },
  // ---- metrics (computed, never LLM-generated) ----
  {
    server: "metrics", name: "project_health",
    description: "Computed health: milestone plan vs actual, velocity, forecast, slip, effort hours used vs work done, overdue deps, critical bugs, overloaded people, review stats, computed vs reported status and the status rules that fired.",
    inputSchema: projectArg,
    handler: (a, scope) =>
      inScope(scope, a.projectId).map((id) => {
        const { project, ...h } = projectHealth(id);
        return { projectId: project.id, name: project.name, ...h, milestones: undefined };
      }),
  },
  {
    server: "metrics", name: "delay_analysis",
    description: "Why a project's active milestone is late: quantified causes (pace, blocked work, rework, over-booking, review wait) and recovery options checked with the forecast model (days saved, new forecast, owner).",
    inputSchema: projectArg,
    handler: (a, scope) => inScope(scope, a.projectId).map((id) => delayAnalysis(id)),
  },
  {
    server: "metrics", name: "skill_coverage",
    description: "For each skill a project needs: the team's best level vs the required level, who has it, and free people outside the team who could help.",
    inputSchema: projectArg,
    handler: (a, scope) => inScope(scope, a.projectId).map((id) => ({ projectId: id, skills: skillCoverage(id) })),
  },
  // ---- jira (live): read the real Jira issue behind a record ----
  {
    server: "jira", name: "get_issue_live",
    description: "Read one issue live from the real Jira site (status, title, last update) by its PodPilot id (e.g. ATL-124). Use to confirm the current state before reporting.",
    inputSchema: { type: "object", properties: { issueId: { type: "string", description: "PodPilot issue id, e.g. ATL-124" } }, required: ["issueId"] },
    handler: async (a, scope) => {
      const issue = company.issues.find((i) => i.id === a.issueId);
      if (!issue) throw new Error(`Unknown issue ${String(a.issueId)}`);
      inScope(scope, issue.projectId);
      if (!issue.jira || !jiraConfigured()) return { issueId: issue.id, live: false, note: "Jira not connected; stored copy", status: issue.status, title: issue.title };
      const live = await getIssueLive(issue.jira.key);
      return live ? { issueId: issue.id, live: true, jiraKey: live.key, status: live.status, title: live.summary, updated: live.updated, url: live.url } : { issueId: issue.id, live: false, note: "Not found in Jira" };
    },
  },
  // ---- people: skills ----
  {
    server: "people", name: "find_best_fit",
    description: "Rank people across the company for one skill by level, then free capacity. Use to staff a gap or a late project.",
    inputSchema: {
      type: "object",
      properties: { skill: { type: "string", description: "Skill name, e.g. payments, react, qa-automation" }, minLevel: { type: "number", description: "Minimum level 1-5" } },
      required: ["skill"],
    },
    handler: (a) => bestFit(String(a.skill), { minLevel: Number(a.minLevel ?? 1), limit: 8 }),
  },
];

export const servers = [...new Set(tools.map((t) => t.server))];

export function findTool(fullName: string): Tool | undefined {
  const [server, name] = fullName.split(".");
  return tools.find((t) => t.server === server && t.name === name);
}

export function callTool(fullName: string, args: Record<string, unknown>, scope: Scope): unknown {
  const tool = findTool(fullName);
  if (!tool) throw new Error(`Unknown tool ${fullName}`);
  return tool.handler(args ?? {}, scope);
}

/** Tool list in MCP `tools/list` shape. */
export function listTools(server?: string) {
  return tools
    .filter((t) => !server || t.server === server)
    .map((t) => ({ name: `${t.server}.${t.name}`, description: t.description, inputSchema: t.inputSchema, write: !!t.write }));
}

/** OpenAI-style function definitions for native tool calling through LiteLLM. */
export function toFunctionDefs(fullNames: string[]) {
  return fullNames.map((n) => {
    const t = findTool(n)!;
    return {
      type: "function" as const,
      function: { name: `${t.server}__${t.name}`, description: t.description, parameters: t.inputSchema },
    };
  });
}

export const fromFunctionName = (fn: string) => fn.replace("__", ".");
