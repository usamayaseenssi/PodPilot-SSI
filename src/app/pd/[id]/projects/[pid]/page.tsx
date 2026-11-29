import { notFound } from "next/navigation";
import { ensureView } from "@/lib/view";
import { Burnup, VelocityBars } from "@/components/charts/Burnup";
import { StatusDonut } from "@/components/charts/Portfolio";
import { DelayPanel, SkillCoveragePanel } from "@/components/DelayPanel";
import { delayAnalysis } from "@/lib/delay";
import { skillCoverage } from "@/lib/skills";
import { threeWeekAvg } from "@/lib/chart-utils";
import { TeamLoad } from "@/components/charts/People";
import Link from "next/link";
import { PageHeader, StatusPill } from "@/components/kit";
import { projectColors } from "@/components/PdNav";
import { fmtDate } from "@/components/ui";
import { RuleTable } from "@/components/StatusRules";
import { burnup, statusBreakdown, teamLoad, velocityHistory } from "@/lib/charts";
import { company } from "@/lib/data/seed";
import { activeMilestone, projectHealth } from "@/lib/metrics";
import { DriftChart, LandingHistogram, Legend, ScopeChart } from "@/components/charts/Forecast";
import { addDays } from "@/lib/dates";
import { driftSeries, monteCarlo, scopeSeries } from "@/lib/math/forecast";

const STATUS_ORDER = { Blocked: 0, "In Progress": 1, "To Do": 2, Done: 3 } as const;

