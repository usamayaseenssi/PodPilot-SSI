// Landing-page workflow diagram: both PodPilot flows, with each step marked as an AI agent (model),
// a code step (computed, checkable) or a person (approval). Plain HTML so it wraps on any screen:
// a row with drawn connectors on wide screens, a column on phones.
import type { CSSProperties, ReactNode } from "react";

type Kind = "ai" | "code" | "person" | "system";
type Node = { kind: Kind; title: string; note?: string; chips?: string[]; loop?: string };

const STYLE: Record<Kind, string> = {
  ai: "border-accent bg-accent text-white shadow-[0_10px_24px_-12px_var(--accent)]",
  code: "border-line bg-surface text-ink",
  person: "border-warn bg-warn/15 text-ink",
  system: "border-dashed border-axis bg-surface-2 text-ink",
};

function Badge({ kind }: { kind: Kind }) {
  const cls = "rounded px-1.5 py-0.5 text-[10px] font-semibold";
  if (kind === "ai") return <span className={`${cls} bg-white/20 text-white`}>AI agent</span>;
  if (kind === "person") return <span className={`${cls} bg-warn/30 text-warn-ink`}>You approve</span>;
  if (kind === "code") return <span className={`${cls} bg-surface-2 text-ink-2`}>Code</span>;
  return <span className={`${cls} bg-surface text-ink-2`}>Input / output</span>;
}

function Step({ n, i }: { n: Node; i: number }) {
  return (
    <div className={`pp-flow-step flex h-full min-w-0 flex-col rounded-xl border px-3 py-2.5 ${STYLE[n.kind]}`} style={{ "--i": i } as CSSProperties}>
      <span className="text-[13px] leading-tight font-semibold">{n.title}</span>
      <span className="mt-1.5">
        <Badge kind={n.kind} />
      </span>
      {n.note && <p className={`mt-1.5 text-[11.5px] leading-snug ${n.kind === "ai" ? "text-white/85" : "text-ink-2"}`}>{n.note}</p>}
      {n.chips && (
        <div className="mt-2 flex flex-wrap gap-1">
          {n.chips.map((c) => (
            <span key={c} className={`rounded px-1.5 py-0.5 text-[10px] ${n.kind === "ai" ? "bg-white/15 text-white" : "bg-surface text-ink-2"}`}>
              {c}
            </span>
          ))}
        </div>
      )}
      {n.loop && (
        <p className="mt-auto pt-2 text-[11px] font-medium text-crit">
          <span aria-hidden="true">↺ </span>
          {n.loop}
        </p>
      )}
    </div>
  );
}

/** A drawn connector with dashes that flow toward the next step (down on phones, right on wide screens). */
function Arrow() {
  return (
    <span className="flex shrink-0 items-center justify-center py-0.5 lg:w-7 lg:py-0" aria-hidden="true">
      <svg viewBox="0 0 28 14" className="h-3.5 w-7 rotate-90 lg:rotate-0">
        <line x1="1" y1="7" x2="20" y2="7" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" className="pp-dash" />
        <path d="M19 2l7 5-7 5z" fill="var(--accent)" />
      </svg>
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
      <ol className="mt-3 flex flex-col lg:flex-row lg:items-stretch" aria-label={title}>
        {nodes.map((n, i) => (
          <li key={n.title} className="flex flex-col lg:min-w-0 lg:flex-1 lg:flex-row lg:items-stretch">
            <div className="min-w-0 lg:flex-1">
              <Step n={n} i={i + offset} />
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
    <div className="card space-y-8 p-5 sm:p-6">
      <Lane
        title="Every morning: the delivery brief"
        when="08:00 or on demand · about a minute"
        nodes={[
          { kind: "system", title: "Your tools", note: "Jira, GitHub, staffing, timesheets and client notes, through MCP" },
          { kind: "code", title: "Orchestrator", note: "Hands each analyst a task card" },
          { kind: "ai", title: "6 analysts", note: "Work in parallel", chips: ["Schedule", "Code review", "Capacity", "Promises", "Effort", "Status"] },
          { kind: "ai", title: "Chaser", note: "Interviews the owners of stuck work" },
          { kind: "code", title: "Evidence Critic", note: "Ids must exist; numbers must re-compute", loop: "sends weak findings back" },
          { kind: "code", title: "Correlate + plan", note: "Links risks; tests each fix on the forecast" },
          { kind: "ai", title: "Brief Writer", note: "A short brief, every line cited" },
          { kind: "person", title: "Project Director", note: "Approves a fix; it becomes a Jira task" },
        ]}
      />
      <Lane
        offset={0.5}
        title="After a client meeting: notes to Jira"
        when="Paste notes · the team lead decides"
        nodes={[
          { kind: "system", title: "Meeting notes", note: "Pasted by the Project Director" },
          { kind: "ai", title: "Decision Extractor", note: "Types each request; quotes must be word for word" },
          { kind: "code", title: "Impact Analyst", note: "Prices each request in days on the forecast" },
          { kind: "person", title: "Lead accepts", note: "Or dismisses it" },
          { kind: "ai", title: "Planner", note: "Sub-tasks with PERT estimates" },
          { kind: "ai", title: "Assignment", note: "Picks people from candidates code has vetted" },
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
        <span className="flex items-center gap-1.5">
          <svg viewBox="0 0 28 14" className="h-3 w-6" aria-hidden="true">
            <line x1="1" y1="7" x2="20" y2="7" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
            <path d="M19 2l7 5-7 5z" fill="var(--accent)" />
          </svg>
          Typed, A2A-style handoff
        </span>
      </div>
    </div>
  );
}
