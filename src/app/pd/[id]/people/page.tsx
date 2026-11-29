import { notFound } from "next/navigation";
import { ensureView } from "@/lib/view";
import { SkillsMatrix, TeamLoad } from "@/components/charts/People";
import { PageHeader } from "@/components/kit";
import { projectColors } from "@/components/PdNav";
import { skillsMatrix, teamLoad } from "@/lib/charts";
import { company } from "@/lib/data/seed";
import { idleCapacity } from "@/lib/metrics";
import { allSkills, bestFit, skillCoverage } from "@/lib/skills";
import { BestFitFinder } from "@/components/BestFitFinder";
import { OrgTree } from "@/components/OrgTree";
import { Gauge } from "@/components/charts/Gauge";
import { personCapacity } from "@/lib/math/capacity";

export default async function PeoplePage({ params }: { params: Promise<{ id: string }> }) {
  await ensureView();
  const { id } = await params;
  const pd = company.people.find((p) => p.id === id && p.role === "PD");
  if (!pd) notFound();

  const ids = company.projects.filter((p) => p.pdId === id).map((p) => p.id);
  const load = teamLoad(ids);
  const matrix = skillsMatrix(ids);
  const over = load.filter((l) => l.total > 100);
  // What needs a decision first: over-booked, then free capacity, then everyone exactly at 100%.
  const group = (t: number) => (t > 100 ? 0 : t < 100 ? 1 : 2);
  const byAttention = [...load].sort((a, b) => group(a.total) - group(b.total) || (group(a.total) === 1 ? a.total - b.total : b.total - a.total));
  // Free capacity elsewhere in the company: the people a PD could ask another PD to lend.
  const elsewhere = idleCapacity().filter((c) => !load.some((l) => l.id === c.person.id));
  // Skill finder: every skill in the company, ranked candidates for each; open on this PD's first gap.
  const skillList = allSkills();
  const bySkill = Object.fromEntries(skillList.map((sk) => [sk, bestFit(sk, { limit: 12 })]));
  const coverage = ids.flatMap((pid) => skillCoverage(pid));
  const defaultSkill = (coverage.find((c) => !c.covered) ?? coverage.find((c) => c.thin) ?? coverage[0])?.skill ?? skillList[0];
  const projectName = (pid?: string) => company.projects.find((p) => p.id === pid)?.name ?? "bench";
  const colors = projectColors(id);
  const colorOf = (pid: string) => colors.find((c) => c.id === pid)?.color ?? "var(--axis)";
  // Capacity across the PD's people: booked vs real (after FTE and focus loss).
  const caps = load.map((l) => personCapacity(l.id));
  const fteTotal = caps.reduce((s, c) => s + c.fte, 0);
  const bookedPct = Math.round(caps.reduce((s, c) => s + c.allocatedPct, 0) / Math.max(1, caps.length));
  const realShare = Math.round((caps.reduce((s, c) => s + c.perProject.reduce((a, x) => a + x.effective, 0), 0) / Math.max(0.1, fteTotal)) * 100);
  const switching = caps.filter((c) => c.projects >= 2).length;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={pd.name} title="People & skills" subtitle={`${load.length} people across your projects · ${over.length} over 100% · ${matrix.skills.length} key skills`} />

      <section className="card min-w-0 p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">Your organisation</h2>
            <p className="mt-0.5 text-xs text-ink-2">Projects, their leads and everyone booked on them. Red: booked over 100% across all projects.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Gauge value={bookedPct} label="avg booked" />
            <Gauge value={realShare} label="real capacity" warn={200} danger={200} />
            <Gauge value={over.length} max={Math.max(1, load.length)} unit="" label="over 100%" warn={0} danger={0} />
            <Gauge value={switching} max={Math.max(1, load.length)} unit="" label="2+ projects" warn={load.length} danger={load.length} />
          </div>
        </div>
        <OrgTree pdId={id} colorOf={colorOf} />
        <p className="mt-3 text-[11px] text-ink-2">Real capacity = FTE × allocation × focus (1 project 100%, 2 projects 80%, 3 projects 60%): the share of booked time that turns into work.</p>
      </section>

      <BestFitFinder skills={skillList} bySkill={bySkill} pdId={id} projectNames={Object.fromEntries(company.projects.map((p) => [p.id, p.name]))} defaultSkill={defaultSkill} />

      <section className="card min-w-0 p-5">
        <h2 className="text-[15px] font-semibold text-balance text-ink">
          {load.length} people across your projects; {over.length ? `${over.map((o) => o.name).join(" and ")} ${over.length > 1 ? "are" : "is"} over-booked` : "nobody is over-booked"}
        </h2>
        <p className="mt-0.5 mb-4 text-xs text-ink-2">Allocation by project, across everything each person works on. Over-booked first, then people with free time.</p>
        <TeamLoad rows={byAttention} projects={projectColors(id)} limit={Math.max(6, byAttention.filter((l) => l.total !== 100).length)} />
      </section>

      <section className="card min-w-0 p-5">
        <h2 className="text-[15px] font-semibold text-ink">Who has the skill you need</h2>
        <p className="mt-0.5 mb-4 text-xs text-ink-2">Proficiency from 1 (learning) to 5 (expert), next to each person&apos;s free capacity.</p>
        <SkillsMatrix skills={matrix.skills} rows={matrix.rows.filter((r) => Object.values(r.levels).some((v) => v > 0))} />
        {matrix.rows.some((r) => Object.values(r.levels).every((v) => !v)) && (
          <p className="mt-2 text-[11px] text-ink-2">
            Not shown, no rated skills in this list: {matrix.rows.filter((r) => Object.values(r.levels).every((v) => !v)).map((r) => `${r.name} (${r.role})`).join(", ")}.
          </p>
        )}
      </section>

      {elsewhere.length > 0 && (
        <section className="card min-w-0 p-5">
          <h2 className="text-[15px] font-semibold text-ink">Free capacity elsewhere in Aurora</h2>
          <p className="mt-0.5 mb-4 text-xs text-ink-2">People outside your projects with at least 20% free. Borrowing someone from another PD needs that PD&apos;s OK.</p>
          <table className="condensed tabular w-full max-w-3xl text-left text-sm [&_td]:pr-4 [&_th]:pr-4">
            <thead className="text-xs text-ink-2">
              <tr className="border-b border-line">
                <th className="py-1.5 font-medium">Person</th>
                <th className="font-medium">Role</th>
                <th className="font-medium">Home project</th>
                <th className="font-medium">Top skills</th>
                <th className="text-right font-medium">Free</th>
              </tr>
            </thead>
            <tbody>
              {elsewhere.map((c) => (
                <tr key={c.person.id} className="border-b border-line last:border-0">
                  <td className="py-2 text-ink">{c.person.name}</td>
                  <td className="text-ink-2">{c.person.role}</td>
                  <td className="text-ink-2">{projectName(company.allocations.find((a) => a.personId === c.person.id)?.projectId)}</td>
                  <td className="text-ink-2">
                    {Object.entries(c.person.skillLevels ?? {})
                      .sort((a, b) => b[1] - a[1])
                      .slice(0, 3)
                      .map(([s, l]) => `${s} ${l}`)
                      .join(", ")}
                  </td>
                  <td className="text-right font-semibold text-good-ink">{c.freePct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
