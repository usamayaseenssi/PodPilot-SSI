// Random companies with injected issues, for the accuracy harness (npm run eval).
// Each issue is injected at a random magnitude; some land just below the detection threshold
// (decoys) and some near it (where rounding in the forecast can cause honest misses). The ground
// truth is what was INTENDED, not what the detectors compute.
import type { Allocation, Company, Issue, Milestone, Person, Project, PullRequest } from "../types";

export type IssueType = "slip" | "overload" | "effort" | "review" | "watermelon" | "deps" | "bugs" | "promise";
export const ISSUE_TYPES: IssueType[] = ["slip", "overload", "effort", "review", "watermelon", "deps", "bugs", "promise"];

/** Small deterministic PRNG so every run of the harness is reproducible. */
export function rng(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (a: number, b: number) => a + Math.floor(next() * (b - a + 1)), pick: <T,>(xs: T[]) => xs[Math.floor(next() * xs.length)] };
}

const TODAY = "2026-11-23";
const day = (d: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
const FEATURES = ["Invoice export", "Audit trail", "Offline mode", "Bulk import", "Push alerts", "Single sign-on", "Usage reports", "Data retention", "Dark theme", "Role editor"];
const STORIES = ["Search filters", "Profile page", "Settings form", "Data mapping", "Error handling", "Unit tests", "Access control", "Report export", "Retry logic", "Caching layer"];

export interface GeneratedCompany {
  company: Company;
  /** Ground truth keys: "<type>:<projectId>" or "overload:<personId>". */
  truth: Set<string>;
  /** Decoys planted (should NOT be reported), for the report. */
  decoys: string[];
}

export function generateCompany(seed: number): GeneratedCompany {
  const r = rng(seed);
  const truth = new Set<string>();
  const decoys: string[] = [];
  const people: Person[] = [
    { id: "pd-a", name: "Dana Park", role: "PD", location: "Munich", skills: ["delivery"] },
    { id: "pd-b", name: "Eli Moss", role: "PD", location: "Dubai", skills: ["delivery"] },
    { id: "pm-a", name: "Pia Lund", role: "PM", location: "Lahore", skills: ["pm"] },
  ];
  const allocations: Allocation[] = [];
  const projects: Project[] = [];
  const milestones: Milestone[] = [];
  const issues: Issue[] = [];
  const prs: PullRequest[] = [];
  const meetingNotes: Company["meetingNotes"] = [];
  const statusReports: Company["statusReports"] = [];

  // Which projects get which issues (each type on 0-2 projects; some as decoys).
  const P = 5;
  const plan: Record<number, Set<IssueType>> = {};
  const decoyPlan: Record<number, Set<IssueType>> = {};
  for (let i = 0; i < P; i++) {
    plan[i] = new Set();
    decoyPlan[i] = new Set();
  }
  for (const t of ISSUE_TYPES) {
    if (r.next() < 0.7) plan[r.int(0, P - 1)].add(t);
    if (r.next() < 0.5) decoyPlan[r.int(0, P - 1)].add(t);
  }

  for (let pi = 0; pi < P; pi++) {
    const id = `p${pi + 1}`;
    const key = `P${pi + 1}`;
    const pdId = pi % 2 ? "pd-b" : "pd-a";
    const want = plan[pi];
    const decoy = decoyPlan[pi];
    // Team: 5 engineers + 1 QA, all 100% here.
    const team: string[] = [];
    for (let k = 0; k < 6; k++) {
      const pid = `${id}-e${k + 1}`;
      people.push({ id: pid, name: `${["Ari", "Bea", "Cal", "Dee", "Eva", "Fin"][k]} ${key}${k}`, role: k === 5 ? "QA" : "Software Engineer", location: "Lahore", skills: k === 5 ? ["qa"] : ["backend"] });
      allocations.push({ personId: pid, projectId: id, pct: 100 });
      team.push(pid);
    }

    // Schedule: intended slip s (healthy by default). Velocity is derived so the forecast lands there.
    const daysToDue = r.int(8, 21);
    let s = r.int(-9, -3);
    if (want.has("slip") || want.has("watermelon")) s = want.has("watermelon") ? r.int(6, 11) : r.int(1, 10);
    else if (decoy.has("slip")) s = r.int(-2, 0); // tight but on time
    if (want.has("watermelon") || want.has("slip")) truth.add(`slip:${id}`);
    if (decoy.has("slip") && !want.has("slip")) decoys.push(`slip:${id}`);
    const total = 40;
    const done = r.int(12, 22);
    const remaining = total - done;
    const v = (remaining * 7) / Math.max(1, daysToDue + s);
    const recent = Math.max(1, Math.round(v * 2));
    const mPast: Milestone = { id: `${id}-m1`, projectId: id, name: "M1 Foundations", startDate: day(-70), dueDate: day(-21) };
    const mNow: Milestone = { id: `${id}-m2`, projectId: id, name: "M2 Release", startDate: day(-21), dueDate: day(daysToDue) };
    milestones.push(mPast, mNow);
    let n = 100;
    const push = (i: Omit<Issue, "id" | "projectId">) => issues.push({ id: `${key}-${++n}`, projectId: id, ...i });
    // Past milestone: 30 points done, resolved 15-60 days ago.
    for (let k = 0; k < 6; k++) push({ milestoneId: mPast.id, title: `${r.pick(STORIES)} (M1)`, type: "Story", priority: "Medium", points: 5, status: "Done", assigneeId: team[k % 5], resolvedAt: day(-(16 + k * 7)) });
    // Active milestone: `recent` points done in the last 13 days, the rest of `done` older.
    let left = recent;
    let k = 0;
    while (left > 0) {
      const pts = Math.min(left, 3);
      push({ milestoneId: mNow.id, title: `${STORIES[k % STORIES.length]}`, type: "Story", priority: "Medium", points: pts, status: "Done", assigneeId: team[k % 5], resolvedAt: day(-(1 + (k % 12))) });
      left -= pts;
      k++;
    }
    const olderDone = Math.max(0, done - recent);
    if (olderDone) push({ milestoneId: mNow.id, title: "Setup and scaffolding", type: "Story", priority: "Medium", points: olderDone, status: "Done", assigneeId: team[0], resolvedAt: day(-18) });
    const doneSoFar = recent + olderDone;
    let open = total - doneSoFar;
    // Special open items (count toward remaining work).
    if (want.has("bugs")) {
      push({ milestoneId: mNow.id, title: "Crash on checkout", type: "Bug", priority: "Critical", points: 2, status: "To Do", assigneeId: team[1] });
      open -= 2;
      truth.add(`bugs:${id}`);
    } else if (decoy.has("bugs")) {
      push({ milestoneId: mNow.id, title: "Slow list rendering", type: "Bug", priority: "High", points: 2, status: "To Do", assigneeId: team[1] });
      open -= 2;
      decoys.push(`bugs:${id}`);
    }
    if (want.has("deps")) {
      push({ milestoneId: mNow.id, title: "Client: API credentials", type: "Dependency", priority: "High", points: 1, status: "Blocked", assigneeId: team[2], dueDate: day(-r.int(1, 8)) });
      open -= 1;
      truth.add(`deps:${id}`);
    } else if (decoy.has("deps")) {
      push({ milestoneId: mNow.id, title: "Client: test data", type: "Dependency", priority: "High", points: 1, status: "To Do", assigneeId: team[2], dueDate: day(r.int(1, 8)) });
      open -= 1;
      decoys.push(`deps:${id}`);
    }
    for (let j = 0; open > 0; j++) {
      const pts = Math.min(open, 5);
      push({ milestoneId: mNow.id, title: `${STORIES[(j + 3) % STORIES.length]} part ${j + 1}`, type: "Story", priority: "Medium", points: pts, status: j % 3 ? "To Do" : "In Progress", assigneeId: team[j % 5] });
      open -= pts;
    }

    // Effort: hours logged run `gap` points ahead of progress.
    const doneAll = issues.filter((i) => i.projectId === id && i.status === "Done").reduce((a, i) => a + i.points, 0);
    const totalAll = issues.filter((i) => i.projectId === id).reduce((a, i) => a + i.points, 0);
    const progress = (doneAll / totalAll) * 100;
    let gap = r.int(-12, 6);
    if (want.has("effort")) {
      gap = r.int(11, 28);
      truth.add(`effort:${id}`);
    } else if (decoy.has("effort")) {
      gap = r.int(7, 10);
      decoys.push(`effort:${id}`);
    }
    const plannedHours = 5_000;
    projects.push({ id, key, name: `Project ${key}`, client: `Client ${key}`, industry: "Software", pdId, pmId: "pm-a", plannedHours, loggedHours: Math.round((plannedHours * Math.max(1, progress + gap)) / 100), devCapacityPtsPerWeek: 30 });

    // Code review: 8 PRs.
    let share = 3;
    let waits = [0.6, 0.8, 1.0, 1.1, 1.3, 1.5, 1.8, 2.2];
    if (want.has("review")) {
      share = 6;
      waits = waits.map((w) => w + r.int(2, 4) + 0.3);
      truth.add(`review:${id}`);
    } else if (decoy.has("review")) {
      if (r.next() < 0.5) share = 6; // busy reviewer, but fast
      else waits = waits.map((w) => w + 2.5); // slow, but shared
      decoys.push(`review:${id}`);
    }
    for (let q = 0; q < 8; q++) prs.push({ id: `PR-${id}-${q + 1}`, projectId: id, title: `Change ${q + 1}`, authorId: team[(q + 1) % 5], reviewerId: q < share ? team[0] : team[1 + (q % 4)], reviewWaitDays: Math.round(waits[q] * 10) / 10 });

    // Reported status last week.
    let reported: "Green" | "Amber" | "Red" = s > 5 ? "Red" : s > 0 ? "Amber" : "Green";
    if (want.has("watermelon")) {
      reported = "Green";
      truth.add(`watermelon:${id}`);
    } else if (decoy.has("watermelon")) {
      reported = "Green"; // reported green on a merely tight project: not a watermelon
      decoys.push(`watermelon:${id}`);
    }
    // A Green report on a project that is really Red (from the slip or from the effort overrun) is a
    // watermelon whether or not it was planted that way.
    if (reported === "Green" && (s > 5 || gap > 20)) truth.add(`watermelon:${id}`);
    statusReports.push({ id: `SR-${id}`, projectId: id, weekOf: day(-7), reportedStatus: reported, summary: "Weekly report" });

    // Promises in meetings.
    if (want.has("promise")) {
      const f = r.pick(FEATURES);
      meetingNotes.push({ id: `MTG-${id}`, projectId: id, date: day(-3), title: "Client call", text: `Client asked about ${f.toLowerCase()}. Dana confirmed ${f} will be ready by 12 Dec.` });
      truth.add(`promise:${id}`);
    } else if (decoy.has("promise")) {
      const tracked = issues.find((i) => i.projectId === id && i.status !== "Done" && i.type === "Story") ?? issues.find((i) => i.projectId === id && i.type === "Story")!;
      const words = tracked.title.replace(/ part \d+$/, "");
      meetingNotes.push({ id: `MTG-${id}`, projectId: id, date: day(-3), title: "Client call", text: `${words} will be ready by 30 Dec as planned.` });
      decoys.push(`promise:${id}`);
    }
  }

  // Over-booking: a person from one project also booked on another.
  if (r.next() < 0.75) {
    const from = r.int(0, P - 1);
    const to = (from + 1) % P;
    const person = `p${from + 1}-e${r.int(1, 5)}`;
    allocations.push({ personId: person, projectId: `p${to + 1}`, pct: r.int(10, 40) });
    truth.add(`overload:${person}`);
  }
  if (r.next() < 0.5) {
    // Decoy: part-time person booked on two projects, total under 100%.
    const from = r.int(0, P - 1);
    const person = `p${from + 1}-e6`;
    const a = allocations.find((x) => x.personId === person && x.projectId === `p${from + 1}`)!;
    a.pct = 70;
    allocations.push({ personId: person, projectId: `p${((from + 2) % P) + 1}`, pct: r.int(10, 30) });
    decoys.push(`overload:${person}`);
  }

  const company: Company = {
    name: `Generated company ${seed}`,
    today: TODAY,
    people,
    allocations,
    projects,
    milestones,
    issues,
    pullRequests: prs,
    workflowRuns: projects.map((p) => ({ id: `CI-${p.id}-1`, projectId: p.id, conclusion: "success" as const, finishedAt: day(-1) })),
    meetingNotes,
    clientEmails: [],
    statusReports,
    leave: [],
    conversations: [],
  };
  return { company, truth, decoys };
}
