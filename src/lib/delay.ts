// Delay analysis: where a project's slip comes from, and which recovery options actually work.
// Every number is computed from records; each fix is checked with the same forecast model.
import { company, dayOffset } from "./data/seed";
import { activeMilestone, allocationPct, idleCapacity, projectHealth, whatIfAddPerson } from "./metrics";
import { skillCoverage } from "./skills";

export interface DelayDriver {
  key: "pace" | "blocked" | "rework" | "overload" | "review";
  title: string;
  detail: string;
  /** Days of the forecast this cause accounts for (null when it cannot be quantified honestly). */
  impactDays: number | null;
  evidence: string[];
}

export interface RecoveryOption {
  key: string;
  title: string;
  detail: string;
  newSlipDays: number | null;
  daysSaved: number | null;
  /** Forecast date after this fix (null when it cannot be quantified). */
  forecastAfter: string | null;
  /** When the fix borrows someone from another PD: that PD's id (they must approve). */
  lenderPdId?: string;
  owner: string;
}

const ceilDays = (points: number, v: number) => (v > 0 ? Math.ceil((points / v) * 7) : 0);

export function delayAnalysis(projectId: string) {
  const h = projectHealth(projectId);
  const a = h.active;
  const m = activeMilestone(projectId);
  const items = company.issues.filter((i) => i.milestoneId === m.id && i.status !== "Done");
  const remaining = a.totalPoints - a.donePoints;
  const v = a.velocity;
  const weeksToDue = Math.max(0, a.daysToDue) / 7;
  const needed = weeksToDue > 0 ? Math.round((remaining / weeksToDue) * 10) / 10 : null;
  const name = (id: string) => company.people.find((p) => p.id === id)?.name ?? id;
  const drivers: DelayDriver[] = [];

  // 1. Pace: the team is not completing enough points per week to land on time.
  drivers.push({
    key: "pace",
    title: needed && needed > v ? "Pace is too slow" : "Pace",
    detail:
      needed === null
        ? `The due date has passed with ${remaining} points still open.`
        : `The team completes ${v} pts/week; ${needed} pts/week are needed to finish ${remaining} points by the due date.`,
    impactDays: a.slipDays > 0 ? a.slipDays : 0,
    evidence: [a.milestoneId],
  });

  // 2. Blocked work: dependencies other teams or the client owe.
  const blocked = items.filter((i) => i.status === "Blocked" || (i.type === "Dependency" && i.dueDate && i.dueDate < company.today));
  if (blocked.length) {
    const pts = blocked.reduce((s, i) => s + i.points, 0);
    const oldest = Math.max(...blocked.map((i) => (i.dueDate ? Math.round((Date.parse(company.today) - Date.parse(i.dueDate)) / 86_400_000) : 0)));
    drivers.push({
      key: "blocked",
      title: `${blocked.length} items blocked by others`,
      detail: `${pts} points cannot start until dependencies arrive; the oldest is ${oldest} days overdue.`,
      impactDays: ceilDays(pts, v),
      evidence: blocked.map((i) => i.id),
    });
  }

  // 3. Rework: open critical bugs pull capacity away from new work.
  const bugs = items.filter((i) => i.type === "Bug" && i.priority === "Critical");
  if (bugs.length) {
    const pts = bugs.reduce((s, i) => s + i.points, 0);
    drivers.push({
      key: "rework",
      title: `${bugs.length} critical bugs to fix first`,
      detail: `${pts} points of rework compete with new scope before the release can ship.`,
      impactDays: ceilDays(pts, v),
      evidence: bugs.map((i) => i.id),
    });
  }

  // 4. Over-allocation: people booked above 100% deliver less here than their allocation says.
  const team = company.allocations.filter((x) => x.projectId === projectId);
  const teamPct = team.reduce((s, x) => s + x.pct, 0) || 1;
  const over = team.filter((x) => allocationPct(x.personId) > 100);
  if (over.length) {
    const lost = over.reduce((s, x) => s + (x.pct - (x.pct * 100) / allocationPct(x.personId)), 0);
    drivers.push({
      key: "overload",
      title: `${over.length} people over-booked`,
      detail: over
        .map((x) => `${name(x.personId)} is at ${allocationPct(x.personId)}%, so effectively ${Math.round((x.pct * 100) / allocationPct(x.personId))}% here instead of ${x.pct}%`)
        .join("; ") + ".",
      impactDays: Math.round(ceilDays(remaining, v) * (lost / teamPct)),
      evidence: over.map((x) => x.personId),
    });
  }

  // 5. Review queue.
  if (h.reviews.medianWaitDays > 3)
    drivers.push({
      key: "review",
      title: "Code waits for review",
      detail: `Median review wait is ${h.reviews.medianWaitDays} days; ${name(h.reviews.topReviewerId)} reviews ${h.reviews.topReviewerSharePct}% of pull requests.`,
      impactDays: null,
      evidence: [h.reviews.topReviewerId, ...h.reviews.prIds.slice(0, 3)],
    });

  // ---- Recovery options, each checked with the forecast model ----
  const options: RecoveryOption[] = [];
  const slip = a.slipDays;
  const option = (o: Omit<RecoveryOption, "daysSaved" | "forecastAfter">) =>
    options.push({
      ...o,
      daysSaved: o.newSlipDays === null ? null : Math.max(0, slip - Math.max(0, o.newSlipDays)),
      forecastAfter: o.newSlipDays === null ? null : dayOffset(a.daysToDue + o.newSlipDays),
    });

  if (slip > 0) {
    // a) Borrow the best-fit free person (QA when critical bugs dominate, else a needed skill).
    const coverage = skillCoverage(projectId);
    const neededSkills = new Set([...(bugs.length ? ["qa-automation"] : []), ...coverage.filter((c) => !c.covered || c.thin).map((c) => c.skill), ...coverage.map((c) => c.skill)]);
    const teamIds = new Set(team.map((x) => x.personId));
    const candidates = idleCapacity()
      .filter((c) => !teamIds.has(c.person.id))
      .map((c) => {
        const match = [...neededSkills].find((s) => (c.person.skillLevels?.[s] ?? 0) >= 2);
        const w = whatIfAddPerson(projectId, c.person.id, c.freePct);
        return { c, match, w };
      })
      .filter((x) => x.match && x.w.target.after.slipDays < slip)
      .sort((x, y) => x.w.target.after.slipDays - y.w.target.after.slipDays);
    const best = candidates[0];
    if (best) {
      const home = company.allocations.find((x) => x.personId === best.c.person.id)?.projectId;
      const homePd = company.projects.find((p) => p.id === home)?.pdId;
      option({
        key: "borrow",
        title: `Borrow ${best.c.person.name} (${best.c.freePct}% free)`,
        detail: `${best.c.person.role}, ${best.match} level ${best.c.person.skillLevels?.[best.match!]}. Only idle time is used, so ${company.projects.find((p) => p.id === home)?.name ?? "their project"} is unaffected.`,
        newSlipDays: best.w.target.after.slipDays,
        lenderPdId: homePd && homePd !== h.project.pdId ? homePd : undefined,
        owner: homePd && homePd !== h.project.pdId ? `${name(homePd)} (lending PD) approves` : "You",
      });
    }

    // b) Rebalance over-booked people so they give this project their full allocation.
    if (over.length) {
      const lost = over.reduce((s, x) => s + (x.pct - (x.pct * 100) / allocationPct(x.personId)), 0);
      const newV = Math.min(v * (1 + lost / teamPct), h.project.devCapacityPtsPerWeek);
      const after = projectHealth(projectId, newV).active.slipDays;
      option({
        key: "rebalance",
        title: `Free up ${over.map((x) => name(x.personId).split(" ")[0]).join(" and ")}`,
        detail: "Move their other work so their time here is not diluted by over-booking.",
        newSlipDays: after,
        owner: "You",
      });
    }

    // c) Move scope to the next milestone so this one lands on its date.
    if (a.daysToDue > 0) {
      const canDo = Math.floor((v * a.daysToDue) / 7);
      const cut = remaining - canDo;
      const movable = items
        .filter((i) => i.type === "Story" && i.priority !== "Critical" && i.status === "To Do")
        .sort((x, y) => (x.priority === "Low" ? -1 : 0) - (y.priority === "Low" ? -1 : 0) || y.points - x.points);
      let sum = 0;
      const picked: string[] = [];
      for (const i of movable) {
        if (sum >= cut) break;
        sum += i.points;
        picked.push(i.id);
      }
      if (cut > 0 && sum >= cut)
        option({
          key: "scope",
          title: `Move ${sum} points to the next milestone`,
          detail: `Agree with the client to defer ${picked.join(", ")}; the rest fits the current pace by ${dayOffset(a.daysToDue)}.`,
          newSlipDays: 0,
            owner: "You + client",
        });
    }

    // d) Unblock: keeps the forecast valid; cannot claim days saved.
    if (blocked.length)
      option({
        key: "unblock",
        title: `Escalate ${blocked.length} blocked dependencies`,
        detail: "Needed for the forecast to hold at all: the blocked points are part of the remaining work.",
        newSlipDays: null,
        owner: "You",
      });
  }

  // Drop options the model shows would not help; keep unquantified ones (e.g. unblocking).
  const ranked = options.filter((o) => o.daysSaved === null || o.daysSaved > 0).sort((x, y) => (y.daysSaved ?? -1) - (x.daysSaved ?? -1));
  return { projectId, name: h.project.name, milestone: a.name, slipDays: slip, velocity: v, needed, remaining, drivers, options: ranked };
}
export type DelayAnalysis = ReturnType<typeof delayAnalysis>;
