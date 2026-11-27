// Turns any evidence id into a readable, clickable record (for evidence chains and links).
import { company } from "./data/seed";

export interface RecordView {
  id: string;
  type: "Jira issue" | "Milestone" | "Pull request" | "Person" | "Meeting note" | "Client email" | "Status report" | "Interview" | "Project" | "Record";
  title: string;
  detail?: string;
  /** External link (Jira, GitHub). */
  url?: string;
  /** Page inside PodPilot. */
  href?: string;
}

const pdOfProject = (projectId: string) => company.projects.find((p) => p.id === projectId)?.pdId;

export function describeRecord(id: string): RecordView {
  const issue = company.issues.find((i) => i.id === id);
  if (issue) {
    const who = company.people.find((p) => p.id === issue.assigneeId)?.name;
    return { id, type: "Jira issue", title: issue.title, detail: `${issue.type} · ${issue.priority} · ${issue.status} · ${issue.points} pts${who ? ` · ${who}` : ""}`, url: issue.jira?.url, href: `/pd/${pdOfProject(issue.projectId)}/projects/${issue.projectId}` };
  }
  const m = company.milestones.find((x) => x.id === id);
  if (m) return { id, type: "Milestone", title: m.name, detail: `${m.startDate} → due ${m.dueDate}`, url: m.jira?.url, href: `/pd/${pdOfProject(m.projectId)}/projects/${m.projectId}` };
  const pr = company.pullRequests.find((x) => x.id === id);
  if (pr) {
    const name = (pid: string) => company.people.find((p) => p.id === pid)?.name ?? pid;
    return { id, type: "Pull request", title: pr.title, detail: `by ${name(pr.authorId)} · reviewer ${name(pr.reviewerId)} · waited ${pr.reviewWaitDays} days`, url: pr.github?.url, href: `/pd/${pdOfProject(pr.projectId)}/projects/${pr.projectId}` };
  }
  const person = company.people.find((x) => x.id === id);
  if (person) return { id, type: "Person", title: person.name, detail: person.role, href: `/people/${person.id}` };
  const note = company.meetingNotes.find((x) => x.id === id);
  if (note) return { id, type: "Meeting note", title: note.title, detail: `${note.date}: “${note.text}”` };
  const email = company.clientEmails.find((x) => x.id === id);
  if (email) return { id, type: "Client email", title: email.subject, detail: `${email.date}, from ${email.from}: “${email.body}”` };
  const report = company.statusReports.find((x) => x.id === id);
  if (report) return { id, type: "Status report", title: `Week of ${report.weekOf}: reported ${report.reportedStatus}`, detail: report.summary };
  const conv = (company.conversations ?? []).find((x) => x.id === id);
  if (conv) return { id, type: "Interview", title: conv.about, detail: conv.revealed };
  const project = company.projects.find((x) => x.id === id);
  if (project)
    return {
      id,
      type: "Project",
      title: project.name,
      detail: `${project.client} · ${project.loggedHours.toLocaleString("en-US")} of ${project.plannedHours.toLocaleString("en-US")} planned hours logged`,
      href: `/pd/${project.pdId}/projects/${project.id}`,
    };
  return { id, type: "Record", title: id };
}

/** Id → display name for every person and project (passed to client components). */
export function nameMap(): Record<string, string> {
  return Object.fromEntries([...company.people.map((p) => [p.id, p.name]), ...company.projects.map((p) => [p.id, p.name])]);
}
