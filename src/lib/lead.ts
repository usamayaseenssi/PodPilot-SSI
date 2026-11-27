// The team lead's view: one project's team, what is stuck, what waits for review, who is overloaded
// or away. Built from the same records and checks as the PD view (no extra agent run).
import { company } from "./data/seed";
import { daysBetween } from "./dates";
import { projectIssues } from "./issues";
import { allocationPct, projectHealth } from "./metrics";
import type { Person } from "./types";

/** Work in progress this many days is "stuck" (worth a conversation). */
export const STUCK_AFTER_DAYS = 5;

const homeProjectOf = (personId: string) => company.allocations.find((a) => a.personId === personId)?.projectId;

/** Every tech lead with the project they lead. */
export function teamLeads() {
  return company.people
    .filter((p) => p.role === "Tech Lead")
    .map((lead) => ({ lead, project: company.projects.find((x) => x.id === homeProjectOf(lead.id))! }))
    .filter((x) => x.project)
    .sort((a, b) => a.project.name.localeCompare(b.project.name));
}

export function leadView(leadId: string) {
  const entry = teamLeads().find((l) => l.lead.id === leadId);
  if (!entry) return null;
  const { lead, project } = entry;
  const h = projectHealth(project.id);
  const pd = company.people.find((p) => p.id === project.pdId)!;
  const pm = company.people.find((p) => p.id === project.pmId);

  // The team is everyone booked on the project (not just reporting lines), minus PM and PD.
  const team = company.allocations
    .filter((a) => a.projectId === project.id)
    .map((a) => company.people.find((p) => p.id === a.personId)!)
    .filter((p): p is Person => !!p && p.role !== "PM" && p.role !== "PD" && p.role !== "Account Manager");

  const open = company.issues.filter((i) => i.projectId === project.id && i.status !== "Done");
  const age = (iso?: string) => (iso ? daysBetween(iso, company.today) : null);
  const stuck = open
    .filter((i) => i.status === "Blocked" || (i.status === "In Progress" && (age(i.startedAt) ?? 0) > STUCK_AFTER_DAYS) || (i.type === "Dependency" && i.dueDate && i.dueDate < company.today))
    .map((i) => ({
      issue: i,
      owner: company.people.find((p) => p.id === i.assigneeId),
      days: i.status === "In Progress" ? age(i.startedAt) : i.dueDate && i.dueDate < company.today ? age(i.dueDate) : null,
      why: i.status === "Blocked" ? "Blocked" : i.type === "Dependency" ? "Client dependency overdue" : `In progress ${age(i.startedAt)} days`,
    }))
    .sort((a, b) => (b.days ?? 0) - (a.days ?? 0));

  const reviews = company.pullRequests
    .filter((p) => p.projectId === project.id)
    .map((p) => ({ pr: p, author: company.people.find((x) => x.id === p.authorId), reviewer: company.people.find((x) => x.id === p.reviewerId) }))
    .sort((a, b) => b.pr.reviewWaitDays - a.pr.reviewWaitDays);

  const members = team.map((p) => {
    const mine = open.filter((i) => i.assigneeId === p.id);
    const leave = (company.leave ?? []).filter((l) => l.personId === p.id && l.recorded && l.to >= company.today);
    return {
      person: p,
      allocationPct: allocationPct(p.id),
      otherProjects: company.allocations.filter((a) => a.personId === p.id && a.projectId !== project.id).map((a) => ({ name: company.projects.find((x) => x.id === a.projectId)?.name ?? a.projectId, pct: a.pct })),
      openItems: mine.length,
      inProgress: mine.filter((i) => i.status === "In Progress").length,
      stuck: stuck.filter((s) => s.issue.assigneeId === p.id).length,
      reviewsOwed: reviews.filter((r) => r.pr.reviewerId === p.id).length,
      leave,
    };
  });

  // What the lead can act on directly; the rest stays with the PD.
  const LEAD_KINDS = new Set(["review", "overload", "quality", "skills", "slip", "effort"]);
  const asks = projectIssues(project.id).filter((i) => LEAD_KINDS.has(i.kind) && i.severity !== "low");

  return { lead, project, pd, pm, health: h, members, stuck, reviews, asks };
}
export type LeadView = NonNullable<ReturnType<typeof leadView>>;
