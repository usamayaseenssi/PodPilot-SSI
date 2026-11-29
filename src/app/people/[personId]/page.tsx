import Link from "next/link";
import { ensureView } from "@/lib/view";
import { notFound } from "next/navigation";
import { Avatar, KpiCard, PageHeader, Panel } from "@/components/kit";
import { fmtDate } from "@/components/ui";
import { company } from "@/lib/data/seed";
import { portfolioIssues } from "@/lib/issues";
import { allocationPct } from "@/lib/metrics";
import { Gauge } from "@/components/charts/Gauge";
import { personCapacity, skillWeight } from "@/lib/math/capacity";
import { daysBetween } from "@/lib/dates";
import { latestRun } from "@/lib/data/store";
import type { AgentEvent } from "@/lib/types";

const COLORS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s6)"];

export default async function PersonPage({ params }: { params: Promise<{ personId: string }> }) {
  const { session } = await ensureView();
  const { personId } = await params;
  const p = company.people.find((x) => x.id === personId);
  if (!p) notFound();

  const allocs = company.allocations.filter((a) => a.personId === p.id);
  const total = allocationPct(p.id);
  const projectOf = (id: string) => company.projects.find((x) => x.id === id)!;
  const manager = company.people.find((x) => x.id === p.managerId);
  const reports = company.people.filter((x) => x.managerId === p.id);
  const issues = company.issues.filter((i) => i.assigneeId === p.id).sort((a, b) => (a.status === "Done" ? 1 : 0) - (b.status === "Done" ? 1 : 0));
  const open = issues.filter((i) => i.status !== "Done");
  const authored = company.pullRequests.filter((x) => x.authorId === p.id);
  const reviewed = company.pullRequests.filter((x) => x.reviewerId === p.id);
  const leave = (company.leave ?? []).filter((l) => l.personId === p.id && l.recorded);
  const mentions = portfolioIssues(company.projects.map((x) => x.id)).filter((i) => i.evidence.includes(p.id) || i.title.includes(p.name));
  const skillRows = [...(p.skillRows ?? [])].map((r) => ({ ...r, weight: skillWeight(r) })).sort((a, b) => b.weight - a.weight);
  const cap = personCapacity(p.id);
  const realPct = Math.round(cap.perProject.reduce((s, x) => s + x.effective, 0) * 100);
  const ago = (d: string) => {
    const days = daysBetween(d, company.today);
    return days <= 31 ? "this month" : days < 365 ? `${Math.round(days / 30)} months ago` : `${Math.round(days / 365)} years ago`;
  };
  const pdHref = (projectId: string) => `/pd/${projectOf(projectId).pdId}/projects/${projectId}`;
  // What the agents recorded about this person: their interviews in the latest run of each PD they
  // work for (this visitor's run if they made one, otherwise the shared 08:00 run).
  const pdIds = [...new Set(allocs.map((a) => projectOf(a.projectId).pdId))];
  const runs = await Promise.all(pdIds.map((pd) => latestRun(`PD:${pd}`, true, session.sessionId).catch(() => null)));
  const transcript = runs
    .flatMap((r) => ((r?.events ?? []) as AgentEvent[]).filter((e) => e.type === "message" && String((e.data as { conversationId?: string } | undefined)?.conversationId ?? "").startsWith(`CONV-${p.id}-`)))
    .map((e) => {
      const asked = e.message.startsWith("To ");
      const prefix = asked ? `To ${p.name}: ` : `${p.name}: `;
      return { who: asked ? "Chaser Agent" : p.name, text: e.message.startsWith(prefix) ? e.message.slice(prefix.length) : e.message };
    });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Person"
        title={
          <span className="flex items-center gap-3">
            <Avatar name={p.name} size={44} /> {p.name}
          </span>
        }
        subtitle={
          <span>
            {p.role}
            {p.level ? ` · level ${p.level}` : ""} · {p.location}
            {manager && (
              <>
                {" "}
                · reports to{" "}
                <Link href={`/people/${manager.id}`} className="text-accent-ink hover:underline">
                  {manager.name}
                </Link>
              </>
            )}
            {p.email ? ` · ${p.email}` : ""}
            {p.employeeId && (
              <span className="mt-1 block text-xs">
                {p.employeeId} · {p.department} · FTE {p.fte ?? 1} · joined {p.joinDate ? new Date(`${p.joinDate}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }) : "n/a"}
              </span>
            )}
          </span>
        }
      />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiCard
          label="Booked"
          value={`${total}%`}
          tone={total > 100 ? "bad" : total < 80 ? "warn" : "good"}
          chip={total > 100 ? "over-booked" : total < 80 ? `${100 - total}% free` : "full"}
          visual={
            <div className="flex items-center gap-3">
              <Gauge value={total} max={150} size={78} label="booked" />
              <Gauge value={realPct} max={100} size={78} label="real work" warn={200} danger={200} />
            </div>
          }
          foot={cap.projects > 1 ? `${cap.projects} projects: ${Math.round(cap.focus * 100)}% focus, so ${realPct}% of a person turns into work` : `FTE ${cap.fte}`}
        />
        <KpiCard label="Open issues" value={open.length} foot={`${issues.length - open.length} done`} />
        <KpiCard label="Pull requests" value={authored.length} foot={`${reviewed.length} reviewed`} />
        <KpiCard label="Flagged in issues" value={mentions.length} tone={mentions.length ? "warn" : "good"} />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Allocation" subtitle="Share of time by project" className="xl:col-span-2">
          <div className="relative flex h-6 gap-[2px] overflow-hidden rounded-lg bg-surface-2" role="img" aria-label={allocs.map((a) => `${projectOf(a.projectId).name} ${a.pct}%`).join(", ")}>
            {allocs.map((a, i) => (
              <span key={a.projectId} style={{ width: `${(a.pct / Math.max(100, total)) * 100}%`, background: COLORS[i % 6] }} />
            ))}
            {total > 100 && <span className="absolute inset-y-0 border-l-2 border-ink" style={{ left: `${(100 / total) * 100}%` }} title="100%" />}
          </div>
          <ul className="mt-3 space-y-2">
            {allocs.map((a, i) => (
              <li key={a.projectId} className="flex items-center gap-2 text-sm">
                <span className="size-2.5 rounded-full" style={{ background: COLORS[i % 6] }} />
                <Link href={pdHref(a.projectId)} className="text-ink hover:text-accent-ink">
                  {projectOf(a.projectId).name}
                </Link>
                <span className="text-xs text-ink-2">{projectOf(a.projectId).client}</span>
                <span className="tabular ml-auto font-medium text-ink">{a.pct}%</span>
              </li>
            ))}
            {allocs.length === 0 && <li className="text-sm text-ink-2">Not allocated to a project.</li>}
          </ul>
          {leave.length > 0 && (
            <p className="mt-3 rounded-lg bg-warn/15 px-3 py-2 text-xs text-warn-ink">
              Leave: {leave.map((l) => `${fmtDate(l.from)} – ${fmtDate(l.to)}`).join(", ")}
            </p>
          )}
        </Panel>
        <Panel title="Skills (SSI portal)" subtitle="Self-rating out of 10, last used, years. Weight = rating × recency × experience.">
          <ul className="space-y-2.5">
            {skillRows.map((r) => (
              <li key={r.skill}>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-ink">{r.skill}</span>
                  <span
                    className="tabular rounded px-1.5 py-0.5 text-[11px] font-semibold"
                    style={{ background: `color-mix(in srgb, var(--accent) ${Math.round(r.weight * 85)}%, var(--surface-2))`, color: r.weight > 0.45 ? "white" : "var(--ink)" }}
                    title="Skill weight 0-1"
                  >
                    {r.weight.toFixed(2)}
                  </span>
                </div>
                <div className="mt-1 grid h-2 grid-cols-10 gap-[2px]" role="img" aria-label={`${r.skill} ${r.rating} of 10`}>
                  {Array.from({ length: 10 }, (_, n) => (
                    <span key={n} className="rounded-sm" style={{ background: n < r.rating ? "var(--accent)" : "var(--surface-2)" }} />
                  ))}
                </div>
                <div className="tabular mt-0.5 text-[11px] text-ink-2">
                  {r.rating}/10 · used {ago(r.lastUsed)} · {r.years} yrs
                </div>
              </li>
            ))}
            {skillRows.length === 0 && <li className="text-sm text-ink-2">No skills recorded.</li>}
          </ul>
        </Panel>
      </div>

      {mentions.length > 0 && (
        <Panel title="Issues involving this person">
          <ul className="divide-y divide-[var(--line)]">
            {mentions.map((i) => (
              <li key={i.key} className="py-2.5">
                <Link href={`/pd/${projectOf(i.projectId).pdId}/issues/${encodeURIComponent(i.key)}`} className="text-sm font-medium text-ink hover:text-accent-ink">
                  {i.title}
                </Link>
                <span className="ml-2 text-xs text-ink-2">{projectOf(i.projectId).name}</span>
                <p className="text-xs text-ink-2">{i.fix}</p>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title={`Assigned work (${issues.length})`} pad={false}>
          <div className="max-h-96 overflow-y-auto">
            <table className="tabular w-full text-left text-sm">
              <tbody className="divide-y divide-[var(--line)]">
                {issues.map((i) => (
                  <tr key={i.id}>
                    <td className="px-5 py-2">
                      {i.jira ? (
                        <a href={i.jira.url} target="_blank" rel="noreferrer" className="font-medium text-accent-ink underline-offset-2 hover:underline">
                          {i.id}
                        </a>
                      ) : (
                        i.id
                      )}
                    </td>
                    <td className="text-ink">{i.title}</td>
                    <td className="pr-5 text-right text-xs text-ink-2">{i.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {issues.length === 0 && <p className="px-5 pb-5 text-sm text-ink-2">No issues assigned.</p>}
          </div>
        </Panel>
        <Panel title="What the agents recorded" subtitle="Everything PodPilot noted about this person beyond the records above." className="xl:col-span-2">
          <p className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-ink-2">
            No performance scores or rankings of people. The Chaser only asks about work items that are stuck or overdue, and everyone can see here exactly what was
            recorded. All people in this demo are fictional.
          </p>
          {transcript.length ? (
            <ul className="mt-3 space-y-2">
              {transcript.map((m, i) => (
                <li key={i} className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${m.who === "Chaser Agent" ? "bg-surface-2 text-ink" : "ml-auto bg-accent-wash text-ink"}`}>
                  <span className="block text-[11px] text-ink-2">{m.who}</span>
                  {m.text}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ink-2">No interviews in the latest runs. The Chaser only messages owners of work that is stuck or overdue.</p>
          )}
        </Panel>
        <Panel title={reports.length ? `Team (${reports.length} direct reports)` : "Pull requests"}>
          {reports.length ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {reports.map((r) => (
                <li key={r.id}>
                  <Link href={`/people/${r.id}`} className="flex items-center gap-2 rounded-lg border border-line p-2 text-sm hover:border-accent">
                    <Avatar name={r.name} size={26} />
                    <span className="min-w-0">
                      <span className="block truncate text-ink">{r.name}</span>
                      <span className="block truncate text-[11px] text-ink-2">
                        {r.role} · {allocationPct(r.id)}%
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {[...authored.map((x) => ({ x, as: "author" })), ...reviewed.map((x) => ({ x, as: "reviewer" }))].map(({ x, as }) => (
                <li key={x.id + as} className="flex items-center justify-between gap-2">
                  {x.github ? (
                    <a href={x.github.url} target="_blank" rel="noreferrer" className="text-ink hover:text-accent-ink">
                      {x.title}
                    </a>
                  ) : (
                    <span className="text-ink">{x.title}</span>
                  )}
                  <span className="text-xs text-ink-2">
                    {as} · waited {x.reviewWaitDays}d
                  </span>
                </li>
              ))}
              {authored.length + reviewed.length === 0 && <li className="text-ink-2">No pull requests.</li>}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
