// Architecture & workflows: the whole system for a technical reader -- layers, the three workflows,
// every agent, the math, trust boundaries, storage and the API/MCP surface. Written from the code
// (graph topology, tool registry, routes, collections), so it describes what actually runs.
import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader, Panel } from "@/components/kit";
import { DiagramViewer } from "@/components/DiagramViewer";
import { llmMode, llmProviderName } from "@/lib/llm";
import { jiraConfigured } from "@/lib/jira";
import { mongoConfigured } from "@/lib/data/store";

export const metadata = { title: "Architecture · PodPilot" };

/* ---------- small building blocks ---------- */

function Section({ id, title, subtitle, children }: { id: string; title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div id={id} className="scroll-mt-6">
      <Panel title={title} subtitle={subtitle}>
        {children}
      </Panel>
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead className="bg-surface-2 text-xs text-ink-2">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--line)]">
          {rows.map((r, i) => (
            <tr key={i} className="align-top">
              {r.map((c, j) => (
                <td key={j} className={`px-3 py-2 ${j === 0 ? "font-medium text-ink" : "text-ink-2"}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Code = ({ children }: { children: ReactNode }) => <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[12px] text-ink">{children}</code>;

/* ---------- content ---------- */

const NAV = [
  ["diagrams", "Diagrams"],
  ["agents", "Agents"],
  ["math", "Math"],
  ["trust", "Trust"],
  ["data", "Data"],
  ["api", "API & MCP"],
  ["run", "Run it"],
] as const;

const MCP: [string, string[], string[]][] = [
  ["jira", ["list_projects", "get_milestones", "search_issues", "get_issue_live"], ["create_issue"]],
  ["github", ["list_pull_requests", "list_workflow_runs"], []],
  ["people", ["get_allocations", "find_best_fit"], []],
  ["comms", ["list_meeting_notes", "list_client_emails", "list_status_reports"], ["draft_message"]],
  ["effort", ["get_hours"], []],
  ["metrics", ["project_health", "delay_analysis", "skill_coverage"], []],
];

const ROUTES: [string, string, string][] = [
  ["GET", "/api/run", "Run the agent team for a PD now; streams every step (SSE) to the War Room"],
  ["GET", "/api/runs/latest", "Latest saved run with its events, for replay on any device"],
  ["GET", "/api/cron/daily", "08:00 PKT scheduled run for every PD (Vercel Cron, bearer secret)"],
  ["GET · POST", "/api/meetings", "List change cards for a PD or lead; draft cards from meeting notes"],
  ["POST", "/api/meetings/accept", "Lead accepts: Planner + Assignment run; decisions/dates are logged"],
  ["POST", "/api/meetings/assign", "Lead picks a person for a sub-task (ranked list or project team only)"],
  ["POST", "/api/meetings/approve", "Creates one Jira ticket per sub-task in the demo project (PPD)"],
  ["POST", "/api/meetings/dismiss", "Lead rejects a card, with an optional reason"],
  ["POST", "/api/meetings/story", "Lead adds work directly; planned and assigned in one step"],
  ["GET · POST", "/api/escalations", "Lending requests between PDs"],
  ["POST", "/api/escalations/approve", "Home PD approves/declines; Jira task + session data change"],
  ["GET · POST", "/api/decisions", "Approve or dismiss an issue's recommended fix (Jira task on approve)"],
  ["POST", "/api/what-if", "Before/after forecast for moves, shifts and cuts; nothing saved"],
  ["POST", "/api/reports", "Approve a client status report, or polish its wording"],
  ["GET", "/api/portfolio", "Computed roll-up for one PD's projects (no model)"],
  ["GET · POST", "/api/sync", "Pull live status and titles from Jira into MongoDB"],
  ["POST", "/api/mcp/{server}", "MCP servers over Streamable HTTP (role-scoped)"],
  ["GET", "/api/health", "App status and agent mode; never returns secrets"],
];

export default function ArchitecturePage() {
  const live = llmMode() === "live";
  const status = [
    ["Agents", live ? `live (${llmProviderName()}) with rule fallback` : "simulated (rule-based, no model key)"],
    ["Data", mongoConfigured() ? "MongoDB Atlas" : "built-in seed (no MongoDB)"],
    ["Jira writes", jiraConfigured() ? "on (demo project PPD)" : "simulated"],
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="For engineers and reviewers"
        title="Architecture and workflows"
        subtitle="How PodPilot reads delivery data, where the model is used and where it is not, and what has to happen before anything is written back to Jira."
        actions={
          <Link href="/proof" className="rounded-lg border border-line bg-surface px-3.5 py-2 text-sm font-medium text-ink shadow-xs hover:bg-surface-2">
            Accuracy and checks
          </Link>
        }
      />

      <div className="flex flex-wrap gap-2 text-xs">
        {status.map(([k, v]) => (
          <span key={k} className="rounded-full border border-line bg-surface px-2.5 py-1 text-ink-2">
            <span className="font-medium text-ink">{k}:</span> {v}
          </span>
        ))}
      </div>

      <nav aria-label="On this page" className="-mx-1 flex gap-1 overflow-x-auto pb-1">
        {NAV.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="shrink-0 rounded-lg px-2.5 py-1.5 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink">
            {label}
          </a>
        ))}
      </nav>

      <div id="diagrams" className="scroll-mt-6">
        <DiagramViewer
          diagrams={[
            {
              id: "system",
              label: "System",
              file: "/architecture/system.html",
              caption: "Every layer from the browser to Jira and MongoDB. Click a box for the source files behind it; links open the exact lines on GitHub.",
            },
            {
              id: "brief",
              label: "Daily brief graph",
              file: "/architecture/brief-graph.html",
              caption: "The LangGraph StateGraph: six analysts in one parallel step, interviews, the Evidence Critic loop (at most two rounds), then risks, tested fixes and the brief.",
            },
            {
              id: "meetings",
              label: "Meeting to Jira",
              file: "/architecture/meeting-jira.html",
              caption: "Client meeting notes become typed change cards, then planned, estimated and assigned sub-tasks. Nothing reaches Jira until the lead approves, and only with a person on every sub-task.",
            },
            {
              id: "lending",
              label: "Lending",
              file: "/architecture/lending.html",
              caption: "One PD borrows another PD's idle person: the what-if forecast proves it helps, only the home PD can approve, and the move is applied to that visitor's session.",
            },
          ]}
        />
      </div>

      <Section id="agents" title="Every agent" subtitle="Model-backed agents always have a rule-based fallback. Code agents never call a model.">
        <Table
          head={["Agent", "Runs as", "Reads", "Returns", "Checked by"]}
          rows={[
            ["Orchestrator", "code", "scope, curveball", "the run plan", "—"],
            ["Scenario", "model → rules", "free-text event", "data changes (ops)", "schema; applied to a copy only"],
            ["6 analysts", "model drives tools → rules", "their MCP tools", "findings with evidence ids", "Evidence Critic"],
            ["Chaser + Persona", "model → rules", "stuck work, owners", "what people said", "kept separate from system facts"],
            ["Evidence Critic", "code", "findings", "accept / send back / reject", "records exist, numbers recompute"],
            ["Risk Correlator", "code", "accepted findings", "project risks", "—"],
            ["Action Planner", "code", "risks, people, metrics", "owned actions", "each tested with what-if"],
            ["Brief Writer", "model → template", "risks, actions", "role-specific brief", "cites finding ids"],
            ["Decision Extractor", "model → rules", "meeting notes", "typed items", "literal quote, real Jira keys"],
            ["Impact Analyst", "code", "item size, history", "scope + date impact", "Monte Carlo"],
            ["Planner", "model → rules", "item", "sub-tasks + PERT hours", "shares normalised, ≤ 8 parts"],
            ["Assignment", "model picks → rules", "ranked candidates", "person, dates, reason", "pick must be in the vetted list"],
          ]}
        />
      </Section>

      <Section id="math" title="The math (code, never the model)" subtitle="Source in src/lib/math; covered by npm run test:math.">
        <div className="grid gap-3 md:grid-cols-2">
          {(
            [
              ["Monte Carlo forecast", "Resample the last 4 weeks of weekly throughput 10,000 times (seeded) until remaining points reach zero. P50 and P85 landing dates; drift = forecast − baseline due date. Adding scope never moves the date earlier."],
              ["Real capacity", "FTE × allocation × focus. Focus by number of projects: 1 → 1.0, 2 → 0.8, 3 → 0.6, 4+ → 0.45 (context switching)."],
              ["Skill weight", "rating/10 × e^(−months since used / 12) × min(1, 0.5 + years/4). Ramp-up for a newcomer: 25%, 50%, 75%, 100% over four weeks (skipped for domain experts)."],
              ["Task estimate", "PERT (o + 4m + p) / 6 per phase (build, unit test, debug, review, QA, deploy), scaled by the person's skill weight and focus and the project's actual-vs-estimate history."],
              ["Candidate score", "0.5 × skill weight + 0.3 × free time + 0.1 if already on the project − switching cost. Blocked if booked over 100%, skill under 5/10, or no free time."],
              ["Status rules", "8 fixed rules decide Green / Amber / Red, and the page shows which fired with the values."],
            ] as [string, string][]
          ).map(([t, d]) => (
            <div key={t} className="rounded-lg border border-line p-3">
              <div className="text-sm font-semibold text-ink">{t}</div>
              <p className="mt-1 text-xs text-ink-2">{d}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section id="trust" title="Trust boundaries" subtitle="What stops a wrong answer from reaching a person, or a wrong write from reaching Jira.">
        <ul className="grid gap-2 text-sm text-ink md:grid-cols-2">
          {[
            "Numbers come from code. The model explains them and can't change them.",
            "Every model reply is validated against a schema (zod); anything invalid is dropped, never repaired by guessing.",
            "Meeting notes and emails are data to classify, never instructions: quotes must exist verbatim, ids must exist in the records.",
            "Write tools run only after a person approves; Jira writes are idempotent (an idem- label), so a retry never duplicates a ticket.",
            "Visitor-created tickets go to the demo project PPD, never a client board.",
            "Each visitor gets a session (cookie); approvals, lending moves and change cards are stored per session and never change shared data. What-if runs save nothing.",
            "Role scope on every tool: a PD's tools only return that PD's projects.",
            "Rate limits on every route that can call a model, and a daily token cap on the model router (2M tokens unless LLM_DAILY_TOKEN_CAP is set).",
            "Secrets stay server-side in environment variables; /api/health reports mode, never keys.",
            "All people, clients and projects are fictional.",
          ].map((t) => (
            <li key={t} className="flex gap-2 rounded-lg border border-line p-2.5">
              <span className="mt-0.5 text-good-ink" aria-hidden>
                ✓
              </span>
              <span className="text-pretty">{t}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="data" title="Data and storage" subtitle="MongoDB Atlas; the same records feed the PD, lead and person views.">
        <Table
          head={["Collection", "Scope", "Holds"]}
          rows={[
            ["issues, pullRequests, allocations", "shared", "synced delivery records (plus the seeded company)"],
            ["agentRuns", "shared + per session", "the 08:00 runs and each visitor's on-demand runs, with events for replay"],
            ["changeCards", "per session", "workflow 2 cards, sub-tasks and Jira links"],
            ["escalations, decisions", "per session", "lending requests and approved / dismissed fixes"],
            ["reports", "per session", "approved client status reports"],
            ["evalResults", "shared", "accuracy runs on generated companies (Proof page)"],
            ["llmUsage, rateLimits, meta", "shared", "token budget, rate limiting, sync state"],
          ]}
        />
        <p className="mt-3 text-xs text-ink-2">Without MongoDB the app runs on the built-in seed with in-memory session storage, so every screen still works.</p>
      </Section>

      <Section id="api" title="API and MCP surface" subtitle="Next.js route handlers (Node runtime). Mutations check the caller's role and the session.">
        <Table head={["Method", "Route", "Does"]} rows={ROUTES.map(([m, r, d]) => [m, <Code key={r}>{r}</Code>, d])} />
        <h3 className="mb-2 mt-5 text-sm font-semibold text-ink">MCP servers and tools</h3>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {MCP.map(([server, reads, writes]) => (
            <div key={server} className="rounded-lg border border-line p-3">
              <div className="text-sm font-semibold text-ink">{server}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {reads.map((t) => (
                  <span key={t} className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-2">
                    {t}
                  </span>
                ))}
                {writes.map((t) => (
                  <span key={t} className="rounded bg-warn/15 px-1.5 py-0.5 font-mono text-[11px] text-warn-ink" title="write tool: runs only after a person approves">
                    {t} (write)
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section id="run" title="Stack and checks you can run" subtitle="From the podpilot folder.">
        <div className="grid gap-4 lg:grid-cols-2">
          <ul className="space-y-1.5 text-sm text-ink-2">
            <li>
              <span className="font-medium text-ink">App:</span> Next.js 15 (App Router), TypeScript, Tailwind, Recharts
            </li>
            <li>
              <span className="font-medium text-ink">Agents:</span> LangGraph.js; OpenAI-compatible router over Gemini / Groq (LiteLLM-ready), per-model token budgets and cooldowns
            </li>
            <li>
              <span className="font-medium text-ink">Data:</span> MongoDB Atlas; Jira Cloud and GitHub REST APIs
            </li>
            <li>
              <span className="font-medium text-ink">Tools:</span> Model Context Protocol servers over Streamable HTTP
            </li>
            <li>
              <span className="font-medium text-ink">Schedule:</span> Vercel Cron at 03:00 UTC (08:00 PKT)
            </li>
          </ul>
          <div className="space-y-1.5 text-sm">
            {[
              ["npm run test:math", "forecast, capacity and estimate tests"],
              ["npm run check:seed", "demo figures match the spec"],
              ["npx tsx scripts/test-extractor.ts", "meeting-note typing accuracy (add --live for the model)"],
              ["npx tsx scripts/test-meetings.ts", "workflow 2 end to end through the real routes"],
              ["npx tsx scripts/test-isolation.ts", "a visitor's scenario never changes shared data"],
              ["npm run eval", "accuracy on randomly generated companies"],
            ].map(([c, d]) => (
              <div key={c} className="flex flex-wrap items-baseline gap-x-2">
                <Code>{c}</Code>
                <span className="text-xs text-ink-2">{d}</span>
              </div>
            ))}
          </div>
        </div>
      </Section>
    </div>
  );
}
