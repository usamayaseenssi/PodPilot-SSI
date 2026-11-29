import Link from "next/link";
import { ensureView } from "@/lib/view";
import { notFound } from "next/navigation";
import { DecisionPanel } from "@/components/DecisionPanel";
import { DelayPanel, SkillCoveragePanel } from "@/components/DelayPanel";
import { RequestHelpButton } from "@/components/Escalations";
import { PageHeader, Panel, StatusPill } from "@/components/kit";
import { company } from "@/lib/data/seed";
import { delayAnalysis } from "@/lib/delay";
import { canRequestHelp } from "@/lib/escalation";
import { findIssue } from "@/lib/issues";
import { projectHealth } from "@/lib/metrics";
import { describeRecord, nameMap } from "@/lib/records";
import { sessionId } from "@/lib/session";
import { skillCoverage } from "@/lib/skills";
import { listDecisions } from "@/lib/workflow";

const SEV = { high: "bg-crit/10 text-crit-ink", medium: "bg-warn/15 text-warn-ink", low: "bg-surface-2 text-ink-2", opportunity: "bg-good/10 text-good-ink" };
const TYPE_ICON: Record<string, string> = {
  "Jira issue": "◆", Milestone: "◷", "Pull request": "⑂", Person: "☺", "Meeting note": "✎", "Client email": "✉", "Status report": "◐", Interview: "❝", Project: "▣", Record: "•",
};

export default async function IssuePage({ params }: { params: Promise<{ id: string; key: string }> }) {
  await ensureView();
  const { id, key } = await params;
  const issue = findIssue(decodeURIComponent(key));
  if (!issue) notFound();
  const project = company.projects.find((p) => p.id === issue.projectId)!;
  if (project.pdId !== id) notFound();
  const h = projectHealth(project.id);
  const decision = (await listDecisions(await sessionId())).find((d) => d.key === issue.key) ?? null;
  const evidence = [...new Set(issue.evidence)].map(describeRecord);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <span className="flex flex-wrap items-center gap-1.5">
            <Link href={`/pd/${id}`} className="hover:text-ink">
              Overview
            </Link>
            <span aria-hidden="true">/</span>
            <Link href={`/pd/${id}/projects/${project.id}`} className="hover:text-ink">
              {project.name}
            </Link>
            <span aria-hidden="true">/</span>
            <span>Issue</span>
          </span>
        }
        title={issue.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${SEV[issue.severity]}`}>{issue.severity}</span>
            <span>
              {project.name} · {project.client}
            </span>
            <StatusPill status={h.computedStatus} />
          </span>
        }
        actions={
          project.jira && (
            <a href={project.jira.url} title="Opens the private demo Jira site (sign-in needed)" target="_blank" rel="noreferrer" className="rounded-lg border border-line bg-surface px-3.5 py-2 text-sm font-medium text-ink shadow-xs hover:bg-surface-2">
              Open Jira board
            </a>
          )
        }
      />

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Panel title="What the data shows">
            <p className="text-sm text-ink">{issue.why}</p>
            <h3 className="mt-5 mb-3 text-xs font-semibold text-ink-2">Evidence chain ({evidence.length} records)</h3>
            {evidence.length === 0 ? (
              <p className="text-sm text-ink-2">Computed from project-wide data (allocations and effort hours).</p>
            ) : (
              <ol className="relative space-y-3 border-l-2 border-line pl-5">
                {evidence.map((r) => (
                  <li key={r.id} className="relative">
                    <span className="absolute top-1 -left-[29px] flex size-6 items-center justify-center rounded-full border border-line bg-surface text-xs text-accent-ink" aria-hidden="true">
                      {TYPE_ICON[r.type]}
                    </span>
                    <div className="rounded-lg border border-line p-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded bg-surface-2 px-1.5 py-0.5 font-medium text-ink-2">{r.type}</span>
                        <span className="font-mono text-ink-2">{r.id}</span>
                        {r.url && (
                          <a href={r.url} title={r.url.includes("atlassian.net") ? "Opens the private demo Jira site (sign-in needed)" : undefined} target="_blank" rel="noreferrer" className="ml-auto font-medium text-accent-ink hover:underline">
                            Open in {r.url.includes("github") ? "GitHub" : "Jira"} ↗
                          </a>
                        )}
                        {r.href && !r.url && (
                          <Link href={r.href} className="ml-auto font-medium text-accent-ink hover:underline">
                            Open
                          </Link>
                        )}
                      </div>
                      <div className="mt-1 text-sm font-medium text-ink">{r.href && r.type === "Person" ? <Link href={r.href} className="hover:text-accent-ink">{r.title}</Link> : r.title}</div>
                      {r.detail && <p className="mt-0.5 text-xs text-ink-2">{r.detail}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
          {issue.kind === "slip" && <DelayPanel d={delayAnalysis(project.id)} />}
          {issue.kind === "skills" && <SkillCoveragePanel rows={skillCoverage(project.id)} />}
        </div>

        <div className="space-y-6">
          <Panel title="Impact">
            <dl className="tabular grid grid-cols-2 gap-4">
              <div>
                <dt className="text-xs text-ink-2">Status</dt>
                <dd className="mt-1">
                  <Link href={`/pd/${id}/projects/${project.id}#status-rules`} title="See which rules set this status">
                    <StatusPill status={h.computedStatus} />
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-2">Days late</dt>
                <dd className="text-2xl font-semibold text-ink">{Math.max(0, h.active.slipDays)}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-2">Milestone done</dt>
                <dd className="text-lg font-semibold text-ink">
                  {h.active.pctDone}% <span className="text-xs font-normal text-ink-2">/ {h.active.pctExpected}% plan</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-2">Effort</dt>
                <dd className="text-lg font-semibold text-ink">
                  {h.effortPct}% <span className="text-xs font-normal text-ink-2">of hours used</span>
                </dd>
              </div>
            </dl>
          </Panel>
          <Panel title="Recommended fix">
            <DecisionPanel issueKey={issue.key} projectId={project.id} title={issue.title} fix={issue.fix} existing={decision} />
            {canRequestHelp(project.id) && (
              <div className="mt-4 flex items-center justify-between gap-2 rounded-lg bg-surface-2 p-3 text-xs text-ink-2">
                Needs people from another PD?
                <RequestHelpButton projectId={project.id} pdId={id} names={nameMap()} />
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
