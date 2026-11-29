import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader, Sparkline, StatusPill } from "@/components/kit";
import { fmtDate } from "@/components/ui";
import { company } from "@/lib/data/seed";
import { nDays, plural } from "@/lib/dates";
import { listReports, reportData, reportKey } from "@/lib/reports";
import { ensureView } from "@/lib/view";

const RANK = { Green: 0, Amber: 1, Red: 2 } as const;

export default async function ReportsPage({ params }: { params: Promise<{ id: string }> }) {
  const { session } = await ensureView();
  const { id } = await params;
  const pd = company.people.find((p) => p.id === id && p.role === "PD");
  if (!pd) notFound();
  const saved = await listReports(session.sessionId).catch(() => []);
  const projects = company.projects.filter((p) => p.pdId === id);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={pd.name} title="Client status reports" subtitle="Drafted from Jira, GitHub and the plan for this week, last week or this month. Review, edit and approve before it goes to the client." />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {projects.map((p) => {
          const r = reportData(p.id, "week");
          const s = saved.find((x) => x.projectId === p.id && x.weekOf === reportKey("week"));
          const last = company.statusReports.find((x) => x.projectId === p.id);
          const active = r.milestones.find((m) => m.state === "active");
          const rosier = last && RANK[last.reportedStatus] < RANK[r.status];
          return (
            <Link key={p.id} href={`/pd/${id}/reports/${p.id}`} className="card flex flex-col gap-3 p-5 hover:border-accent">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-ink">{p.name}</div>
                  <div className="text-xs text-ink-2">{p.client}</div>
                </div>
                <StatusPill status={r.status} />
              </div>

              <div>
                <div className="flex items-baseline justify-between text-xs text-ink-2">
                  <span className="truncate">{r.milestone.name}</span>
                  <span className="tabular shrink-0">
                    <strong className="text-ink">{r.milestone.pctDone}%</strong> · plan {r.milestone.pctPlanned}%
                  </span>
                </div>
                <div className="relative mt-1.5 h-2 rounded-full bg-surface-2" aria-hidden>
                  <div className={`h-2 rounded-full ${r.milestone.pctDone < r.milestone.pctPlanned ? "bg-warn" : "bg-good"}`} style={{ width: `${r.milestone.pctDone}%` }} />
                  <div className="absolute -top-1 h-4 w-0.5 rounded bg-ink" style={{ left: `calc(${r.milestone.pctPlanned}% - 1px)` }} />
                </div>
              </div>

              <div className="grid grid-cols-[1fr_auto] items-end gap-3">
                <div className="text-xs text-ink-2">
                  <div>
                    Likely <strong className="text-ink">{active?.likely ? fmtDate(active.likely) : "—"}</strong>
                    {active?.daysLate && active.daysLate > 0 ? <span className="text-crit-ink"> · {nDays(active.daysLate)} late</span> : <span className="text-good-ink"> · on time</span>}
                  </div>
                  <div className="mt-0.5">
                    {plural(r.delivered.length, "item")} ({r.deliveredPoints} pts) delivered this week
                  </div>
                </div>
                <div className="w-24">
                  <Sparkline values={r.weeks.map((w) => w.points)} height={32} label={`Points per week: ${r.weeks.map((w) => w.points).join(", ")}`} />
                </div>
              </div>

              {rosier && (
                <p className="rounded-md bg-crit/10 px-2.5 py-1.5 text-xs text-crit-ink">
                  Last week said {last!.reportedStatus}; the data now says {r.status}.
                </p>
              )}
              <p className={`mt-auto text-xs font-medium ${s ? "text-good-ink" : "text-accent-ink"}`}>{s ? `✓ This week's report approved (${s.status})` : "Draft ready: review and approve"}</p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
