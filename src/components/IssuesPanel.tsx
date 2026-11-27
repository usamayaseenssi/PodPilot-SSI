import Link from "next/link";
import { company } from "@/lib/data/seed";
import type { IssueKind, IssueSeverity, ProjectIssue } from "@/lib/issues";

const KIND: Record<IssueKind, { label: string; icon: string }> = {
  slip: { label: "Schedule", icon: "◷" },
  status: { label: "Reporting", icon: "◐" },
  commitment: { label: "Client promise", icon: "✉" },
  effort: { label: "Effort", icon: "⧗" },
  review: { label: "Code review", icon: "⏳" },
  overload: { label: "People", icon: "▲" },
  skills: { label: "Skills", icon: "★" },
  quality: { label: "Quality", icon: "✖" },
  capacity: { label: "Opportunity", icon: "＋" },
};
const SEV: Record<IssueSeverity, string> = {
  high: "bg-crit/10 text-crit-ink",
  medium: "bg-warn/15 text-warn-ink",
  low: "bg-surface-2 text-ink-2",
  opportunity: "bg-good/10 text-good-ink",
};

function evidenceLink(id: string) {
  return company.issues.find((i) => i.id === id)?.jira?.url ?? company.milestones.find((m) => m.id === id)?.jira?.url ?? company.pullRequests.find((p) => p.id === id)?.github?.url;
}

type DecisionMark = { status: "approved" | "dismissed"; ticket?: { key: string; url: string } };

function IssueRow({ i, pdId, decision }: { i: ProjectIssue; pdId: string; decision?: DecisionMark }) {
  const href = `/pd/${pdId}/issues/${encodeURIComponent(i.key)}`;
  return (
    <li className="grid grid-cols-[auto_1fr] gap-3 py-3">
      <span className={`mt-0.5 flex size-7 items-center justify-center rounded-lg text-sm ${SEV[i.severity]}`} aria-hidden="true">
        {KIND[i.kind].icon}
      </span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={href} className={`text-sm font-medium hover:text-accent-ink ${decision?.status === "dismissed" ? "text-ink-2 line-through" : "text-ink"}`}>
            {i.title}
          </Link>
          {decision && (
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${decision.status === "approved" ? "bg-good/10 text-good-ink" : "bg-surface-2 text-ink-2"}`}>
              {decision.status === "approved" ? `✓ Approved${decision.ticket ? ` · ${decision.ticket.key}` : ""}` : "Dismissed"}
            </span>
          )}
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${SEV[i.severity]}`}>
            {i.severity === "opportunity" ? "Opportunity" : `${i.severity[0].toUpperCase()}${i.severity.slice(1)} · ${KIND[i.kind].label}`}
          </span>
        </div>
        {/* Why → Fix as a small flow: what the data shows, then what to do. */}
        <div className="mt-2 grid items-stretch gap-1.5 sm:grid-cols-[1fr_auto_1fr]">
          <div className="rounded-lg bg-surface-2 px-2.5 py-2 text-xs text-ink-2">
            <div className="mb-0.5 text-[10px] font-semibold text-ink-2">WHY · from the data</div>
            {i.why}
          </div>
          <div className="hidden items-center text-ink-2 sm:flex" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </div>
          <Link href={href} className={`rounded-lg px-2.5 py-2 text-xs transition hover:ring-2 hover:ring-[var(--accent)] ${i.severity === "opportunity" ? "bg-good/10 text-good-ink" : "bg-accent-wash text-accent-ink"}`}>
            <div className="mb-0.5 text-[10px] font-semibold">FIX · do this {decision ? "" : "→ approve, edit or dismiss"}</div>
            {i.fix}
          </Link>
        </div>
        {i.evidence.some(evidenceLink) && (
          <p className="mt-1 flex flex-wrap gap-x-2 text-[11px]">
            {i.evidence
              .filter(evidenceLink)
              .slice(0, 4)
              .map((e) => (
                <a key={e} href={evidenceLink(e)} target="_blank" rel="noreferrer" className="font-medium text-accent-ink hover:underline">
                  {e}
                </a>
              ))}
          </p>
        )}
      </div>
    </li>
  );
}

/** Issues grouped by project: important ones shown, minor ones folded away (no client JS needed). */
export function IssuesPanel({
  issues,
  projectIds,
  pdId,
  colorOf,
  decisions = {},
}: {
  issues: ProjectIssue[];
  projectIds: string[];
  pdId: string;
  colorOf: (id: string) => string;
  decisions?: Record<string, DecisionMark>;
}) {
  const counts = { high: issues.filter((i) => i.severity === "high").length, medium: issues.filter((i) => i.severity === "medium").length };
  return (
    <section className="card min-w-0 p-5">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold text-ink">Needs your attention</h2>
          <p className="mt-0.5 text-xs text-ink-2">
            {counts.high} high · {counts.medium} medium, found in Jira, GitHub, people, timesheets and client comms. Each one has the evidence and a fix.
          </p>
        </div>
      </div>
      {/* Issue types at a glance */}
      <div className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-5 xl:grid-cols-9">
        {(Object.keys(KIND) as IssueKind[]).map((k) => {
          const list = issues.filter((i) => i.kind === k);
          const hi = list.filter((i) => i.severity === "high").length;
          return (
            <div key={k} className={`rounded-lg border p-2.5 text-center ${list.length ? "border-line" : "border-dashed border-line opacity-50"}`} title={list.map((i) => i.title).join(" / ")}>
              <div className={`mx-auto flex size-7 items-center justify-center rounded-lg text-sm ${hi ? SEV.high : list.length ? SEV.medium : SEV.low}`} aria-hidden="true">
                {KIND[k].icon}
              </div>
              <div className="tabular mt-1 text-lg leading-none font-semibold text-ink">{list.length}</div>
              <div className="mt-0.5 truncate text-[10px] text-ink-2">{KIND[k].label}</div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-x-8 lg:grid-cols-2">
        {projectIds.map((pid) => {
          const list = issues.filter((i) => i.projectId === pid);
          const important = list.filter((i) => i.severity === "high" || i.severity === "medium");
          // Top 3 per project up front; everything else one click away.
          const main = important.slice(0, 3);
          const rest = [...important.slice(3), ...list.filter((i) => !(i.severity === "high" || i.severity === "medium"))];
          const p = company.projects.find((x) => x.id === pid)!;
          return (
            <div key={pid} className="min-w-0 border-t border-line pt-3">
              <Link href={`/pd/${pdId}/projects/${pid}`} className="flex items-center gap-2 text-sm font-semibold text-ink hover:text-accent-ink">
                <span className="size-2.5 rounded-full" style={{ background: colorOf(pid) }} />
                {p.name}
                <span className="font-normal text-ink-2">· {list.length ? `${important.length} to act on` : "no issues"}</span>
              </Link>
              <ul className="divide-y divide-[var(--line)]">
                {main.map((i, n) => (
                  <IssueRow key={n} i={i} pdId={pdId} decision={decisions[i.key]} />
                ))}
              </ul>
              {main.length === 0 && <p className="py-3 text-xs text-good-ink">Nothing urgent on this project.</p>}
              {rest.length > 0 && (
                <details className="pb-2">
                  <summary className="cursor-pointer py-1 text-xs font-medium text-ink-2 hover:text-ink">
                    {rest.length} more {rest.length === 1 ? "item" : "items"} (lower priority and opportunities)
                  </summary>
                  <ul className="divide-y divide-[var(--line)]">
                    {rest.map((i, n) => (
                      <IssueRow key={n} i={i} pdId={pdId} decision={decisions[i.key]} />
                    ))}
                  </ul>
                </details>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
