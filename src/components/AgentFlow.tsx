// Landing-page workflow diagram: both PodPilot flows, with each step marked as an AI agent (model),
// a code step (computed, checkable) or a person (approval). Plain HTML so it wraps on any screen.
import type { CSSProperties, ReactNode } from "react";

type Kind = "ai" | "code" | "person" | "system";
type Node = { kind: Kind; title: string; note?: string; chips?: string[]; loop?: string };

const STYLE: Record<Kind, string> = {
  ai: "border-accent bg-accent text-white shadow-[0_8px_20px_-10px_var(--accent)]",
  code: "border-line bg-surface text-ink",
  person: "border-warn bg-warn/15 text-ink",
  system: "border-dashed border-line bg-surface-2 text-ink",
};

function Badge({ kind }: { kind: Kind }) {
  if (kind === "ai") return <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide">AI agent</span>;
  if (kind === "person") return <span className="rounded bg-warn/30 px-1.5 py-0.5 text-[10px] font-semibold text-warn-ink">You approve</span>;
  if (kind === "code") return <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-ink-2">Code</span>;
  return null;
}

function Step({ n }: { n: Node }) {
  return (
    <div className={`relative min-w-0 rounded-xl border px-3 py-2.5 ${STYLE[n.kind]}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-sm leading-tight font-semibold">{n.title}</span>
        <Badge kind={n.kind} />
      </div>
      {n.note && <p className={`mt-1 text-xs leading-snug ${n.kind === "ai" ? "text-white/85" : "text-ink-2"}`}>{n.note}</p>}
      {n.chips && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {n.chips.map((c) => (
            <span key={c} className={`rounded px-1.5 py-0.5 text-[10px] ${n.kind === "ai" ? "bg-white/15 text-white" : "bg-surface-2 text-ink-2"}`}>
              {c}
            </span>
          ))}
        </div>
      )}
      {n.loop && <p className="mt-1.5 text-[11px] font-medium text-crit">↺ {n.loop}</p>}
    </div>
  );
}

function Arrow() {
  return (
    <span className="flex shrink-0 items-center justify-center text-ink-2" aria-hidden="true">
      <span className="hidden lg:inline">→</span>
      <span className="lg:hidden">↓</span>
    </span>
  );
}

function Lane({ title, when, nodes, offset = 0 }: { title: string; when: ReactNode; nodes: Node[]; offset?: number }) {
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
        <span className="text-xs text-ink-2">{when}</span>
      </div>
      <ol className="mt-3 flex flex-col gap-2 lg:flex-row lg:items-stretch" aria-label={title}>
        {nodes.map((n, i) => (
          <li key={n.title} className="flex flex-col gap-2 lg:min-w-0 lg:flex-1 lg:flex-row">
            <div className="pp-flow-step rounded-xl lg:flex-1" style={{ "--i": i + offset } as CSSProperties}>
              <Step n={n} />
            </div>
            {i < nodes.length - 1 && <Arrow />}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function AgentFlow() {
  return (
    <div className="card space-y-7 p-5 sm:p-6">
      <Lane
        title="Every morning: the delivery brief"
        when="08:00 or on demand · about a minute"
        nodes={[
          { kind: "system", title: "Your tools", note: "Read through MCP servers", chips: ["Jira", "GitHub", "Staffing", "Timesheets", "Client notes"] },
          { kind: "code", title: "Orchestrator", note: "Hands each analyst a task card" },
          { kind: "ai", title: "6 analysts + Chaser", note: "In parallel; the Chaser interviews owners of stuck work", chips: ["Schedule", "Code review", "Capacity", "Promises", "Effort", "Status"] },
          { kind: "code", title: "Evidence Critic", note: "Every id must exist, every number must re-compute", loop: "sends weak findings back" },
          { kind: "code", title: "Correlate + plan", note: "Links risks; tests each fix on the forecast" },
          { kind: "ai", title: "Brief Writer", note: "A short brief, every line cited" },
          { kind: "person", title: "PD", note: "Approves a fix; it becomes a Jira task" },
        ]}
      />
      <Lane
        offset={0.5}
        title="After a client meeting: notes to Jira"
        when="Paste notes · the lead decides"
        nodes={[
          { kind: "system", title: "Meeting notes", note: "Pasted by the PD" },
          { kind: "ai", title: "Decision Extractor", note: "Types each request; quotes must be word for word" },
          { kind: "code", title: "Impact Analyst", note: "Prices each request in days on the forecast" },
          { kind: "person", title: "Lead accepts", note: "Or dismisses it" },
          { kind: "ai", title: "Planner + Assignment", note: "Sub-tasks with estimates; people picked from vetted candidates" },
          { kind: "person", title: "Lead approves", note: "Only when every sub-task has a person" },
          { kind: "system", title: "Jira tickets", note: "Created once, never duplicated" },
        ]}
      />
      <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-4 text-xs text-ink-2">
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded bg-accent" aria-hidden="true" /> AI agent (Claude, through the LiteLLM gateway)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded border border-line bg-surface" aria-hidden="true" /> Code: computes and checks every number
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded border border-warn bg-warn/15" aria-hidden="true" /> A person approves
        </span>
        <span>Agents hand work over with typed, A2A-style messages.</span>
      </div>
    </div>
  );
}
