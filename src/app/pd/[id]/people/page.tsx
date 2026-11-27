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

export default async function PeoplePage({ params }: { params: Promise<{ id: string }> }) {
  await ensureView();
  const { id } = await params;
  const pd = company.people.find((p) => p.id === id && p.role === "PD");
  if (!pd) notFound();

  const ids = company.projects.filter((p) => p.pdId === id).map((p) => p.id);
  const load = teamLoad(ids);
  const matrix = skillsMatrix(ids);
  const over = load.filter((l) => l.total > 100);
  // Free capacity elsewhere in the company: the people a PD could ask another PD to lend.
  const elsewhere = idleCapacity().filter((c) => !load.some((l) => l.id === c.person.id));
  // Skill finder: every skill in the company, ranked candidates for each; open on this PD's first gap.
  const skillList = allSkills();
  const bySkill = Object.fromEntries(skillList.map((sk) => [sk, bestFit(sk, { limit: 12 })]));
  const coverage = ids.flatMap((pid) => skillCoverage(pid));
  const defaultSkill = (coverage.find((c) => !c.covered) ?? coverage.find((c) => c.thin) ?? coverage[0])?.skill ?? skillList[0];
  const projectName = (pid?: string) => company.projects.find((p) => p.id === pid)?.name ?? "bench";

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={pd.name} title="People & skills" subtitle={`${load.length} people across your projects · ${over.length} over 100% · ${matrix.skills.length} key skills`} />

      <BestFitFinder skills={skillList} bySkill={bySkill} pdId={id} projectNames={Object.fromEntries(company.projects.map((p) => [p.id, p.name]))} defaultSkill={defaultSkill} />

      <section className="card min-w-0 p-5">
        <h2 className="text-[15px] font-semibold text-balance text-ink">
          {load.length} people across your projects; {over.length ? `${over.map((o) => o.name).join(" and ")} ${over.length > 1 ? "are" : "is"} over-booked` : "nobody is over-booked"}
        </h2>
        <p className="mt-0.5 mb-4 text-xs text-ink-2">Allocation by project, across everything each person works on.</p>
        <TeamLoad rows={load} projects={projectColors(id)} limit={60} />
      </section>

      <section className="card min-w-0 p-5">
        <h2 className="text-[15px] font-semibold text-ink">Who has the skill you need</h2>
        <p className="mt-0.5 mb-4 text-xs text-ink-2">Proficiency from 1 (learning) to 5 (expert), next to each person&apos;s free capacity.</p>
        <SkillsMatrix skills={matrix.skills} rows={matrix.rows} />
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
