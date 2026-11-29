// PD view of workflow 2: paste client meeting notes, see each request typed with its impact, and
// follow it through the project lead's inbox into Jira.
import { notFound } from "next/navigation";
import { ensureView } from "@/lib/view";
import { MeetingUpdate } from "@/components/MeetingUpdate";
import { PageHeader } from "@/components/kit";
import { company } from "@/lib/data/seed";

export default async function MeetingsPage({ params }: { params: Promise<{ id: string }> }) {
  await ensureView();
  const { id } = await params;
  const pd = company.people.find((p) => p.id === id && p.role === "PD");
  if (!pd) notFound();
  const projects = company.projects.filter((p) => p.pdId === id).map((p) => ({ id: p.id, name: p.name }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={pd.name}
        title="Client meetings"
        subtitle="Turn what a client said into planned, assigned work. The agents type each request and show its effect on the date; the project's lead accepts, adjusts and approves before anything reaches Jira."
      />
      <MeetingUpdate pdId={id} projects={projects} />
    </div>
  );
}
