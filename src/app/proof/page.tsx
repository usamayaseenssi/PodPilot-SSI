import Link from "next/link";
import { KpiCard, PageHeader, Panel } from "@/components/kit";
import { PipelineDiagram } from "@/components/PipelineDiagram";
import { latestEval, recentRuns } from "@/lib/data/store";
import { llmMode, llmProviderName } from "@/lib/llm";
import { listTools, servers } from "@/lib/tools/registry";
import { ensureView } from "@/lib/view";
import fileResults from "../../../eval/results.json";

type TypeScore = { tp: number; fp: number; fn: number; recall: number; precision: number };
type EvalResults = typeof fileResults & { byType: Record<string, TypeScore> };

const TYPE_LABEL: Record<string, string> = {
  slip: "Schedule slip",
  overload: "Over-booking",
  effort: "Effort overrun",
  review: "Review bottleneck",
  watermelon: "Reported green, actually red",
  deps: "Overdue dependencies",
  bugs: "Critical bugs",
  promise: "Promise missing from Jira",
};

const CHECKS = [
  ["npm run check:seed", "Every planted demo figure and per-PD story (52K, 48% vs 70%, Nova green→red, Phoenix SSO, Lyra overspend, Orion clean…)"],
  ["npx tsx scripts/test-isolation.ts", "Parallel runs (a curveball and a normal run) never see each other's data"],
  ["npx tsx scripts/mcp-client-test.ts", "Tool servers and the PodPilot MCP server, with the official MCP SDK client, incl. scope enforcement"],
  ["npm run eval -- 20", "Accuracy on 20 random companies with injected issues and decoys"],
  ["npm run check:data", "Data served from MongoDB and its Jira link coverage"],
  ["npm run check:connections", "MongoDB, Jira, GitHub and the model provider are reachable"],
];

