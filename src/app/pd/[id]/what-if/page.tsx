import { notFound } from "next/navigation";
import { PageHeader } from "@/components/kit";
import { WhatIfSimulator } from "@/components/WhatIfSimulator";
import { company } from "@/lib/data/seed";
import { allocationPct } from "@/lib/metrics";
import { DELIVERY_ROLES } from "@/lib/types";
import { ensureView } from "@/lib/view";

export default async function WhatIfPage({ params }: { params: Promise<{ id: string }> }) {
  await ensureView();
  const { id } = await params;
  const pd = company.people.find((p) => p.id === id && p.role === "PD");
  if (!pd) notFound();
  const projects = company.projects.map((p) => ({ id: p.id, label: `${p.name}${p.pdId === id ? "" : ` (${company.people.find((x) => x.id === p.pdId)?.name.split(" ")[0]})`}` }));
  // Own projects first.
  projects.sort((a, b) => Number(a.label.includes("(")) - Number(b.label.includes("(")));
  const people = company.people
    .filter((p) => DELIVERY_ROLES.includes(p.role))
    .map((p) => ({ id: p.id, label: `${p.name} · ${p.role}`, free: Math.max(0, 100 - allocationPct(p.id)) }))
    .sort((a, b) => b.free - a.free || a.label.localeCompare(b.label));

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={pd.name} title="What-If simulator" subtitle="Move people, move dates or cut scope, and see the impact on every project, including the ones people are taken from." />
      <WhatIfSimulator people={people} projects={projects} pdId={id} />
    </div>
  );
}
