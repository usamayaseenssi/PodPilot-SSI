// One list of everything a PD should act on, per project: what is wrong, why (from the data), and
// the recommended fix. Each project in the demo shows a different kind of problem, so every PD's
// cockpit tells a different story. Deterministic: the agents find the same issues independently.
import { commitmentsIn } from "./agents/analysts";
import { company } from "./data/seed";
import { delayAnalysis } from "./delay";
import { allocationPct, isWatermelon, projectHealth } from "./metrics";
import { skillCoverage } from "./skills";
import { nDays } from "./dates";

export type IssueKind = "slip" | "status" | "commitment" | "effort" | "review" | "overload" | "skills" | "quality" | "capacity";
export type IssueSeverity = "high" | "medium" | "low" | "opportunity";

export interface ProjectIssue {
  /** Stable id for links and decisions, e.g. "atlas.slip.m3-customer-portal-release-lands-6-days-late". */
  key: string;
  projectId: string;
  kind: IssueKind;
  severity: IssueSeverity;
  title: string;
  why: string;
  fix: string;
  evidence: string[];
}

const fmt = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const nameOf = (id: string) => company.people.find((p) => p.id === id)?.name ?? id;
const SEV_RANK: Record<IssueSeverity, number> = { high: 0, medium: 1, low: 2, opportunity: 3 };

