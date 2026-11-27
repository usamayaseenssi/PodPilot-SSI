// Lending requests between PDs: a PD whose project is late asks another PD to lend a person with free
// time. The request names the person, so it goes to the PD who owns that person's home project; only
// that PD can approve or decline. Each request carries the evidence and what-if results.
import { company } from "./data/seed";
import { homePdOf, idleCapacity, projectHealth, whatIfAddPerson } from "./metrics";

export type LendOption = ReturnType<typeof whatIfAddPerson>;

export interface LendRequest {
  id: string;
  projectId: string;
  /** The PD asking (owner of the late project). */
  fromPdId: string;
  /** The PD who must approve (owner of the person's home project). */
  toPdId: string;
  personId: string;
  pct: number;
  createdAt: string;
  request: string;
  summary: string;
  evidence: string[];
  /** The requested move plus other people who could also help, all checked with the forecast. */
  options: LendOption[];
  status: "open" | "approved" | "declined";
  outcome?: {
    ticketKey?: string;
    ticketUrl?: string;
    real?: boolean;
    messages: string[];
    /** The approved staffing change, applied to this session's data. */
    lend?: { personId: string; projectId: string; pct: number; velocityBoost: number };
    reason?: string;
  };
}

const nameOf = (id: string) => company.people.find((p) => p.id === id)?.name ?? id;

/** People with free time who would shorten the slip, best first (QA only when bugs are the bottleneck). */
export function lendOptions(projectId: string): LendOption[] {
  const h = projectHealth(projectId);
  const needQa = h.criticalBugIds.length > 0;
  return idleCapacity()
    .filter((c) => !needQa || c.person.skills.includes("qa"))
    .map((c) => whatIfAddPerson(projectId, c.person.id, c.freePct))
    .filter((w) => w.target.after.slipDays < w.target.before.slipDays)
    .sort((a, b) => a.target.after.slipDays - b.target.after.slipDays);
}

/** Only a late project with someone from ANOTHER PD who would help qualifies for a request. */
export function canRequestHelp(projectId: string): boolean {
  const p = company.projects.find((x) => x.id === projectId);
  return !!p && projectHealth(projectId).active.slipDays > 0 && lendOptions(projectId).some((o) => homePdOf(o.person.id) !== p.pdId);
}

export function buildLendRequest(projectId: string, personId?: string): LendRequest | null {
  const h = projectHealth(projectId);
  const p = h.project;
  const options = lendOptions(projectId);
  const pick = options.find((o) => (personId ? o.person.id === personId : homePdOf(o.person.id) !== p.pdId));
  if (!pick) return null;
  const toPdId = homePdOf(pick.person.id);
  if (!toPdId || toPdId === p.pdId) return null;
  const home = pick.home ? company.projects.find((x) => x.id === pick.home!.projectId) : undefined;
  return {
    id: `lend-${projectId}-${pick.person.id}`,
    projectId,
    fromPdId: p.pdId,
    toPdId,
    personId: pick.person.id,
    pct: pick.pct,
    createdAt: company.today,
    request: `Lend ${pick.person.name} (${pick.pct}% free on ${home?.name ?? "the bench"}) to ${p.name} until ${h.active.name.split(" ")[0]} ships`,
    summary: `${p.name} ${h.active.name} is ${h.active.pctDone}% done vs ${h.active.pctExpected}% planned and forecast ${h.active.slipDays} days late. With ${pick.person.name} it is forecast ${Math.max(0, pick.target.after.slipDays)} days late; ${home ? `${home.name} stays ${pick.home!.status} because only idle time moves` : "no other project loses time"}.`,
    evidence: [h.active.milestoneId, ...h.criticalBugIds, ...h.overdueDepIds, ...h.overloadedIds, pick.person.id],
    options: [pick, ...options.filter((o) => o.person.id !== pick.person.id && homePdOf(o.person.id) === toPdId).slice(0, 2)],
    status: "open",
  };
}

export const describeLend = (r: LendRequest) => `${nameOf(r.fromPdId)} asks ${nameOf(r.toPdId)} for ${nameOf(r.personId)}`;
