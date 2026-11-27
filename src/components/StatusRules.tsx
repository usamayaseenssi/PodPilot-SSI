// "How is status calculated?" Every Red / Amber / Green in PodPilot comes from these fixed rules,
// applied to the records (Jira, GitHub, timesheets, allocations). No model decides a status.
import Link from "next/link";
import { Panel, StatusPill } from "@/components/kit";
import type { ProjectHealth } from "@/lib/metrics";

function Rules({ h }: { h: ProjectHealth }) {
  const hits = h.statusChecks.filter((c) => c.hit);
  const red = hits.filter((c) => c.level === "Red");
  return (
    <ul className="mt-2 space-y-1 text-xs">
      {hits.length === 0 && <li className="text-good-ink">No rule fired: on time, no blockers or overload, reviews flowing.</li>}
      {(red.length ? red : hits).map((c) => (
        <li key={c.rule} className="flex gap-2">
          <span className={`mt-1 size-1.5 shrink-0 rounded-full ${c.level === "Red" ? "bg-crit" : "bg-warn"}`} aria-hidden="true" />
          <span className="text-ink">
            {c.rule} <span className="text-ink-2">· {c.actual}</span>
          </span>
        </li>
      ))}
      {red.length > 0 && hits.length > red.length && <li className="pl-3.5 text-ink-2">+ {hits.length - red.length} amber signals</li>}
    </ul>
  );
}

/** Full rule table, so anyone can check a status by hand. */
export function RuleTable({ h }: { h: ProjectHealth }) {
  const checks = h.statusChecks;
  const rows = checks;
  return (
    <table className="tabular w-full text-left text-xs">
      <thead className="text-ink-2">
        <tr className="border-b border-line">
          <th className="py-1.5 pr-3 font-medium">Makes it</th>
          <th className="py-1.5 pr-3 font-medium">Rule</th>
          {checks && <th className="py-1.5 font-medium">This project</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((c) => (
          <tr key={c.level + c.rule} className={`border-b border-line last:border-0 ${checks && c.hit ? "font-medium text-ink" : "text-ink-2"}`}>
            <td className="py-1.5 pr-3">
              <span className={`inline-block size-2 rounded-full ${c.level === "Red" ? "bg-crit" : "bg-warn"}`} aria-hidden="true" /> {c.level}
            </td>
            <td className="py-1.5 pr-3">{c.rule}</td>
            {checks && (
              <td className="py-1.5">
                {c.hit ? "✓ " : ""}
                {c.actual}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function StatusRules({ health, pdId }: { health: ProjectHealth[]; pdId: string }) {
  return (
    <Panel
      title="How each status is calculated"
      subtitle="Fixed rules on the records, not a model's opinion. Any Red rule makes a project Red; otherwise any Amber rule makes it Amber; otherwise Green."
    >
      <div id="status-rules" className="grid scroll-mt-6 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {health.map((h) => (
          <Link key={h.project.id} href={`/pd/${pdId}/projects/${h.project.id}#status-rules`} className="rounded-lg border border-line p-3 hover:border-accent">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-ink">{h.project.name}</span>
              <StatusPill status={h.computedStatus} />
            </div>
            <Rules h={h} />
          </Link>
        ))}
      </div>
      <details className="mt-4">
        <summary className="cursor-pointer text-xs font-medium text-accent-ink">See all 8 rules</summary>
        <div className="mt-2">
          <AllRules h={health[0]} />
        </div>
      </details>
    </Panel>
  );
}

/** The rule list without project values (rules are the same for every project). */
function AllRules({ h }: { h?: ProjectHealth }) {
  if (!h) return null;
  return (
    <ul className="space-y-1 text-xs text-ink-2">
      {h.statusChecks.map((c) => (
        <li key={c.level + c.rule} className="flex gap-2">
          <span className={`mt-1 size-1.5 shrink-0 rounded-full ${c.level === "Red" ? "bg-crit" : "bg-warn"}`} aria-hidden="true" />
          <span>
            <strong className="font-medium text-ink">{c.level}</strong> if {c.rule.charAt(0).toLowerCase() + c.rule.slice(1)}
          </span>
        </li>
      ))}
    </ul>
  );
}
