// MCP servers over Streamable HTTP (stateless, JSON responses).
//   /api/mcp/{jira|github|people|comms|effort|metrics}?role=PD&id=pd-daniel
//       the tool servers the agents use (read tools; write tools run only after human approval)
//   /api/mcp/podpilot?role=PD&id=pd-daniel
//       PodPilot itself as an MCP server: connect it from any MCP client (e.g. Claude) and ask
//       for portfolio health, issues, delay analysis, best-fit people, or a full agent run.
// Scope defaults to the first PD (read-only demo) when role/id are not given.
import { runBrief } from "@/lib/agents/orchestrator";
import { company } from "@/lib/data/seed";
import { ensureCompany } from "@/lib/data/store";
import { delayAnalysis } from "@/lib/delay";
import { badRequest, clientIp, parseScope, rateLimited } from "@/lib/guard";
import { projectIssues } from "@/lib/issues";
import { handleMcpGet, handleMcpPost, type McpServer, type McpTool } from "@/lib/mcp";
import { pdRollup, scopedProjects } from "@/lib/metrics";
import { bestFit } from "@/lib/skills";
import { callTool, listTools, servers } from "@/lib/tools/registry";
import type { Scope } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function scopeFrom(req: Request): Scope | null {
  const url = new URL(req.url);
  const role = url.searchParams.get("role") ?? "PD";
  const id = url.searchParams.get("id") ?? company.people.find((p) => p.role === "PD")?.id;
  return parseScope(role, id);
}

function toolServer(name: string, scope: Scope): McpServer {
  return {
    name: `podpilot-${name}`,
    version: "1.0.0",
    instructions: `Fictional demo data. Scope: ${scope.role} ${scope.id}. Write tools are not exposed; they run only after a manager approves in PodPilot.`,
    tools: () =>
      listTools(name)
        .filter((t) => !t.write)
        .map((t) => ({
          name: t.name.split(".")[1],
          description: t.description,
          inputSchema: t.inputSchema,
          call: (args: Record<string, unknown>) => callTool(t.name, args, scope),
        })),
  };
}

const projectArg = { type: "object" as const, properties: { projectId: { type: "string", description: "Project id, e.g. atlas" } }, required: ["projectId"] };

function podpilotServer(scope: Scope, ip: string): McpServer {
  const inScope = (projectId: unknown) => {
    const p = scopedProjects(scope).find((x) => x.id === projectId);
    if (!p) throw new Error(`Project ${String(projectId)} is not in scope (${scopedProjects(scope).map((x) => x.id).join(", ")})`);
    return p.id;
  };
  const tools: McpTool[] = [
    {
      name: "get_portfolio_health",
      description: "Health of every project in scope: status, milestone progress vs plan, forecast, days late, reported vs computed status, and which status rules fired.",
      inputSchema: { type: "object", properties: {} },
      call: () => {
        const rollups = [pdRollup(scope.id)];
        return rollups.map((r) => ({
          pd: r.pd.name,
          daysLate: r.daysLate,
          onTimePct: r.onTimePct,
          projects: r.health.map((h) => ({
            id: h.project.id,
            name: h.project.name,
            status: h.computedStatus,
            reported: h.reportedStatus,
            milestone: h.active.name,
            pctDone: h.active.pctDone,
            pctPlanned: h.active.pctExpected,
            forecast: h.active.forecastDate,
            daysLate: Math.max(0, h.active.slipDays),
            statusRules: h.statusChecks.filter((c) => c.hit).map((c) => `${c.level}: ${c.rule} (${c.actual})`),
          })),
        }));
      },
    },
    {
      name: "get_project_issues",
      description: "Everything a PD should act on for one project: schedule, client promises, reporting, effort, review, over-booking, skills. Each with why (from the data) and the recommended fix.",
      inputSchema: projectArg,
      call: (a) => projectIssues(inScope(a.projectId)).map(({ kind, severity, title, why, fix, evidence }) => ({ kind, severity, title, why, fix, evidence })),
    },
    {
      name: "get_delay_analysis",
      description: "Why a project is late (quantified causes) and recovery options checked with the forecast model (days saved, new forecast, owner).",
      inputSchema: projectArg,
      call: (a) => delayAnalysis(inScope(a.projectId)),
    },
    {
      name: "find_best_fit",
      description: "People ranked for a skill by level, then free capacity.",
      inputSchema: { type: "object", properties: { skill: { type: "string" }, minLevel: { type: "number" } }, required: ["skill"] },
      call: (a) => bestFit(String(a.skill), { minLevel: Number(a.minLevel ?? 1), limit: 8 }).map(({ name, role, level, freePct, allocatedPct }) => ({ name, role, level, freePct, allocatedPct })),
    },
    {
      name: "run_brief",
      description: "Run the full PodPilot agent team (parallel analysts, interviews, evidence critic, correlator, planner, brief writer) for this scope and return the brief. Takes up to a minute.",
      inputSchema: { type: "object", properties: {} },
      call: async () => {
        // A full run makes many model calls: the same per-caller limit as the War Room's run button.
        if (await rateLimited(`run:${ip}`)) throw new Error("Too many runs; try again in a minute.");
        const r = await runBrief(scope, () => {});
        return { mode: r.mode, brief: r.brief, verifiedFindings: r.findings.length, rejectedByCritic: r.rejected.length, risks: r.risks.map((x) => x.headline), actions: r.actions.map((x) => x.title) };
      },
    },
  ];
  return { name: "podpilot", version: "1.0.0", instructions: `PodPilot delivery copilot. Fictional demo company. Scope: ${scope.role} ${scope.id}.`, tools: () => tools };
}

async function resolve(req: Request, params: Promise<{ server: string }>) {
  await ensureCompany();
  const { server } = await params;
  const scope = scopeFrom(req);
  if (!scope) return { error: badRequest("role must be PD with a matching id") };
  if (server === "podpilot") return { server: podpilotServer(scope, clientIp(req)) };
  if (!servers.includes(server)) return { error: badRequest(`Unknown server. Available: podpilot, ${servers.join(", ")}`, 404) };
  return { server: toolServer(server, scope) };
}

export async function GET(req: Request, { params }: { params: Promise<{ server: string }> }) {
  const r = await resolve(req, params);
  return r.error ?? handleMcpGet(r.server!, req);
}

export async function POST(req: Request, { params }: { params: Promise<{ server: string }> }) {
  const r = await resolve(req, params);
  return r.error ?? handleMcpPost(r.server!, req);
}

export async function DELETE() {
  // Stateless server: there is no session to end.
  return new Response(null, { status: 405 });
}
