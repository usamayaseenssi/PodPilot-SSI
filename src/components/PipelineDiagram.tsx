// The orchestration pattern as a simple flow: pipeline + parallel fan-out + interviews + critic loop.
const analysts = [
  ["Delivery", "jira · metrics", "var(--s1)"],
  ["Engineering", "github", "var(--s2)"],
  ["Capacity", "people", "var(--s3)"],
  ["Commitments", "comms · jira", "var(--s4)"],
  ["Effort", "effort · metrics", "var(--s5)"],
  ["Status Auditor", "comms · metrics", "var(--s6)"],
];

function Step({ name, note }: { name: string; note: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2">
      <div className="text-sm font-medium text-ink">{name}</div>
      <div className="text-xs text-ink-2">{note}</div>
    </div>
  );
}

const Arrow = () => (
  <div className="self-center text-ink-2" aria-hidden>
    <span className="xl:hidden">↓</span>
    <span className="hidden xl:inline">→</span>
  </div>
);

export function PipelineDiagram() {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface-2 p-4 xl:flex-row xl:items-stretch [&>*]:min-w-0">
      <Step name="Orchestrator" note="plans scope; Scenario agent applies curveballs" />
      <Arrow />
      <div className="rounded-lg border border-dashed border-axis p-2">
        <div className="mb-1 text-xs text-ink-2">6 analysts in parallel</div>
        <div className="grid grid-cols-2 gap-1.5">
          {analysts.map(([n, tools, c]) => (
            <div key={n} className="flex items-center gap-1.5 rounded bg-surface px-2 py-1">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c }} />
              <span className="text-xs text-ink">{n}</span>
              <span className="hidden text-[10px] text-muted xl:inline">{tools}</span>
            </div>
          ))}
        </div>
      </div>
      <Arrow />
      <Step name="Chaser ⇄ Persona" note="interviews owners of stale or blocked work" />
      <Arrow />
      <Step name="Evidence Critic" note="rejects → analyst re-checks (≤2 rounds)" />
      <Arrow />
      <Step name="Risk Correlator" note="joins signals into project risks" />
      <Arrow />
      <Step name="Action Planner" note="owners + what-if staffing" />
      <Arrow />
      <Step name="Brief Writer" note="role-specific, cited" />
    </div>
  );
}
