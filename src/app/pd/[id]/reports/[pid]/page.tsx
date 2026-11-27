import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/kit";
import { ReportEditor } from "@/components/ReportEditor";
import { company } from "@/lib/data/seed";
import { draftReport, listReports } from "@/lib/reports";
import { ensureView } from "@/lib/view";

export default async function ReportPage({ params }: { params: Promise<{ id: string; pid: string }> }) {
  const { session } = await ensureView();
  const { id, pid } = await params;
  const project = company.projects.find((p) => p.id === pid && p.pdId === id);
  if (!project) notFound();
  const draft = draftReport(pid);
  const saved = (await listReports(session.sessionId).catch(() => [])).find((r) => r.projectId === pid && r.weekOf === company.today) ?? null;
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <Link href={`/pd/${id}/reports`} className="hover:text-ink">
            Status reports
          </Link>
        }
        title={`${project.name}: this week's report`}
        subtitle={`For ${project.client}. Every line comes from the data; edit before approving.`}
      />
      <ReportEditor projectId={pid} draft={draft.text} computedStatus={draft.status} saved={saved} />
    </div>
  );
}