export default async function ProjectPage({ params }: { params: Promise<{ id: string; pid: string }> }) {
  await ensureView();
  const { id, pid } = await params;
  const project = company.projects.find((p) => p.id === pid && p.pdId === id);
  if (!project) notFound();

  const h = projectHealth(pid);
  const b = burnup(pid);
  const vel = velocityHistory(pid);
  const st = statusBreakdown(pid);
  const m = activeMilestone(pid);
  const name = (x: string) => company.people.find((p) => p.id === x)?.name ?? x;
  const issues = company.issues
    .filter((i) => i.milestoneId === m.id)
    .sort((a, b2) => STATUS_ORDER[a.status] - STATUS_ORDER[b2.status] || b2.points - a.points);
  const prs = company.pullRequests.filter((p) => p.projectId === pid).sort((a, b2) => b2.reviewWaitDays - a.reviewWaitDays);
  const load = teamLoad([pid]);
  const late = h.active.slipDays > 0;
  const mc = monteCarlo(pid);
  const histogram = mc.histogram.map((x) => ({ date: addDays(company.today, x.weeks * 7), pct: Math.round(x.share * 1000) / 10 }));
  const drift = driftSeries(pid);
  const scope = scopeSeries(pid);
  const lastScope = scope[scope.length - 1];
  const addedPct = Math.round(((lastScope.added + lastScope.rework) / Math.max(1, lastScope.baseline)) * 100);
  const driftNow = drift.points[drift.points.length - 1]?.p50 ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <Link href={`/pd/${id}/projects`} className="hover:text-ink">
            Projects
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-3">
            {project.name} <StatusPill status={h.computedStatus} />
          </span>
        }
        subtitle={`${project.client} · ${project.industry}`}
        actions={
          <>
            {project.jira && (
              <a className="rounded-lg border border-line bg-surface px-3.5 py-2 text-sm font-medium text-ink shadow-xs hover:bg-surface-2" href={project.jira.url} target="_blank" rel="noreferrer">
                Jira board
              </a>
            )}
            {project.github && (
              <a className="rounded-lg border border-line bg-surface px-3.5 py-2 text-sm font-medium text-ink shadow-xs hover:bg-surface-2" href={project.github.url} target="_blank" rel="noreferrer">
                GitHub repo
              </a>
            )}
          </>
        }
      />

      <section data-guide="forecast" className="card min-w-0 p-5">
        <div className="grid gap-6 lg:grid-cols-[1fr_240px]">
          <div>
            <h2 className="text-[15px] font-semibold text-balance text-ink">
              {h.active.name} lands {fmtDate(h.active.forecastDate)}
              {h.active.forecastP85 !== h.active.forecastDate ? `–${fmtDate(h.active.forecastP85)}` : ""},{" "}
              {late ? <span className="text-crit-ink">{h.active.slipDays} days after</span> : <span className="text-good-ink">{-h.active.slipDays} days before</span>} its{" "}
              {fmtDate(h.active.dueDate)} due date
            </h2>
            <p className="mt-0.5 mb-4 text-xs text-ink-2">
              Points done against scope. Range: 50% and 85% confidence from 10,000 simulations of the last 4 weeks&apos; pace · confidence {h.active.confidence.level}
              {h.active.confidence.reasons.length ? ` (${h.active.confidence.reasons.join("; ")})` : ""}.
            </p>
            <Burnup rows={b.rows} today={company.today} due={h.active.dueDate} />
          </div>
          <dl className="condensed tabular grid grid-cols-2 content-start gap-x-4 gap-y-4 border-line lg:grid-cols-1 lg:border-l lg:pl-6">
            <div>
              <dt className="text-xs text-ink-2">Done</dt>
              <dd className="text-2xl font-semibold text-ink">
                {h.active.pctDone}% <span className="text-sm font-normal text-ink-2">vs {h.active.pctExpected}% planned</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-2">Remaining</dt>
              <dd className="text-2xl font-semibold text-ink">
                {h.active.totalPoints - h.active.donePoints} <span className="text-sm font-normal text-ink-2">pts</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-2">Velocity</dt>
              <dd className="text-2xl font-semibold text-ink">
                {h.active.velocity} <span className="text-sm font-normal text-ink-2">pts / week</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-2">Days late</dt>
              <dd className={`text-2xl font-semibold ${late ? "text-crit-ink" : "text-good-ink"}`}>{late ? h.active.slipDays : "on time"}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-2">Effort</dt>
              <dd className="text-sm text-ink">
                {h.effortPct}% of planned hours used, {h.progressPct}% complete
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <section className="card min-w-0 p-5">
          <h2 className="text-[15px] font-semibold text-ink">When it lands</h2>
          <p className="mt-0.5 mb-2 text-xs text-ink-2">
            {Math.round(mc.histogram.filter((x) => addDays(company.today, x.weeks * 7) <= h.active.dueDate).reduce((s, x) => s + x.share, 0) * 100)}% of simulations land by the due date.
          </p>
          <LandingHistogram rows={histogram} due={h.active.dueDate} p50={mc.p50Date} p85={mc.p85Date} />
          <Legend items={[{ label: "by due date", color: "var(--accent)" }, { label: "after due date", color: "var(--crit)" }]} />
        </section>
        <section className="card min-w-0 p-5">
          <h2 className="text-[15px] font-semibold text-ink">
            Drift from baseline: {driftNow > 0 ? `+${driftNow} days` : driftNow < 0 ? `${driftNow} days` : "on baseline"}
          </h2>
          <p className="mt-0.5 mb-2 text-xs text-ink-2">
            {drift.ratePerDay > 0.3 ? `Getting later by ${drift.ratePerDay} days per day` : drift.ratePerDay < -0.3 ? `Recovering ${-drift.ratePerDay} days per day` : "Stable over the last week"} · baseline {fmtDate(drift.baselineDue)}
          </p>
          <DriftChart points={drift.points} />
          <Legend items={[{ label: "P50 slip", color: "var(--crit)", line: true }, { label: "up to P85", color: "color-mix(in srgb, var(--crit) 25%, transparent)" }]} />
        </section>
        <section className="card min-w-0 p-5">
          <h2 className="text-[15px] font-semibold text-ink">Scope since baseline: {addedPct > 0 ? `+${addedPct}%` : "unchanged"}</h2>
          <p className="mt-0.5 mb-2 text-xs text-ink-2">
            {lastScope.added} pts added, {lastScope.rework} pts rework on top of {lastScope.baseline} pts planned.
          </p>
          <ScopeChart rows={scope} />
          <Legend items={[{ label: "baseline", color: "var(--s1)" }, { label: "added", color: "var(--s4)" }, { label: "rework", color: "var(--crit)" }, { label: "done", color: "var(--good)", line: true }]} />
        </section>
      </div>

      <section id="status-rules" className="card scroll-mt-6 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">Why {project.name} is {h.computedStatus}</h2>
            <p className="mt-0.5 text-xs text-ink-2">The same 8 rules apply to every project. Any Red rule makes it Red; otherwise any Amber rule makes it Amber; otherwise Green.</p>
          </div>
          <StatusPill status={h.computedStatus} />
        </div>
        <div className="overflow-x-auto">
          <RuleTable h={h} />
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-3 [&>*]:min-w-0">
        <div className="xl:col-span-2">
          <DelayPanel d={delayAnalysis(pid)} />
        </div>
        <SkillCoveragePanel rows={skillCoverage(pid)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <section className="card min-w-0 p-5">
          <h2 className="text-[15px] font-semibold text-ink">Points completed per week</h2>
          <p className="mt-0.5 mb-3 text-xs text-ink-2">Last 8 weeks, all milestones. Dashed line: 3-week average ({threeWeekAvg(vel)} pts).</p>
          <VelocityBars rows={vel} />
        </section>
        <section className="card min-w-0 p-5">
          <h2 className="text-[15px] font-semibold text-ink">Where the milestone&apos;s work is</h2>
          <p className="mt-0.5 mb-4 text-xs text-ink-2">{m.name}, by story points.</p>
          <StatusDonut mix={st} height={150} />
        </section>
        <section className="card min-w-0 p-5">
          <h2 className="text-[15px] font-semibold text-ink">
            Code review: {h.reviews.medianWaitDays} days median wait
          </h2>
          <p className="mt-0.5 mb-4 text-xs text-ink-2">
            {h.reviews.prCount
              ? `${name(h.reviews.topReviewerId)} reviews ${h.reviews.topReviewerSharePct}% of pull requests.`
              : "No pull requests in this period."}
          </p>
          <ul className="space-y-2.5 text-sm">
            {prs.slice(0, 6).map((p) => (
              <li key={p.id}>
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  {p.github ? (
                    <a href={p.github.url} target="_blank" rel="noreferrer" className="min-w-0 truncate text-accent-ink underline-offset-2 hover:underline" title={p.title}>
                      {p.title}
                    </a>
                  ) : (
                    <span className="min-w-0 truncate text-ink" title={p.title}>
                      {p.title}
                    </span>
                  )}
                  <span className={`tabular shrink-0 ${p.reviewWaitDays > 3 ? "font-semibold text-warn-ink" : "text-ink-2"}`}>{p.reviewWaitDays}d</span>
                </div>
                <span className="relative mt-1 block h-2 rounded bg-surface-2">
                  <span className="absolute inset-y-0 left-0 rounded" style={{ width: `${Math.min(100, (p.reviewWaitDays / 7) * 100)}%`, background: p.reviewWaitDays > 3 ? "var(--warn)" : "var(--accent)" }} />
                  <span className="absolute -inset-y-0.5 w-px bg-ink/50" style={{ left: `${(3 / 7) * 100}%` }} aria-hidden />
                </span>
              </li>
            ))}
          </ul>
          {prs.length > 0 && <p className="mt-2 text-xs text-ink-2">Days each pull request has waited for review; scale 0–7 days, line at 3 days.</p>}
        </section>
      </div>

      <section className="card min-w-0 p-5">
        <h2 className="text-[15px] font-semibold text-ink">{m.name}: {issues.length} issues</h2>
        <p className="mt-0.5 mb-4 text-xs text-ink-2">Open work first. Issue keys open the real Jira issue.</p>
        <div className="overflow-x-auto">
          <table className="condensed tabular w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs text-ink-2">
              <tr className="border-b border-line">
                <th className="py-1.5 font-medium">Issue</th>
                <th className="font-medium">Title</th>
                <th className="font-medium">Type</th>
                <th className="font-medium">Status</th>
                <th className="text-right font-medium">Points</th>
                <th className="pl-4 font-medium">Assignee</th>
              </tr>
            </thead>
            <tbody>
              {issues.map((i) => (
                <tr key={i.id} className="border-b border-line last:border-0">
                  <td className="py-1.5">
                    {i.jira ? (
                      <a href={i.jira.url} target="_blank" rel="noreferrer" className="font-medium text-accent-ink underline-offset-2 hover:underline">
                        {i.id}
                      </a>
                    ) : (
                      i.id
                    )}
                  </td>
                  <td className="text-ink">{i.title}</td>
                  <td className={i.type === "Story" ? "text-ink-2" : "font-medium text-ink"}>
                    {i.type}
                    {i.priority === "Critical" ? " · critical" : ""}
                  </td>
                  <td>
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        i.status === "Done" ? "bg-good/10 text-good-ink" : i.status === "In Progress" ? "bg-accent-wash text-accent-ink" : i.status === "Blocked" ? "bg-crit/10 text-crit-ink" : "bg-surface-2 text-ink-2"
                      }`}
                    >
                      {i.status}
                    </span>
                  </td>
                  <td className="text-right text-ink">{i.points}</td>
                  <td className="pl-4 text-ink-2">{name(i.assigneeId)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card min-w-0 p-5">
        <h2 className="text-[15px] font-semibold text-ink">Team on {project.name}</h2>
        <p className="mt-0.5 mb-4 text-xs text-ink-2">Each person&apos;s total allocation, including other projects.</p>
        <TeamLoad rows={load} projects={projectColors(id)} limit={12} />
      </section>
    </div>
  );
}