export default async function ProofPage() {
  const { session } = await ensureView();
  const stored = (await latestEval()) as EvalResults | null;
  const ev = (stored ?? fileResults) as EvalResults;
  const runs = await recentRuns(8, session.sessionId);
  const mermaid = `graph LR
  plan --> delivery & engineering & capacity & commitments & effort & status
  delivery & engineering & capacity & commitments & effort & status --> chaser[interviews]
  chaser --> critic
  critic -. rejected .-> recheck --> critic
  critic --> correlate --> plan_actions --> write_brief`;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Proof & audit"
        title="How we know the agents are right"
        subtitle="Accuracy measured on random companies, every check you can run yourself, the MCP servers, and the latest agent runs."
      />

      <section>
        <h2 className="mb-3 text-[15px] font-semibold text-ink">Accuracy on {ev.companies} random companies</h2>
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <KpiCard label="Issues found (recall)" value={`${ev.recall}%`} tone={ev.recall >= 90 ? "good" : "warn"} foot={`${ev.issuesFoundPerCompany} per company`} />
          <KpiCard label="Reports that were real (precision)" value={`${ev.precision}%`} tone={ev.precision >= 90 ? "good" : "warn"} foot={`${ev.falseAlarmsPerCompany} false alarms per company`} />
          <KpiCard label="Issues injected" value={ev.injected} foot={`${ev.decoys} decoys that should not be reported`} />
          <KpiCard label="Mode" value={ev.mode} foot={`seeds ${ev.seeds} · ${new Date(ev.ranAt).toLocaleDateString("en-GB", { timeZone: "Asia/Karachi" })}`} />
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="By issue type" subtitle="Recall bar; precision in the right column" className="xl:col-span-2">
          <ul className="space-y-3">
            {Object.entries(ev.byType).map(([t, s]) => (
              <li key={t} className="grid grid-cols-[170px_1fr_120px] items-center gap-3 text-sm">
                <span className="text-ink">{TYPE_LABEL[t] ?? t}</span>
                <span className="relative h-2.5 rounded-full bg-surface-2">
                  <span className={`absolute inset-y-0 left-0 rounded-full ${s.recall >= 90 ? "bg-accent" : "bg-warn"}`} style={{ width: `${s.recall}%` }} />
                </span>
                <span className="tabular text-right text-xs text-ink-2">
                  <span className="font-semibold text-ink">{s.recall}%</span> found · {s.precision}% real
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-ink-2">
            Method: each company gets 2 PDs, 5 projects and about 30 people. Issues of 8 types are injected at random magnitudes, some just below the thresholds as decoys and some near them,
            where forecast rounding causes honest misses. Ground truth is what was injected; the score is what the agent team reported after the Evidence Critic.
          </p>
        </Panel>
        <Panel title="Every miss and false alarm" subtitle="Nothing hidden">
          <ul className="space-y-1.5 text-xs text-ink-2">
            {[...ev.misses, ...ev.falseAlarms].map((m) => (
              <li key={m} className="rounded bg-surface-2 px-2 py-1">
                {m}
              </li>
            ))}
            {ev.misses.length + ev.falseAlarms.length === 0 && <li>None in this run.</li>}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Checks you can run" subtitle="From the repository root">
          <ul className="space-y-2.5">
            {CHECKS.map(([cmd, what]) => (
              <li key={cmd}>
                <code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs text-ink">{cmd}</code>
                <p className="mt-0.5 text-xs text-ink-2">{what}</p>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Recent agent runs" subtitle={`Agents: ${llmMode() === "live" ? `live via ${llmProviderName()}` : "simulated"} · daily run 08:00 PKT`}>
          <table className="tabular w-full text-left text-xs">
            <thead className="text-ink-2">
              <tr className="border-b border-line">
                <th className="py-1.5 font-medium">When</th>
                <th className="font-medium">Scope</th>
                <th className="font-medium">Trigger</th>
                <th className="text-right font-medium">Findings</th>
                <th className="text-right font-medium">Rejected</th>
                <th className="text-right font-medium">Time</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.at + r.scopeKey} className="border-b border-line last:border-0">
                  <td className="py-1.5 text-ink">{new Date(r.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" })}</td>
                  <td className="text-ink">{r.scopeKey}</td>
                  <td className="text-ink-2">
                    {r.trigger} · {r.mode}
                  </td>
                  <td className="text-right text-ink">{r.findings}</td>
                  <td className="text-right text-ink">{r.rejected}</td>
                  <td className="text-right text-ink-2">{(r.stats.durationMs / 1000).toFixed(1)}s</td>
                </tr>
              ))}
            </tbody>
          </table>
          {runs.length === 0 && <p className="text-sm text-ink-2">No runs saved yet.</p>}
        </Panel>
      </div>

      <Panel title="MCP servers" subtitle="Streamable HTTP (stateless JSON). Write tools are never exposed; they run only after a manager approves.">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-lg border border-accent bg-accent-wash/40 p-3">
            <div className="text-sm font-semibold text-ink">podpilot</div>
            <code className="block truncate text-[11px] text-ink-2">/api/mcp/podpilot?role=PD&amp;id=pd-daniel</code>
            <p className="mt-1 text-xs text-ink-2">get_portfolio_health, get_project_issues, get_delay_analysis, find_best_fit, run_brief</p>
          </div>
          {servers.map((s) => (
            <div key={s} className="rounded-lg border border-line p-3">
              <div className="text-sm font-semibold text-ink">{s}</div>
              <code className="block truncate text-[11px] text-ink-2">/api/mcp/{s}?role=PD&amp;id=pd-daniel</code>
              <p className="mt-1 text-xs text-ink-2">
                {listTools(s)
                  .filter((t) => !t.write)
                  .map((t) => t.name.split(".")[1])
                  .join(", ")}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-ink-2">
          Connect from an MCP client: add a remote server with URL <code className="text-ink">https://&lt;your-deployment&gt;/api/mcp/podpilot?role=PD&amp;id=pd-daniel</code>, then ask “Which project
          is most at risk and why?”
        </p>
      </Panel>

      <Panel
        title="Architecture"
        subtitle="A LangGraph StateGraph; numbers are computed in code, the model reasons about them"
        action={
          <Link href="/architecture" className="shrink-0 text-sm font-medium text-accent-ink hover:underline">
            Full architecture
          </Link>
        }
      >
        <PipelineDiagram />
        <pre className="mt-4 overflow-x-auto rounded-lg bg-surface-2 p-3 text-[11px] text-ink-2">{mermaid}</pre>
      </Panel>
    </div>
  );
}