export function projectIssues(projectId: string): ProjectIssue[] {
  const h = projectHealth(projectId);
  const out: ProjectIssue[] = [];
  const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  const push = (i: Omit<ProjectIssue, "projectId" | "key">) => out.push({ key: `${projectId}.${i.kind}.${slug(i.title)}`, projectId, ...i });

  // Schedule slip, with the measured causes and the best checked fix.
  if (h.active.slipDays > 0) {
    const d = delayAnalysis(projectId);
    const causes = d.drivers.filter((x) => x.key !== "pace" && (x.impactDays ?? 0) > 0).map((x) => x.title.toLowerCase());
    const best = d.options.find((o) => o.daysSaved);
    push({
      kind: "slip",
      severity: h.active.slipDays > 5 ? "high" : "medium",
      title: `${h.active.name} lands ${nDays(h.active.slipDays)} late`,
      why: `${d.velocity} pts/week delivered, ${d.needed ?? "more"} needed${causes.length ? `; slowed by ${causes.join(" and ")}` : ""}.`,
      fix: best ? `${best.title}: lands ${best.newSlipDays! <= 0 ? "on time" : `${nDays(best.newSlipDays!)} late`}.` : "Re-baseline the date with the client.",
      evidence: [h.active.milestoneId, ...d.drivers.flatMap((x) => (x.key === "blocked" || x.key === "rework" ? x.evidence : []))],
    });
  }

  // Reported status vs what the data says.
  if (isWatermelon(h) || (h.reportedStatus !== h.computedStatus && h.computedStatus !== "Green"))
    push({
      kind: "status",
      severity: isWatermelon(h) ? "high" : "low",
      title: `Reported ${h.reportedStatus}, data says ${h.computedStatus}`,
      why: isWatermelon(h) ? "Last week's client report hides a slipping milestone." : "Last week's report understates the risk.",
      fix: `Correct the status in this week's report and explain the plan.`,
      evidence: h.reportId ? [h.reportId] : [],
    });

  // Promises in meetings and client email.
  const sources = [
    ...company.meetingNotes.filter((n) => n.projectId === projectId).map((n) => ({ id: n.id, text: n.text })),
    ...company.clientEmails.filter((e) => e.projectId === projectId).map((e) => ({ id: e.id, text: e.body })),
  ];
  const issues = company.issues.filter((i) => i.projectId === projectId);
  const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z]+/));
  let flaggedDate = false;
  for (const src of sources)
    for (const c of commitmentsIn(src.text)) {
      const milestone = company.milestones.find((m) => m.projectId === projectId && c.tokens.some((t) => words(m.name).has(t)));
      const tracked = milestone ?? issues.find((i) => c.tokens.some((t) => words(i.title).has(t)));
      if (!tracked)
        push({
          kind: "commitment",
          severity: "high",
          title: "Promise with no Jira work",
          why: `"${c.sentence}" (${src.id}) has no matching milestone or issue, so nobody is planning it.`,
          fix: "Create the Jira item and confirm the date with the client.",
          evidence: [src.id],
        });
      else if (!flaggedDate && c.date < h.active.forecastDate && (milestone?.id ?? (tracked as { milestoneId?: string }).milestoneId) === h.active.milestoneId) {
        flaggedDate = true;
        push({
          kind: "commitment",
          severity: "high",
          title: `Client expects ${fmt(c.date)}, forecast ${fmt(h.active.forecastDate)}`,
          why: `The promise in ${src.id} is earlier than the forecast landing.`,
          fix: "Tell the client now with a recovery plan, before the date passes.",
          evidence: [src.id, h.active.milestoneId],
        });
      }
    }

  // Effort (hours) running ahead of progress.
  if (h.effortGapPct > 10)
    push({
      kind: "effort",
      severity: h.effortGapPct > 20 ? "high" : "medium",
      title: `Effort ${h.effortGapPct} points ahead of progress`,
      why: `${h.effortPct}% of the planned hours are logged with ${h.progressPct}% of the work done.`,
      fix: "Re-estimate the remaining work with the team, check whether scope grew, and agree a change request or a scope cut.",
      evidence: [projectId],
    });

  // Critical bugs (quality).
  if (h.criticalBugIds.length && !(h.active.slipDays > 0))
    push({ kind: "quality", severity: "medium", title: `${h.criticalBugIds.length} critical bugs open`, why: "Critical defects before release.", fix: "Swarm on the bugs before new scope.", evidence: h.criticalBugIds });

  // Review bottleneck.
  if (h.reviews.medianWaitDays > 3)
    push({
      kind: "review",
      severity: "medium",
      title: `Pull requests wait ${h.reviews.medianWaitDays} days for review`,
      why: `${nameOf(h.reviews.topReviewerId)} reviews ${h.reviews.topReviewerSharePct}% of all pull requests.`,
      fix: "Add a second reviewer and set a 1-day review target.",
      evidence: [h.reviews.topReviewerId, ...h.reviews.prIds.slice(0, 3)],
    });

  // Over-booked people.
  for (const id of h.overloadedIds)
    push({
      kind: "overload",
      severity: allocationPct(id) >= 130 ? "high" : "medium",
      title: `${nameOf(id)} is booked at ${allocationPct(id)}%`,
      why: `Split across ${company.allocations.filter((a) => a.personId === id).length} projects; burnout and context switching risk.`,
      fix: "Agree one primary project and move or drop the rest.",
      evidence: [id],
    });

  // Skill gaps and single points of failure.
  for (const c of skillCoverage(projectId)) {
    if (!c.covered)
      push({
        kind: "skills",
        severity: "medium",
        title: `Skill gap: ${c.skill}`,
        why: c.best ? `Needs level ${c.min}; the best on the team is level ${c.best}.` : `Needs level ${c.min}; nobody on the team has it.`,
        fix: c.outside.length ? `Borrow ${c.outside[0].name} (level ${c.outside[0].level}, ${c.outside[0].freePct}% free).` : "Hire, train, or ask another PD to lend someone.",
        evidence: c.inTeam.map((x) => x.id).slice(0, 3),
      });
    else if (c.thin) {
      const only = c.inTeam.find((x) => x.level >= c.min)!;
      push({
        kind: "skills",
        severity: only.allocatedPct > 100 ? "medium" : "low",
        title: `Only ${only.name.split(" ")[0]} covers ${c.skill}`,
        why: `One person at level ${only.level}${only.allocatedPct > 100 ? `, already booked at ${only.allocatedPct}%` : ""}: a single point of failure.`,
        fix: "Pair a second person on this area.",
        evidence: [only.id],
      });
    }
  }

  // Spare capacity on the team (an opportunity, never a risk).
  const team = company.allocations.filter((a) => a.projectId === projectId).map((a) => a.personId);
  for (const id of new Set(team)) {
    const free = 100 - allocationPct(id);
    const person = company.people.find((p) => p.id === id)!;
    if (free >= 40 && person.role !== "Account Manager")
      push({ kind: "capacity", severity: "opportunity", title: `${person.name} has ${free}% free`, why: `${person.role} with spare time.`, fix: "Offer to a late project; another PD can request them and you approve.", evidence: [id] });
  }

  return out.sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity]);
}

/** Find one issue by its key (for the issue detail page). */
export function findIssue(key: string): ProjectIssue | undefined {
  const projectId = key.split(".")[0];
  if (!company.projects.some((p) => p.id === projectId)) return undefined;
  return projectIssues(projectId).find((i) => i.key === key);
}

export function portfolioIssues(projectIds: string[]) {
  return projectIds.flatMap(projectIssues);
}
