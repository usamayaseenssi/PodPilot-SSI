import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader, StatusPill } from "@/components/kit";
import { company } from "@/lib/data/seed";
import { projectHealth } from "@/lib/metrics";
import { listReports } from "@/lib/reports";
import { ensureView } from "@/lib/view";

export default async function ReportsPage({ params }: { params: Promise<{ id: string }> }) {
  const { session } = await ensureView();
  const { id } = await params;
  const pd = company.people.find((p) => p.id === id && p.role === "PD");
  if (!pd) notFound();
  const saved = await listReports(session.sessionId).catch(() => []);
  const projects = company.projects.filter((p) => p.pdId === id);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={pd.name} title="Weekly status reports" subtitle="Drafted from Jira, GitHub and the plan. Edit, approve and send to the client." />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {projects.map((p) => {
          const h = projectHealth(p.id);
          const s = saved.find((r) => r.projectId === p.id && r.weekOf === company.today);
          const last = company.statusReports.find((r) => r.projectId === p.id);
          return (
            <Link key={p.id} href={`/pd/${id}/reports/${p.id}`} className="card block p-5 hover:border-accent">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ink">{p.name}</span>
                <StatusPill status={h.computedStatus} />
              </div>
              <p className="mt-1 text-xs text-ink-2">{p.client}</p>
              <p className="mt-3 text-sm text-ink-2">
                Last week you reported <strong className="text-ink">{last?.reportedStatus ?? "nothing"}</strong>; the data now says <strong className="text-ink">{h.computedStatus}</strong>.
              </p>
              <p className={`mt-3 text-xs font-medium ${s ? "text-good-ink" : "text-accent-ink"}`}>{s ? `✓ This week's report approved (${s.status})` : "Draft ready → review"}</p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
