// Team lead view: "what does my team need from me today?" One project's people, stuck work, review
// queue, load and leave, plus what the agents' interviews surfaced. Same records as the PD view.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar, KpiCard, PageHeader, Panel, ProgressTrack, SegmentBar, StatusPill, ThresholdBars } from "@/components/kit";
import { Burnup } from "@/components/charts/Burnup";
import { burnup } from "@/lib/charts";
import { fmtDate } from "@/components/ui";
import type { RunResult } from "@/lib/agents/orchestrator";
import { company } from "@/lib/data/seed";
import { latestRun } from "@/lib/data/store";
import { leadView, STUCK_AFTER_DAYS } from "@/lib/lead";
import { ensureView } from "@/lib/view";
import { MeetingInbox } from "@/components/MeetingInbox";
import { nDays } from "@/lib/dates";

const SEV_STYLE = { high: "bg-crit/10 text-crit-ink", medium: "bg-warn/15 text-warn-ink", low: "bg-surface-2 text-ink-2", opportunity: "bg-good/10 text-good-ink" } as const;

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { session } = await ensureView();
  const { id } = await params;
  const v = leadView(id);
  if (!v) notFound();
  const { lead, project, pd, pm, health: h, members, stuck, reviews, asks } = v;
  const late = h.active.slipDays > 0;
  const over = members.filter((m) => m.allocationPct > 100);
  const away = members.filter((m) => m.leave.length);
  const waiting = reviews.filter((r) => r.pr.reviewWaitDays > 2);

  // Interview findings from the PD's latest agent run that concern this project.
  const run = await latestRun(`PD:${project.pdId}`, false, session.sessionId);
  const result = run?.result as RunResult | undefined;
  const heard = (result?.findings ?? []).filter((f) => f.projectId === project.id && f.agent === "Chaser Agent");
  const projectHref = `/pd/${project.pdId}/projects/${project.id}`;
  const issueHref = (key: string) => `/pd/${project.pdId}/issues/${encodeURIComponent(key)}`;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Good morning, ${lead.name.split(" ")[0]}`}
        title={`${project.name} team today`}
        subtitle={
          <>
            Tech lead for {project.name} ({project.client}) · PD{" "}
            <Link href={`/pd/${pd.id}`} className="text-accent-ink hover:underline">
              {pd.name}
            </Link>
            {pm ? ` · PM ${pm.name}` : ""} · as of {fmtDate(company.today)}
          </>
        }
        actions={
          <Link href={projectHref} className="rounded-lg border border-line bg-surface px-3.5 py-2 text-sm font-medium text-ink shadow-xs hover:bg-surface-2">
            Open project
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Milestone"
          href={`${projectHref}#status-rules`}
          value={late ? `${nDays(h.active.slipDays)} late` : "On time"}
          tone={late ? "bad" : "good"}
          chip={<StatusPill status={h.computedStatus} />}
          visual={<ProgressTrack done={h.active.pctDone} planned={h.active.pctExpected} />}
          foot={`${h.active.name} · ${h.active.pctDone}% done vs ${h.active.pctExpected}% planned`}
        />
        <KpiCard
          label="Stuck work"
          href="#stuck"
          value={stuck.length}
          tone={stuck.length ? "bad" : "good"}
          chip={stuck.length ? `oldest ${Math.max(...stuck.map((s) => s.days ?? 0))} days` : "nothing stuck"}
          visual={
            stuck.length ? (
              <ThresholdBars
                items={stuck.slice(0, 5).map((s) => ({ key: s.issue.id, label: s.issue.title, value: s.days ?? STUCK_AFTER_DAYS }))}
                threshold={STUCK_AFTER_DAYS}
                unit="days"
                label={`Days stuck per item; line at ${STUCK_AFTER_DAYS} days`}
              />
            ) : undefined
          }
          foot={`Blocked, overdue, or in progress over ${STUCK_AFTER_DAYS} days`}
        />
        <KpiCard
          label="Review wait"
          href="#reviews"
          value={`${h.reviews.medianWaitDays} days`}
          tone={h.reviews.medianWaitDays > 3 ? "bad" : h.reviews.medianWaitDays > 2 ? "warn" : "good"}
          chip={waiting.length ? `${waiting.length} PRs over 2 days` : "flowing"}
          visual={
            reviews.length ? (
              <ThresholdBars items={reviews.slice(0, 5).map((r) => ({ key: r.pr.id, label: r.pr.title, value: r.pr.reviewWaitDays }))} threshold={2} unit="days" label="Days each pull request has waited for review; line at 2 days" />
            ) : undefined
          }
          foot={h.reviews.prCount ? `Median wait · ${h.reviews.prCount} open pull requests` : "No open pull requests"}
        />
        <KpiCard
          label="Team"
          href="#team"
          value={`${members.length} people`}
          tone={over.length ? "warn" : "good"}
          chip={over.length ? `${over.length} over 100%` : "nobody overloaded"}
          visual={
            <SegmentBar
              label="Team by load"
              parts={[
                { label: "Over 100%", value: over.length, color: "var(--crit)" },
                { label: "Fully booked", value: members.filter((m) => m.allocationPct === 100).length, color: "var(--accent)" },
                { label: "Has free time", value: members.filter((m) => m.allocationPct < 100).length, color: "var(--good)" },
              ].filter((x) => x.value > 0)}
            />
          }
          foot={away.length ? `${away.length} with leave coming up` : "No leave booked"}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr] [&>*]:min-w-0">
      <Panel title="What needs you today" subtitle="Issues on your project you can act on. Each one is computed from Jira, GitHub and allocations; open it for the evidence.">
        {asks.length === 0 ? (
          <p className="text-sm text-ink-2">Nothing needs you: on time, nobody overloaded, reviews flowing.</p>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {asks.map((i) => (
              <li key={i.key} className="py-3">
                <Link href={issueHref(i.key)} className="group grid gap-1 sm:grid-cols-[96px_1fr]">
                  <span className={`h-fit w-fit rounded-full px-2 py-0.5 text-[11px] font-semibold ${SEV_STYLE[i.severity]}`}>{i.severity}</span>
                  <span>
                    <span className="block text-sm font-medium text-ink group-hover:text-accent-ink">{i.title}</span>
                    <span className="block text-xs text-ink-2">
                      <strong className="font-medium text-ink">Why:</strong> {i.why}
                    </span>
                    <span className="block text-xs text-ink-2">
                      <strong className="font-medium text-ink">Fix:</strong> {i.fix}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
        <Panel title={`${h.active.name}: progress`} subtitle={`Points done against scope. Likely ${fmtDate(h.active.forecastDate)}, due ${fmtDate(h.active.dueDate)}.`}>
          <Burnup rows={burnup(project.id).rows} today={company.today} due={h.active.dueDate} height={220} />
        </Panel>
      </div>

      {heard.length > 0 && (
        <Panel title="What the team told the agents" subtitle="Found in this morning's interviews, not in any system yet. Worth a word with the person.">
          <ul className="space-y-2">
            {heard.map((f) => (
              <li key={f.id} className="rounded-lg border border-line p-3 text-sm text-ink">
                {f.claim}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <MeetingInbox leadId={lead.id} />

      <div className="grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
        <section id="stuck" className="scroll-mt-6">
          <Panel title="Stuck work" subtitle={`Blocked, overdue client dependencies, or in progress over ${STUCK_AFTER_DAYS} days`}>
            {stuck.length === 0 ? (
              <p className="text-sm text-ink-2">Nothing stuck.</p>
            ) : (
              <ul className="divide-y divide-[var(--line)]">
                {stuck.map((s) => (
                  <li key={s.issue.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm text-ink">
                        {s.issue.jira ? (
                          <a href={s.issue.jira.url} title="Opens the private demo Jira site (sign-in needed)" target="_blank" rel="noreferrer" className="font-medium hover:text-accent-ink">
                            {s.issue.jira.key}
                          </a>
                        ) : (
                          <span className="font-medium">{s.issue.id}</span>
                        )}{" "}
                        <span className="text-ink-2">{s.issue.title}</span>
                      </div>
                      <div className="text-xs text-ink-2">
                        {s.why}
                        {s.owner && (
                          <>
                            {" · "}
                            <Link href={`/people/${s.owner.id}`} className="hover:text-ink">
                              {s.owner.name}
                            </Link>
                          </>
                        )}
                      </div>
                    </div>
                    <span className="tabular rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-ink">{s.days === null ? s.issue.status : `${s.days}d`}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </section>

        <section id="reviews" className="scroll-mt-6">
          <Panel title="Review queue" subtitle={h.reviews.topReviewerSharePct >= 50 ? `${reviews[0]?.reviewer?.name ?? "One person"} reviews ${h.reviews.topReviewerSharePct}% of pull requests` : "Pull requests waiting for review, longest first"}>
            {reviews.length === 0 ? (
              <p className="text-sm text-ink-2">No open pull requests.</p>
            ) : (
              <ul className="divide-y divide-[var(--line)]">
                {reviews.slice(0, 8).map((r) => (
                  <li key={r.pr.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm text-ink">
                        {r.pr.github ? (
                          <a href={r.pr.github.url} target="_blank" rel="noreferrer" className="font-medium hover:text-accent-ink">
                            {r.pr.title}
                          </a>
                        ) : (
                          <span className="font-medium">{r.pr.title}</span>
                        )}
                      </div>
                      <div className="text-xs text-ink-2">
                        by {r.author?.name ?? "?"} · reviewer {r.reviewer?.name ?? "?"}
                      </div>
                    </div>
                    <span className={`tabular rounded-full px-2 py-0.5 text-xs font-medium ${r.pr.reviewWaitDays > 3 ? "bg-crit/10 text-crit-ink" : "bg-surface-2 text-ink"}`}>{r.pr.reviewWaitDays}d</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </section>
      </div>

      <section id="team" className="scroll-mt-6">
        <Panel title="Team load and leave" subtitle="Everyone booked on the project, with their other projects" pad={false}>
          <div className="overflow-x-auto">
            <table className="tabular w-full min-w-[720px] text-left text-sm">
              <thead className="bg-surface-2 text-xs text-ink-2">
                <tr>
                  {["Person", "Booked", "Also on", "Open items", "Stuck", "Reviews owed", "Leave"].map((c) => (
                    <th key={c} className="px-5 py-2.5 font-medium">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {members
                  .sort((a, b) => b.allocationPct - a.allocationPct)
                  .map((m) => (
                    <tr key={m.person.id} className="hover:bg-surface-2/60">
                      <td className="px-5 py-2.5">
                        <Link href={`/people/${m.person.id}`} className="flex items-center gap-2 hover:text-accent-ink">
                          <Avatar name={m.person.name} size={24} />
                          <span>
                            <span className="block font-medium text-ink">{m.person.name}</span>
                            <span className="block text-[11px] text-ink-2">{m.person.role}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="px-5">
                        <div className="flex items-center gap-2">
                          <span className="h-1.5 w-16 rounded-full bg-surface-2">
                            <span className={`block h-1.5 rounded-full ${m.allocationPct > 100 ? "bg-crit" : "bg-accent"}`} style={{ width: `${Math.min(100, m.allocationPct)}%` }} />
                          </span>
                          <span className={m.allocationPct > 100 ? "font-semibold text-crit-ink" : "text-ink"}>{m.allocationPct}%</span>
                        </div>
                      </td>
                      <td className="px-5 text-xs text-ink-2">{m.otherProjects.length ? m.otherProjects.map((o) => `${o.name} ${o.pct}%`).join(", ") : "—"}</td>
                      <td className="px-5 text-ink">{m.openItems}</td>
                      <td className={`px-5 ${m.stuck ? "font-semibold text-crit-ink" : "text-ink-2"}`}>{m.stuck || "—"}</td>
                      <td className={`px-5 ${m.reviewsOwed > 2 ? "font-semibold text-warn-ink" : "text-ink-2"}`}>{m.reviewsOwed || "—"}</td>
                      <td className="px-5 text-xs text-ink">{m.leave.length ? m.leave.map((l) => `${fmtDate(l.from)} – ${fmtDate(l.to)}`).join(", ") : "—"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </section>
    </div>
  );
}
