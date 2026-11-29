// Org tree for a PD: PD → each project (with its tech lead) → everyone booked on it, with load.
// A person on several projects appears under each, showing the share booked there and their total.
import Link from "next/link";
import { Avatar, StatusPill } from "@/components/kit";
import { company } from "@/lib/data/seed";
import { allocationPct, projectHealth } from "@/lib/metrics";
import { nDays } from "@/lib/dates";

export function OrgTree({ pdId, colorOf }: { pdId: string; colorOf: (projectId: string) => string }) {
  const pd = company.people.find((p) => p.id === pdId)!;
  const projects = company.projects.filter((p) => p.pdId === pdId);
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[640px]">
        <div className="flex justify-center">
          <Link href={`/people/${pd.id}`} className="flex items-center gap-2 rounded-xl border border-accent bg-accent-wash px-3 py-2 hover:shadow-sm">
            <Avatar name={pd.name} size={30} />
            <span>
              <span className="block text-sm font-semibold text-ink">{pd.name}</span>
              <span className="block text-[11px] text-ink-2">Project Director · {projects.length} projects</span>
            </span>
          </Link>
        </div>
        {/* connector */}
        <div className="mx-auto h-4 w-px bg-axis" />
        <div className="relative grid gap-4" style={{ gridTemplateColumns: `repeat(${projects.length}, minmax(0, 1fr))` }}>
          <div className="absolute top-0 h-px bg-axis" style={{ left: `${50 / projects.length}%`, right: `${50 / projects.length}%` }} />
          {projects.map((pr) => {
            const h = projectHealth(pr.id);
            const team = company.allocations
              .filter((a) => a.projectId === pr.id)
              .map((a) => ({ a, p: company.people.find((x) => x.id === a.personId)! }))
              .filter(({ p }) => p && !["PM", "PD", "Account Manager"].includes(p.role))
              .sort((x, y) => (y.p.role === "Tech Lead" ? 1 : 0) - (x.p.role === "Tech Lead" ? 1 : 0) || (y.p.level ?? 0) - (x.p.level ?? 0));
            const lead = team.find((t) => t.p.role === "Tech Lead");
            return (
              <div key={pr.id} className="flex flex-col items-center">
                <div className="h-4 w-px bg-axis" />
                <Link href={`/pd/${pdId}/projects/${pr.id}`} className="w-full rounded-xl border-2 bg-surface px-3 py-2 hover:shadow-sm" style={{ borderColor: colorOf(pr.id) }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{pr.name}</span>
                    <StatusPill status={h.computedStatus} />
                  </div>
                  <div className="text-[11px] text-ink-2">
                    {h.active.slipDays > 0 ? `${nDays(h.active.slipDays)} late` : "on time"} · {team.length} people
                    {lead ? ` · lead ${lead.p.name.split(" ")[0]}` : ""}
                  </div>
                </Link>
                <div className="h-3 w-px bg-axis" />
                <ul className="w-full space-y-1.5 border-l-2 pl-3" style={{ borderColor: colorOf(pr.id) }}>
                  {team.map(({ a, p }) => {
                    const total = allocationPct(p.id);
                    const over = total > 100;
                    return (
                      <li key={p.id}>
                        <Link href={`/people/${p.id}`} className={`flex items-center gap-2 rounded-lg px-2 py-1 text-xs hover:bg-surface-2 ${over ? "bg-crit/10" : ""}`}>
                          <Avatar name={p.name} size={20} />
                          <span className="min-w-0 flex-1">
                            <span className={`block truncate font-medium ${p.role === "Tech Lead" ? "text-accent-ink" : "text-ink"}`}>{p.name}</span>
                            <span className="block truncate text-[10px] text-ink-2">{p.role}</span>
                          </span>
                          <span className="tabular text-right">
                            <span className="block text-ink">{a.pct}%</span>
                            {total !== a.pct && <span className={`block text-[10px] ${over ? "font-semibold text-crit-ink" : "text-ink-2"}`}>of {total}%</span>}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
