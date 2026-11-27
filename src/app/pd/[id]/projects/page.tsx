import Link from "next/link";
import { ensureView } from "@/lib/view";
import { notFound } from "next/navigation";
import { PageHeader, Panel, StatusPill } from "@/components/kit";
import { projectColors } from "@/components/PdNav";
import { ProjectCard } from "@/components/ProjectCard";
import { fmtDate } from "@/components/ui";
import { nameMap } from "@/lib/records";
import { company } from "@/lib/data/seed";
import { pdRollup } from "@/lib/metrics";

export default async function ProjectsPage({ params }: { params: Promise<{ id: string }> }) {
  await ensureView();
  const { id } = await params;
  const pd = company.people.find((p) => p.id === id && p.role === "PD");
  if (!pd) notFound();
  const r = pdRollup(id);
  const colors = projectColors(id);
  const colorOf = (pid: string) => colors.find((c) => c.id === pid)?.color ?? "var(--axis)";
  const names = nameMap();

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={pd.name} title="Projects" subtitle={`${r.health.length} active projects · ${r.red} off track · ${r.amber} at risk`} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {r.health.map((h) => (
          <ProjectCard key={h.project.id} h={h} pdId={id} names={names} color={colorOf(h.project.id)} />
        ))}
      </div>
      <Panel title="Comparison" subtitle="Active milestone of each project" pad={false}>
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-[760px] text-left text-sm">
            <thead className="bg-surface-2 text-xs text-ink-2">
              <tr>
                {["Project", "Status", "Milestone", "Done / plan", "Due", "Forecast", "Velocity", "Effort used", "Days late"].map((h) => (
                  <th key={h} className="px-5 py-2.5 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {r.health.map((h) => (
                <tr key={h.project.id} className="hover:bg-surface-2/60">
                  <td className="px-5 py-3">
                    <Link href={`/pd/${id}/projects/${h.project.id}`} className="flex items-center gap-2 font-medium text-ink hover:text-accent-ink">
                      <span className="size-2.5 rounded-full" style={{ background: colorOf(h.project.id) }} />
                      {h.project.name}
                    </Link>
                  </td>
                  <td className="px-5">
                    <StatusPill status={h.computedStatus} />
                  </td>
                  <td className="px-5 text-ink-2">{h.active.name}</td>
                  <td className="px-5 text-ink">
                    {h.active.pctDone}% <span className="text-ink-2">/ {h.active.pctExpected}%</span>
                  </td>
                  <td className="px-5 text-ink">{fmtDate(h.active.dueDate)}</td>
                  <td className={`px-5 font-medium ${h.active.slipDays > 0 ? "text-crit-ink" : "text-good-ink"}`}>{fmtDate(h.active.forecastDate)}</td>
                  <td className="px-5 text-ink">{h.active.velocity} pts/wk</td>
                  <td className="px-5 text-ink">
                    {h.effortPct}% <span className="text-ink-2">of hours at {h.progressPct}% done</span>
                  </td>
                  <td className={`px-5 font-medium ${h.active.slipDays > 0 ? "text-crit-ink" : "text-good-ink"}`}>{h.active.slipDays > 0 ? h.active.slipDays : "on time"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
