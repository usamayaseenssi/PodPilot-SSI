import { notFound } from "next/navigation";
import { ensureView } from "@/lib/view";
import { BlockersTable } from "@/components/BlockersTable";
import { KpiCard, PageHeader, Panel } from "@/components/kit";
import { blockers } from "@/lib/charts";
import { company } from "@/lib/data/seed";

export default async function BlockersPage({ params }: { params: Promise<{ id: string }> }) {
  await ensureView();
  const { id } = await params;
  const pd = company.people.find((p) => p.id === id && p.role === "PD");
  if (!pd) notFound();
  const ids = company.projects.filter((p) => p.pdId === id).map((p) => p.id);
  const rows = blockers(ids);
  const count = (k: string) => rows.filter((r) => r.kind === k).length;
  const oldest = Math.max(0, ...rows.map((r) => r.ageDays ?? 0));

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={pd.name} title="Blockers" subtitle="Everything stopping work across your projects. Ids open the real Jira issue or pull request." />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiCard label="Open blockers" value={rows.length} tone={rows.length ? "bad" : "good"} />
        <KpiCard label="Overdue dependencies" value={count("Overdue dependency")} tone={count("Overdue dependency") ? "bad" : "good"} chip={oldest ? `oldest ${oldest}d` : undefined} />
        <KpiCard label="Critical bugs" value={count("Critical bug")} tone={count("Critical bug") ? "bad" : "good"} />
        <KpiCard label="Reviews waiting > 3 days" value={count("Waiting for review")} tone={count("Waiting for review") ? "warn" : "good"} />
      </div>
      <Panel title="All blockers" subtitle="Filter by type; click a column to sort">
        <BlockersTable rows={rows} names={Object.fromEntries(company.people.map((p) => [p.id, p.name]))} projects={Object.fromEntries(company.projects.map((p) => [p.id, p.name]))} />
      </Panel>
    </div>
  );
}
