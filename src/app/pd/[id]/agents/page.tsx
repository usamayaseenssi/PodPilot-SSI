import { notFound } from "next/navigation";
import { ensureView } from "@/lib/view";
import { PageHeader } from "@/components/kit";
import { WarRoom } from "@/components/WarRoom";
import { company } from "@/lib/data/seed";

export default async function AgentsPage({ params }: { params: Promise<{ id: string }> }) {
  await ensureView();
  const { id } = await params;
  const pd = company.people.find((p) => p.id === id && p.role === "PD");
  if (!pd) notFound();
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={pd.name}
        title="Agent team"
        subtitle="13 agents read Jira, GitHub, people, effort hours and client comms through MCP tool servers, interview the team, check each other's evidence, and write your brief. Designed to run every morning; here it runs whenever you press Run, and replays the saved morning run."
      />
      <WarRoom role="PD" id={id} pdName={pd.name} />
    </div>
  );
}
