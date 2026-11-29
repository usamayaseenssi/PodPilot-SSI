import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/kit";
import { ReportEditor } from "@/components/ReportEditor";
import { ReportView } from "@/components/ReportView";
import { company } from "@/lib/data/seed";
import { draftReport, listReports, parsePeriod, PERIODS, reportData, reportKey } from "@/lib/reports";
import { ensureView } from "@/lib/view";

export default async function ReportPage({ params, searchParams }: { params: Promise<{ id: string; pid: string }>; searchParams: Promise<{ period?: string }> }) {
  const { session } = await ensureView();
  const { id, pid } = await params;
  const period = parsePeriod((await searchParams).period);
  const project = company.projects.find((p) => p.id === pid && p.pdId === id);
  if (!project) notFound();
  const data = reportData(pid, period);
  const draft = draftReport(pid, period);
  const saved = (await listReports(session.sessionId).catch(() => [])).find((r) => r.projectId === pid && r.weekOf === reportKey(period)) ?? null;
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <Link href={`/pd/${id}/reports`} className="hover:text-ink">
            Status reports
          </Link>
        }
        title={`${project.name}: client report`}
        subtitle={`For ${project.client}. Every figure comes from Jira, GitHub and the plan; edit the text before approving.`}
        actions={
          <nav aria-label="Report period" className="flex rounded-lg border border-line bg-surface p-0.5">
            {PERIODS.map((p) => (
              <Link
                key={p.id}
                href={`/pd/${id}/reports/${pid}${p.id === "week" ? "" : `?period=${p.id}`}`}
                aria-current={p.id === period ? "page" : undefined}
                className={`rounded-md px-3 py-1.5 text-sm ${p.id === period ? "bg-accent-wash font-medium text-accent-ink" : "text-ink-2 hover:text-ink"}`}
              >
                {p.label}
              </Link>
            ))}
          </nav>
        }
      />
      <div className="grid gap-6 2xl:grid-cols-[1.15fr_1fr] [&>*]:min-w-0">
        <ReportView r={data} projectName={project.name} />
        <ReportEditor key={period} projectId={pid} period={period} draft={draft.text} computedStatus={draft.status} saved={saved} />
      </div>
    </div>
  );
}
