import Link from "next/link";
import { approvalsOf, ensureView } from "@/lib/view";
import { notFound } from "next/navigation";
import { LandingForecast } from "@/components/charts/LandingForecast";
import { TeamLoad } from "@/components/charts/People";
import { PortfolioVelocity, StatusDonut } from "@/components/charts/Portfolio";
import { KpiCard, PageHeader, Panel, SegmentBar, Sparkline, StatusPill } from "@/components/kit";
import { projectColors } from "@/components/PdNav";
import { IssuesPanel } from "@/components/IssuesPanel";
import { ProjectCard } from "@/components/ProjectCard";
import { portfolioIssues } from "@/lib/issues";
import { fmtDate } from "@/components/ui";
import { blockers, landingForecast, portfolioVelocity, statusMix, teamLoad } from "@/lib/charts";
import { company } from "@/lib/data/seed";
import { latestRun } from "@/lib/data/store";
import { LatestBrief } from "@/components/LatestBrief";
import { LendingInbox } from "@/components/Escalations";
import { StatusRules } from "@/components/StatusRules";
import { pdRollup } from "@/lib/metrics";
import { nameMap } from "@/lib/records";
import { nDays } from "@/lib/dates";

export default async function PdOverview({ params }: { params: Promise<{ id: string }> }) {
  const { session } = await ensureView();
  const { id } = await params;
  const pd = company.people.find((p) => p.id === id && p.role === "PD");
  if (!pd) notFound();

  const r = pdRollup(id);
  const ids = r.health.map((h) => h.project.id);
  const colors = projectColors(id);
  const colorOf = (pid: string) => colors.find((c) => c.id === pid)?.color ?? "var(--axis)";
  const names = nameMap();
  const rows = landingForecast(ids);
  const block = blockers(ids);
  const load = teamLoad(ids);
  const pv = portfolioVelocity(ids);
  const totals = pv.map((w) => Number(w.total));
  const thisWeek = totals[totals.length - 1];
  const lastWeek = totals[totals.length - 2] ?? 0;
  const change = lastWeek ? Math.round(((thisWeek - lastWeek) / lastWeek) * 100) : 0;
  const late = rows.filter((x) => x.slipDays > 0);
  const over = load.filter((l) => l.total > 100);
  const kinds = ["Overdue dependency", "Critical bug", "Waiting for review", "Blocked"] as const;
  const kindColor = { "Overdue dependency": "var(--crit)", "Critical bug": "var(--serious)", "Waiting for review": "var(--warn)", Blocked: "var(--ink-2)" };
  const gaps = r.health.filter((h) => h.reportedStatus !== h.computedStatus);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Good morning, ${pd.name.split(" ")[0]}`}
        title="Delivery overview"
        subtitle={`${ids.length} projects · ${load.length} people · as of ${fmtDate(company.today)}`}
        actions={
          <>
            <Link href={`/pd/${id}/blockers`} className="rounded-lg border border-line bg-surface px-3.5 py-2 text-sm font-medium text-ink shadow-xs hover:bg-surface-2">
              View blockers
            </Link>
            <Link href={`/pd/${id}/agents?run=1`} className="rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-white shadow-sm hover:opacity-90">
              Run agent team
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Projects needing attention"
          href="#status-rules"
          value={`${r.red + r.amber} of ${r.health.length}`}
          tone={r.red ? "bad" : r.amber ? "warn" : "good"}
          chip={r.red ? `${r.red} red · ${r.amber} amber` : r.amber ? `${r.amber} amber` : "all green"}
          visual={
            <SegmentBar
              label="Projects by status"
              parts={[
                { label: "Red", value: r.red, color: "var(--crit)" },
                { label: "Amber", value: r.amber, color: "var(--warn)" },
                { label: "Green", value: r.health.length - r.red - r.amber, color: "var(--good)" },
              ]}
            />
          }
          foot="From fixed rules on the data · see how below"
        />
        <KpiCard
          label="Milestones on time"
          href={`/pd/${id}/projects`}
          value={`${rows.length - late.length} of ${rows.length}`}
          tone={late.length ? "warn" : "good"}
          chip={late.length ? `${nDays(r.daysLate)} late in total` : "all on time"}
          visual={
            <div className="space-y-1.5">
              {rows.map((x) => (
                <div key={x.projectId} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 text-ink-2">
                    <span className="size-2 rounded-full" style={{ background: colorOf(x.projectId) }} />
                    {x.name}
                  </span>
                  <span className={`tabular font-medium ${x.slipDays > 0 ? "text-crit-ink" : "text-good-ink"}`}>{x.slipDays > 0 ? `+${x.slipDays}d` : "on time"}</span>
                </div>
              ))}
            </div>
          }
        />
        <KpiCard
          label="Open blockers"
          href={`/pd/${id}/blockers`}
          value={block.length}
          tone={block.length ? "bad" : "good"}
          chip={block.some((b) => b.ageDays) ? `oldest ${Math.max(...block.map((b) => b.ageDays ?? 0))}d` : undefined}
          visual={<SegmentBar label="Blockers by type" parts={kinds.map((k) => ({ label: k.replace("Overdue dependency", "Dependency").replace("Waiting for review", "Review"), value: block.filter((b) => b.kind === k).length, color: kindColor[k] }))} />}
        />
        <KpiCard
          label="Points this week"
          href={`/pd/${id}/agents`}
          value={thisWeek}
          tone={change >= 0 ? "good" : "warn"}
          chip={lastWeek ? `${change >= 0 ? "▲" : "▼"} ${Math.abs(change)}% vs last week` : undefined}
          visual={<Sparkline values={totals} label="Points completed per week, last 8 weeks" />}
          foot={`All projects · last week ${lastWeek} pts`}
        />
      </div>

      <LendingInbox pdId={id} names={names} />

      <LatestBrief approvals={approvalsOf(session, (pid) => company.people.find((p) => p.id === pid)?.name)} run={await latestRun(`PD:${id}`, false, session.sessionId)} agentsHref={`/pd/${id}/agents`} colorOf={colorOf} names={names} />

      <IssuesPanel decisions={Object.fromEntries(session.decisions.map((d) => [d.key, { status: d.status, ticket: d.ticket }]))} issues={portfolioIssues(ids)} projectIds={ids} pdId={id} colorOf={colorOf} />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2 [&>section]:h-full">
          <LandingForecast rows={rows} today={company.today} links={Object.fromEntries(ids.map((p) => [p, `/pd/${id}/projects/${p}`]))} />
        </div>
        <Panel title="Work status" subtitle="Story points in active milestones">
          <StatusDonut mix={statusMix(ids)} height={170} />
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Delivery velocity" subtitle="Points completed per week, by project" className="xl:col-span-2">
          <PortfolioVelocity rows={pv} projects={colors} />
        </Panel>
        <Panel
          title="Team load"
          subtitle={over.length ? `${over.length} people over 100%` : "Nobody over 100%"}
          action={
            <Link href={`/pd/${id}/people`} className="text-xs font-medium text-accent-ink hover:underline">
              View all
            </Link>
          }
        >
          <TeamLoad rows={load} projects={colors} limit={6} />
        </Panel>
      </div>

      <div>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-[15px] font-semibold text-ink">Projects</h2>
          <Link href={`/pd/${id}/projects`} className="text-xs font-medium text-accent-ink hover:underline">
            All projects
          </Link>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {r.health.map((h) => (
            <ProjectCard key={h.project.id} h={h} pdId={id} names={names} color={colorOf(h.project.id)} />
          ))}
        </div>
      </div>

      <StatusRules health={r.health} pdId={id} />

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel
          title="Top blockers"
          subtitle="Oldest first"
          className="xl:col-span-2"
          action={
            <Link href={`/pd/${id}/blockers`} className="text-xs font-medium text-accent-ink hover:underline">
              View all {block.length}
            </Link>
          }
        >
          <ul className="divide-y divide-[var(--line)]">
            {block.slice(0, 5).map((b) => (
              <li key={b.id} className="flex items-center gap-3 py-2.5">
                <span className="size-2 shrink-0 rounded-full" style={{ background: kindColor[b.kind] }} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-ink">
                    {b.url ? (
                      <a href={b.url} title={b.url.includes("atlassian.net") ? "Opens the private demo Jira site (sign-in needed)" : undefined} target="_blank" rel="noreferrer" className="font-medium hover:text-accent-ink">
                        {b.id}
                      </a>
                    ) : (
                      <span className="font-medium">{b.id}</span>
                    )}{" "}
                    <span className="text-ink-2">{b.title}</span>
                  </div>
                  <div className="text-xs text-ink-2">
                    {b.kind} · {company.projects.find((p) => p.id === b.projectId)?.name} · {company.people.find((p) => p.id === b.ownerId)?.name}
                  </div>
                </div>
                <span className="tabular rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-ink">{b.ageDays === null ? "open" : `${b.ageDays}d`}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Reported vs actual" subtitle="Your last weekly status against the data">
          {gaps.length ? (
            <ul className="space-y-3">
              {gaps.map((h) => (
                <li key={h.project.id} className="rounded-lg border border-line p-3">
                  <div className="mb-2 text-sm font-medium text-ink">{h.project.name}</div>
                  <div className="flex items-center gap-2 text-xs text-ink-2">
                    <StatusPill status={h.reportedStatus} /> <span aria-hidden="true">→</span> <StatusPill status={h.computedStatus} />
                  </div>
                  <div className="mt-1.5 text-[11px] text-ink-2">Reported → computed from Jira, GitHub and plan</div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-2">Your reports match the data.</p>
          )}
        </Panel>
      </div>
    </div>
  );
}
