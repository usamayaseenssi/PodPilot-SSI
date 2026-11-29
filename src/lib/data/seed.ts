// Fictional demo tenant: "Aurora Tech Partners". Every name, client and number is made up.
// The figures quoted in PODPILOT_SPEC.md are targets; checkSeed() asserts them.
import { boundCompany } from "./context";
import type {
  LeaveRecord,
  Allocation,
  Company,
  Issue,
  IssueStatus,
  Milestone,
  Person,
  Project,
  PullRequest,
  SkillRow,
  Timesheet,
} from "../types";

export const DEMO_TODAY = "2026-11-23";

export function dayOffset(days: number): string {
  const d = new Date(`${DEMO_TODAY}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Deterministic pseudo-random number in [0, 1) from a string (same data on every run). */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10_000) / 10_000;
}

// ---------- People (52) ----------

const named: Person[] = [
  { id: "pd-daniel", name: "Daniel Becker", role: "PD", location: "Munich", skills: ["delivery"] },
  { id: "pd-ayesha", name: "Ayesha Malik", role: "PD", location: "Lahore", skills: ["delivery"] },
  { id: "pd-omar", name: "Omar Siddiqui", role: "PD", location: "Dubai", skills: ["delivery"] },
  { id: "pm-fatima", name: "Fatima Noor", role: "PM", pdId: "pd-daniel", location: "Lahore", skills: ["pm"] },
  { id: "pm-lukas", name: "Lukas Weber", role: "PM", pdId: "pd-ayesha", location: "Munich", skills: ["pm"] },
  { id: "pm-zainab", name: "Zainab Ali", role: "PM", pdId: "pd-ayesha", location: "Lahore", skills: ["pm"] },
  { id: "pm-ahmed", name: "Ahmed Raza", role: "PM", pdId: "pd-omar", location: "Dubai", skills: ["pm"] },
  { id: "qa-bilal", name: "Bilal Ahmed", role: "QA Lead", location: "Lahore", skills: ["qa", "automation"] },
  { id: "qa-mariam", name: "Mariam Shah", role: "QA Lead", location: "Lahore", skills: ["qa"] },
  { id: "am-noah", name: "Noah Fischer", role: "Account Manager", location: "Munich", skills: ["accounts"] },
  { id: "eng-usman", name: "Usman Tariq", role: "Senior Engineer", location: "Lahore", skills: ["backend", "iot"] },
  { id: "eng-hamza", name: "Hamza Iqbal", role: "Senior Engineer", location: "Lahore", skills: ["backend", "review"] },
  { id: "qa-sana", name: "Sana Javed", role: "QA", pdId: "pd-omar", location: "Dubai", skills: ["qa", "automation"] },
  // Principal engineer shared by all three of Daniel's projects.
  { id: "eng-imran", name: "Imran Haq", role: "Principal Engineer", pdId: "pd-daniel", location: "Lahore", skills: ["backend", "architecture"] },
];

const firstNames = [
  "Ali", "Zara", "Kamran", "Nida", "Felix", "Hassan", "Amna", "Jonas", "Saad", "Mahnoor",
  "Rehan", "Iqra", "Tobias", "Faisal", "Hira", "Max", "Danish", "Sadia", "Yusuf", "Komal",
  "Leon", "Asad", "Maryam", "Paul", "Talha", "Anum", "Bilawal", "Eman", "Moritz", "Haris",
  "Laiba", "Junaid", "Areeba", "Stefan",
];
const lastNames = [
  "Hussain", "Khan", "Butt", "Rana", "Schulz", "Mirza", "Chaudhry", "Wagner", "Sheikh", "Akhtar",
  "Nawaz", "Aslam", "Braun", "Haider", "Abbasi", "Koch", "Saeed", "Anwar", "Farooq", "Latif",
];

// Remaining 34 people are engineers, QA and designers spread across the six projects.
const teamPlan: { projectId: string; roles: Person["role"][] }[] = [
  { projectId: "atlas", roles: ["Engineer", "Engineer", "Engineer", "Engineer", "Designer"] },
  { projectId: "nova", roles: ["Engineer", "Engineer", "Engineer", "Engineer", "QA", "Designer"] },
  { projectId: "phoenix", roles: ["Engineer", "Engineer", "Engineer", "Engineer", "QA", "Designer"] },
  { projectId: "vega", roles: ["Engineer", "Engineer", "Engineer", "Engineer", "QA"] },
  { projectId: "lyra", roles: ["Engineer", "Engineer", "Engineer", "Engineer", "Engineer", "QA"] },
  { projectId: "orion", roles: ["Engineer", "Engineer", "Engineer", "Engineer", "Engineer", "Designer"] },
  // Appended last so the ids of everyone above stay stable.
  { projectId: "kite", roles: ["Engineer", "Engineer", "Engineer", "QA"] },
];

const projectPd: Record<string, string> = {
  atlas: "pd-daniel", nova: "pd-daniel", kite: "pd-daniel", phoenix: "pd-ayesha", vega: "pd-ayesha", lyra: "pd-omar", orion: "pd-omar",
};

// Engineering ladder: the first engineer on each team leads it; the rest follow this cycle.
const ladder: Person["role"][] = ["Senior Engineer", "Software Engineer", "Associate Engineer", "Software Engineer"];
export const LEVEL: Partial<Record<Person["role"], number>> = {
  "Associate Engineer": 1, "Software Engineer": 2, "Senior Engineer": 3, "Tech Lead": 4, "Principal Engineer": 5,
  QA: 2, "QA Lead": 4, Designer: 2, PM: 3, "Account Manager": 3, PD: 5,
};

// Each project's domain skill, so the skills matrix can show who could help where.
const domainSkill: Record<string, string> = {
  atlas: "customer-portal", nova: "hl7-fhir", kite: "internal-tools", phoenix: "e-commerce", vega: "iot", lyra: "optimization", orion: "data-pipelines",
};

const generated: Person[] = [];
const generatedAllocations: Allocation[] = [];
{
  let n = 0;
  const locations: Person["location"][] = ["Lahore", "Lahore", "Munich", "Dubai"];
  for (const team of teamPlan) {
    let eng = 0;
    for (const planned of team.roles) {
      const id = `p-${String(n + 1).padStart(2, "0")}`;
      const role: Person["role"] = planned === "Engineer" ? (eng === 0 ? "Tech Lead" : ladder[(eng - 1 + n) % ladder.length]) : planned;
      if (planned === "Engineer") eng++;
      generated.push({
        id,
        name: `${firstNames[n % firstNames.length]} ${lastNames[(n * 7) % lastNames.length]}`,
        role,
        pdId: projectPd[team.projectId],
        location: locations[n % locations.length],
        skills: role === "QA" ? ["qa"] : role === "Designer" ? ["design"] : [n % 2 ? "backend" : "frontend"],
        // Filled in by enrichPeople() below.
        skillLevels: { [domainSkill[team.projectId]]: 0 },
      });
      generatedAllocations.push({ personId: id, projectId: team.projectId, pct: 100 });
      n++;
    }
  }
}

export const people: Person[] = [...named, ...generated];

// Named people's allocations carry the planted capacity scenarios.
const namedAllocations: Allocation[] = [
  { personId: "pm-fatima", projectId: "atlas", pct: 50 },
  { personId: "pm-fatima", projectId: "nova", pct: 50 },
  { personId: "pm-lukas", projectId: "phoenix", pct: 100 },
  { personId: "pm-zainab", projectId: "vega", pct: 100 },
  { personId: "pm-ahmed", projectId: "lyra", pct: 50 },
  { personId: "pm-ahmed", projectId: "orion", pct: 50 },
  // Planted: QA lead double-booked across Atlas and Vega (120%).
  { personId: "qa-bilal", projectId: "atlas", pct: 60 },
  { personId: "qa-bilal", projectId: "vega", pct: 60 },
  { personId: "qa-mariam", projectId: "nova", pct: 50 },
  { personId: "qa-mariam", projectId: "phoenix", pct: 50 },
  // Planted: senior engineer booked at 140% across three projects.
  { personId: "eng-usman", projectId: "vega", pct: 60 },
  { personId: "eng-usman", projectId: "phoenix", pct: 40 },
  { personId: "eng-usman", projectId: "atlas", pct: 40 },
  // Planted: the single reviewer behind Vega's PR bottleneck.
  { personId: "eng-hamza", projectId: "vega", pct: 100 },
  // Planted: QA engineer on Orion with 60% idle time (the cross-PD move).
  { personId: "qa-sana", projectId: "orion", pct: 40 },
  { personId: "am-noah", projectId: "atlas", pct: 20 },
  // Principal engineer split three ways across Daniel's portfolio (100% total).
  { personId: "eng-imran", projectId: "atlas", pct: 30 },
  { personId: "eng-imran", projectId: "nova", pct: 30 },
  { personId: "eng-imran", projectId: "kite", pct: 40 },
];

export const allocations: Allocation[] = [...namedAllocations, ...generatedAllocations];

// ---------- Skills, seniority, managers (deterministic, so every run sees the same org) ----------

const stackSkills = ["react", "typescript", "node", "java", "python", "sql", "aws", "kubernetes"];
const fixedSkills: Record<string, Record<string, number>> = {
  "eng-usman": { node: 4, iot: 4, "customer-portal": 3, sql: 3, aws: 3 },
  "eng-hamza": { node: 5, typescript: 4, iot: 3, "code-review": 5 },
  "eng-imran": { java: 5, node: 4, aws: 5, "customer-portal": 4, sso: 4, "hl7-fhir": 3, architecture: 5 },
  "qa-bilal": { "qa-automation": 4, "customer-portal": 3, playwright: 4 },
  "qa-mariam": { "qa-automation": 3, "hl7-fhir": 2, "e-commerce": 3 },
  "qa-sana": { "qa-automation": 5, playwright: 5, "customer-portal": 2, "data-pipelines": 3 },
};

// Part-time staff (FTE below 1.0) for the capacity model.
const PART_TIME: Record<string, number> = { "qa-mariam": 0.8, "am-noah": 0.6, "p-05": 0.8, "p-11": 0.8 };

function enrichPeople() {
  const homeProject = (id: string) => allocations.find((a) => a.personId === id)?.projectId;
  const leadOf = (projectId: string) => generated.find((p) => p.role === "Tech Lead" && homeProject(p.id) === projectId)?.id;
  people.forEach((p, i) => {
    p.level = LEVEL[p.role] ?? 2;
    const [first, last] = p.name.toLowerCase().split(" ");
    p.email = `${first}.${last}@aurora.example`;
    const home = homeProject(p.id);
    if (fixedSkills[p.id]) p.skillLevels = fixedSkills[p.id];
    else if (p.role === "QA") p.skillLevels = { "qa-automation": 2 + (i % 3), playwright: 1 + (i % 4), ...(home ? { [domainSkill[home]]: 1 + (i % 3) } : {}) };
    else if (p.role === "Designer") p.skillLevels = { figma: 3 + (i % 3), "ux-research": 2 + (i % 3), accessibility: 1 + (i % 4) };
    else if (p.skillLevels && home) {
      // Engineers: two stack skills plus the project's domain, scaled by seniority.
      const lvl = p.level;
      p.skillLevels = {
        [stackSkills[i % stackSkills.length]]: Math.min(5, lvl + 1),
        [stackSkills[(i * 3 + 1) % stackSkills.length]]: Math.max(1, lvl - (i % 2)),
        [domainSkill[home]]: Math.max(1, Math.min(5, lvl - 1 + (i % 2))),
      };
    }
    // SSI Decisions portal-style employee record (fictional).
    p.employeeId = `AUR-${1001 + i}`;
    p.designation = p.role;
    p.department =
      p.role === "PD" || p.role === "PM" ? "Delivery" : p.role === "QA" || p.role === "QA Lead" ? "Quality" : p.role === "Designer" ? "Design" : p.role === "Account Manager" ? "Accounts" : "Engineering";
    p.fte = PART_TIME[p.id] ?? 1;
    p.joinDate = dayOffset(-Math.round(200 + hash01(`${p.id}join`) * 2400));
    // Skill rows: rating out of 10 (from the 1-5 level), last used, updated on, years of experience.
    const homeSkill = home ? domainSkill[home] : undefined;
    p.skillRows = Object.entries(p.skillLevels ?? {}).map(([skill, lvl]): SkillRow => {
      const r = hash01(`${p.id}:${skill}`);
      const current = skill === homeSkill || (fixedSkills[p.id] && lvl >= 4);
      return {
        skill,
        rating: Math.max(1, Math.min(10, lvl * 2 - (r < 0.5 ? 1 : 0))),
        lastUsed: dayOffset(-Math.round(current ? 2 + r * 25 : 40 + r * 420)),
        updatedOn: dayOffset(-Math.round(10 + r * 150)),
        years: Math.round((0.3 + lvl * 0.7 + r * 1.5) * 10) / 10,
      };
    });
    // Reporting lines: engineers and QA report to their project's tech lead; leads, PMs and QA leads to the PD.
    if (["PM", "Tech Lead", "Principal Engineer", "QA Lead", "Account Manager"].includes(p.role)) p.managerId = p.pdId ?? "pd-daniel";
    else if (home) p.managerId = leadOf(home) ?? projectPd[home];
  });
}
enrichPeople();

// What people know but never typed anywhere. Only an interview (Chaser ⇄ Persona) surfaces it.
const privateContext: Record<string, string> = {
  "eng-usman":
    "I'm blocked on the store sandbox integration tests for Phoenix: Kestrel still hasn't given me VPN access to their sandbox, I asked a week ago. I haven't escalated because I'm split across three projects and keep getting pulled into Vega.",
  "eng-imran":
    "The Kite approval rules engine is stuck because I keep getting pulled into Atlas production incidents. Also, I'm taking two weeks of leave from 14 Dec; it's not in the HR system yet.",
  "eng-hamza": "I'm the only one with merge rights on Vega, so reviews queue behind me. I'm also out 1 to 5 December.",
  "qa-bilal": "Honestly the Atlas regression suite needs about two more weeks. The estimate in Jira was made before the single sign-on callback bug showed up.",
  "p-07": "Medora's identity team lead is on holiday until 2 December, so the SAML metadata won't arrive before then.",
};
for (const p of people) if (privateContext[p.id]) p.privateContext = privateContext[p.id];

// ---------- Leave (HR) ----------
export const leave: LeaveRecord[] = [
  { id: "LV-hamza-dec", personId: "eng-hamza", from: dayOffset(8), to: dayOffset(12), recorded: true },
  { id: "LV-sana-dec", personId: "qa-sana", from: dayOffset(30), to: dayOffset(34), recorded: true },
  // Known only to Imran until an interview surfaces it.
  { id: "LV-imran-dec", personId: "eng-imran", from: dayOffset(21), to: dayOffset(34), recorded: false },
];

// ---------- Projects ----------

export const projects: Project[] = [
  { id: "atlas", key: "ATL", name: "Atlas", client: "Bluehaven Telecom", industry: "Telecommunications", pdId: "pd-daniel", pmId: "pm-fatima", plannedHours: 12_000, loggedHours: 6_600, devCapacityPtsPerWeek: 22 },
  { id: "nova", key: "NOV", name: "Nova", client: "Medora Health", industry: "Healthcare", pdId: "pd-daniel", pmId: "pm-fatima", plannedHours: 4_500, loggedHours: 2_700, devCapacityPtsPerWeek: 14 },
  { id: "kite", key: "KIT", name: "Kite", client: "Aurora (internal)", industry: "Internal tools", pdId: "pd-daniel", pmId: "pm-fatima", plannedHours: 1_500, loggedHours: 660, devCapacityPtsPerWeek: 10 },
  { id: "phoenix", key: "PHX", name: "Phoenix", client: "Kestrel Retail", industry: "Retail", pdId: "pd-ayesha", pmId: "pm-lukas", plannedHours: 6_000, loggedHours: 3_300, devCapacityPtsPerWeek: 18 },
  { id: "vega", key: "VEG", name: "Vega", client: "Ironpeak Manufacturing", industry: "Industry 4.0", pdId: "pd-ayesha", pmId: "pm-zainab", plannedHours: 5_000, loggedHours: 3_000, devCapacityPtsPerWeek: 14 },
  { id: "lyra", key: "LYR", name: "Lyra", client: "Tidewater Logistics", industry: "Supply chain", pdId: "pd-omar", pmId: "pm-ahmed", plannedHours: 4_000, loggedHours: 3_280, devCapacityPtsPerWeek: 15 },
  { id: "orion", key: "ORN", name: "Orion", client: "Solara Grid", industry: "Energy", pdId: "pd-omar", pmId: "pm-ahmed", plannedHours: 5_000, loggedHours: 3_750, devCapacityPtsPerWeek: 16 },
];

// What each project needs. Phoenix needs SSO experience its own team lacks (a planted gap; it promised SSO).
const requiredSkills: Record<string, { skill: string; min: number }[]> = {
  atlas: [{ skill: "customer-portal", min: 3 }, { skill: "java", min: 3 }, { skill: "aws", min: 3 }, { skill: "qa-automation", min: 3 }],
  nova: [{ skill: "hl7-fhir", min: 3 }, { skill: "node", min: 3 }, { skill: "react", min: 3 }, { skill: "qa-automation", min: 2 }],
  kite: [{ skill: "internal-tools", min: 2 }, { skill: "typescript", min: 3 }],
  phoenix: [{ skill: "e-commerce", min: 3 }, { skill: "sso", min: 3 }, { skill: "react", min: 3 }, { skill: "node", min: 3 }],
  vega: [{ skill: "iot", min: 3 }, { skill: "node", min: 3 }, { skill: "code-review", min: 4 }, { skill: "sql", min: 2 }],
  lyra: [{ skill: "optimization", min: 3 }, { skill: "python", min: 3 }, { skill: "sql", min: 3 }],
  orion: [{ skill: "data-pipelines", min: 3 }, { skill: "python", min: 3 }, { skill: "aws", min: 2 }],
};
for (const p of projects) p.requiredSkills = requiredSkills[p.id];

// ---------- Milestones and Jira issues ----------

interface MilestonePlan {
  id: string;
  projectId: string;
  name: string;
  start: number;
  due: number;
  total: number;
  done: number;
  /** Points resolved in the last 14 days (drives velocity). */
  recent: number;
}

const milestonePlans: MilestonePlan[] = [
  { id: "atlas-m1", projectId: "atlas", name: "M1 Discovery & design", start: -120, due: -80, total: 20, done: 20, recent: 0 },
  { id: "atlas-m2", projectId: "atlas", name: "M2 Account APIs", start: -80, due: -21, total: 30, done: 30, recent: 9 },
  { id: "atlas-m3", projectId: "atlas", name: "M3 Customer portal release", start: -21, due: 12, total: 50, done: 24, recent: 16 },
  { id: "nova-m1", projectId: "nova", name: "M1 Records migration", start: -70, due: -20, total: 25, done: 25, recent: 5 },
  { id: "nova-m2", projectId: "nova", name: "M2 Patient portal integration", start: -20, due: 5, total: 40, done: 18, recent: 16 },
  // Kite: internal timesheet tool, on track (a healthy project in Daniel's portfolio).
  { id: "kite-m1", projectId: "kite", name: "M1 Timesheet capture", start: -60, due: -14, total: 24, done: 24, recent: 4 },
  { id: "kite-m2", projectId: "kite", name: "M2 Approvals workflow", start: -14, due: 21, total: 30, done: 15, recent: 12 },
  { id: "phoenix-m1", projectId: "phoenix", name: "M1 Catalogue service", start: -80, due: -18, total: 30, done: 30, recent: 0 },
  { id: "phoenix-m2", projectId: "phoenix", name: "M2 Storefront v2", start: -18, due: 13, total: 60, done: 36, recent: 30 },
  { id: "vega-m3", projectId: "vega", name: "M3 Sensor ingestion", start: -90, due: -24, total: 60, done: 60, recent: 0 },
  { id: "vega-m4", projectId: "vega", name: "M4 Line-sensor dashboard", start: -24, due: 16, total: 45, done: 27, recent: 22 },
  { id: "lyra-m1", projectId: "lyra", name: "M1 Fleet data model", start: -100, due: -50, total: 30, done: 30, recent: 0 },
  { id: "lyra-m2", projectId: "lyra", name: "M2 Carrier integrations", start: -50, due: -7, total: 30, done: 30, recent: 18 },
  { id: "lyra-m3", projectId: "lyra", name: "M3 Route optimizer", start: -7, due: 35, total: 60, done: 6, recent: 6 },
  { id: "orion-m1", projectId: "orion", name: "M1 Meter data pipeline", start: -60, due: -13, total: 30, done: 30, recent: 6 },
  { id: "orion-m2", projectId: "orion", name: "M2 Grid telemetry API", start: -13, due: 11, total: 40, done: 26, recent: 22 },
];

// Baselines: due dates agreed at kickoff. Lyra's M2 was re-planned once (delivered a week after its baseline).
const rebaselined: Record<string, number> = { "lyra-m2": -14 };
export const milestones: Milestone[] = milestonePlans.map((m) => ({
  id: m.id,
  projectId: m.projectId,
  name: m.name,
  startDate: dayOffset(m.start),
  dueDate: dayOffset(m.due),
  baselineDue: dayOffset(rebaselined[m.id] ?? m.due),
}));

const storyTitles = [
  "API contract", "Validation rules", "Audit logging", "Error handling", "Unit tests", "Integration tests",
  "UI form", "Data mapping", "Performance tuning", "Access control", "Report export", "Retry logic",
  "Caching layer", "Search filters", "Notifications", "Config screen",
];

function splitPoints(total: number): number[] {
  const sizes = [5, 3, 8, 2, 5, 3, 1];
  const out: number[] = [];
  let left = total;
  let i = 0;
  while (left > 0) {
    const s = Math.min(sizes[i % sizes.length], left);
    out.push(s);
    left -= s;
    i++;
  }
  return out;
}

function teamOf(projectId: string): string[] {
  return allocations.filter((a) => a.projectId === projectId).map((a) => a.personId)
    .filter((id) => people.find((p) => p.id === id)?.role !== "PM");
}

// Special open issues that carry planted scenarios; their points count toward each milestone's open work.
const specialIssues: Omit<Issue, "id">[] = [
  { projectId: "atlas", milestoneId: "atlas-m3", title: "Account sync posts duplicate records under load", type: "Bug", priority: "Critical", points: 3, status: "In Progress", assigneeId: "p-01", startedAt: dayOffset(-3) },
  { projectId: "atlas", milestoneId: "atlas-m3", title: "Single sign-on callback fails for business accounts", type: "Bug", priority: "Critical", points: 3, status: "To Do", assigneeId: "p-02" },
  { projectId: "nova", milestoneId: "nova-m2", title: "Medora: HL7 sandbox credentials", type: "Dependency", priority: "High", points: 2, status: "Blocked", assigneeId: "p-06", dueDate: dayOffset(-3) },
  { projectId: "nova", milestoneId: "nova-m2", title: "Medora: identity provider SAML metadata", type: "Dependency", priority: "High", points: 2, status: "Blocked", assigneeId: "p-07", dueDate: dayOffset(-5) },
  { projectId: "nova", milestoneId: "nova-m2", title: "Platform team: shared consent service v2", type: "Dependency", priority: "High", points: 3, status: "Blocked", assigneeId: "p-08", dueDate: dayOffset(-8) },
  { projectId: "phoenix", milestoneId: "phoenix-m2", title: "Order export to CSV", type: "Story", priority: "High", points: 5, status: "In Progress", assigneeId: "p-12", startedAt: dayOffset(-4) },
  // Stale work the Chaser interviews about (the blockers live only in people's heads).
  { projectId: "phoenix", milestoneId: "phoenix-m2", title: "Store sandbox integration tests", type: "Story", priority: "High", points: 3, status: "In Progress", assigneeId: "eng-usman", startedAt: dayOffset(-8) },
  { projectId: "kite", milestoneId: "kite-m2", title: "Approval rules engine", type: "Story", priority: "High", points: 5, status: "In Progress", assigneeId: "eng-imran", startedAt: dayOffset(-9) },
];

function buildIssues(): Issue[] {
  const out: Issue[] = [];
  const counters: Record<string, number> = {};
  const nextId = (projectId: string) => {
    const key = projects.find((p) => p.id === projectId)!.key;
    counters[key] = (counters[key] ?? 100) + 1;
    return `${key}-${counters[key]}`;
  };

  for (const m of milestonePlans) {
    const team = teamOf(m.projectId);
    const specials = specialIssues.filter((s) => s.milestoneId === m.id);
    const specialPts = specials.reduce((s, x) => s + x.points, 0);
    let t = 0;
    const push = (points: number, status: IssueStatus, resolvedDaysAgo?: number) => {
      out.push({
        id: nextId(m.projectId),
        projectId: m.projectId,
        milestoneId: m.id,
        title: `${storyTitles[t % storyTitles.length]} (${m.name.split(" ")[0]})`,
        type: "Story",
        priority: "Medium",
        points,
        status,
        assigneeId: team[t % team.length],
        resolvedAt: resolvedDaysAgo === undefined ? undefined : dayOffset(-resolvedDaysAgo),
        startedAt: status === "In Progress" ? dayOffset(-(2 + (t % 3))) : undefined,
      });
      t++;
    };

    // Recent work is spread over the last 13 days (drives velocity); older work over the rest of
    // the milestone's window, never inside the last 14 days.
    const recent = splitPoints(m.recent);
    recent.forEach((p, i) => push(p, "Done", 1 + Math.floor((i * 13) / recent.length)));
    const older = splitPoints(m.done - m.recent);
    const hi = -m.start;
    const lo = Math.min(hi, Math.max(15, -m.due));
    older.forEach((p, i) => push(p, "Done", Math.round(hi - ((i + 0.5) * (hi - lo)) / older.length)));
    splitPoints(m.total - m.done - specialPts).forEach((p, i) => push(p, i % 3 === 0 ? "In Progress" : "To Do"));
    for (const s of specials) out.push({ ...s, id: nextId(m.projectId) });
  }
  return out;
}

export const issues: Issue[] = buildIssues();

// Effort factor per project: actual hours ÷ estimate. Lyra overruns (its planted story).
const EFFORT_FACTOR: Record<string, number> = { lyra: 1.45, atlas: 1.12, nova: 1.08, phoenix: 1.05, vega: 1.1, orion: 0.98, kite: 1.0 };

/** History for the math: created dates, scope added after baseline, rework, estimated and actual hours. */
function enrichIssues() {
  for (const m of milestonePlans) {
    const items = issues.filter((i) => i.milestoneId === m.id);
    const open = items.filter((i) => i.status !== "Done");
    // Roughly the last 15% of open items (and every bug) arrived after the baseline was agreed.
    const late = new Set(open.slice(Math.max(0, open.length - Math.ceil(open.length * 0.15))).map((i) => i.id));
    for (const i of items) {
      const r = hash01(i.id);
      const added = late.has(i.id) || i.type === "Bug";
      i.addedAfterBaseline = added;
      i.rework = i.type === "Bug";
      const created = added ? m.start + Math.round((Math.min(-3, m.due) - m.start) * (0.45 + r * 0.4)) : m.start - Math.round(2 + r * 5);
      i.createdAt = dayOffset(Math.min(created, i.resolvedAt ? Math.round((Date.parse(i.resolvedAt) - Date.parse(DEMO_TODAY)) / 86_400_000) - 1 : 0));
      i.estimateHours = Math.round(i.points * (5 + r * 2) * 2) / 2;
      if (i.status === "Done") {
        const f = (EFFORT_FACTOR[m.projectId] ?? 1) * (0.8 + hash01(`${i.id}a`) * 0.45);
        i.actualHours = Math.round(i.estimateHours * f * 2) / 2;
      }
    }
  }
}
enrichIssues();

// ---------- GitHub ----------

const vegaWaits = [1.2, 2.0, 2.8, 3.1, 3.3, 3.5, 3.9, 4.4, 5.0, 6.1];
const vegaReviewers = ["eng-hamza", "p-17", "eng-hamza", "eng-hamza", "p-18", "eng-hamza", "eng-hamza", "p-19", "eng-hamza", "eng-hamza"];

/** Pull request titles that read like real work on each project (fictional). */
const PR_TITLES: Record<string, string[]> = {
  vega: [
    "Line-sensor dashboard: date range filter",
    "Chart tooltips for sensor readings",
    "Loading and empty states for widgets",
    "Export a chart as an image",
    "Alert thresholds per production line",
    "Widget layout saved per user",
    "Downsample readings for long ranges",
    "Shift summary panel",
    "Dark theme for the control-room screen",
    "Accessibility pass on dashboard widgets",
  ],
  atlas: ["Account settings page with fewer steps", "Stop duplicate records in account sync", "SSO callback for business accounts", "Integration tests for portal APIs"],
  nova: ["HL7 parser for lab results", "Consent screen with compliance wording", "Patient lookup pagination", "SAML login for clinic staff"],
  phoenix: ["Storefront product listing grid", "Order export to CSV", "Store sandbox integration tests", "Checkout address validation"],
  lyra: ["Distance matrix cache for the optimizer", "Cluster delivery stops by area", "Route summary view", "Carrier status sync endpoint"],
  orion: ["Batch telemetry ingest", "Flag anomalous meter readings", "Rate limits on the telemetry API", "Backfill missed meter readings"],
};

export const pullRequests: PullRequest[] = [
  ...vegaWaits.map((w, i) => ({
    id: `PR-vega-${80 + i}`,
    projectId: "vega",
    title: PR_TITLES.vega[i] ?? `Dashboard change ${i + 1}`,
    authorId: ["p-17", "p-18", "p-19", "eng-usman"][i % 4],
    reviewerId: vegaReviewers[i],
    reviewWaitDays: w,
  })),
  ...["atlas", "nova", "phoenix", "lyra", "orion"].flatMap((projectId, pi) =>
    [0, 1, 2, 3].map((i) => {
      const team = teamOf(projectId).filter((id) => id.startsWith("p-"));
      return {
        id: `PR-${projectId}-${40 + i}`,
        projectId,
        title: PR_TITLES[projectId]?.[i] ?? `Change ${i + 1}`,
        authorId: team[i % team.length],
        reviewerId: team[(i + 1) % team.length],
        reviewWaitDays: [0.6, 0.9, 1.3, 0.8][(i + pi) % 4],
      };
    }),
  ),
];

export const workflowRuns = projects.flatMap((p, pi) =>
  [0, 1, 2].map((i) => ({
    id: `CI-${p.id}-${500 + pi * 10 + i}`,
    projectId: p.id,
    conclusion: "success" as const,
    finishedAt: dayOffset(-i),
  })),
);

// ---------- Meetings, client email, status reports ----------

export const meetingNotes = [
  {
    id: "MTG-phoenix-11", projectId: "phoenix", date: dayOffset(-6), title: "Kestrel weekly client call",
    text: "Kestrel asked about store-staff login. Ayesha confirmed SSO will be live by 12 Dec. Order export will be ready by 5 Dec. Next call Thursday.",
  },
  {
    id: "MTG-atlas-08", projectId: "atlas", date: dayOffset(-4), title: "Atlas steering meeting",
    text: "Bluehaven confirmed UAT window. Customer portal release will go out on 5 Dec. Bilal flagged that QA is stretched between Atlas and Vega.",
  },
  {
    id: "MTG-vega-05", projectId: "vega", date: dayOffset(-3), title: "Vega stand-up summary",
    text: "PR reviews are queuing behind Hamza again. Usman is covering Vega, Phoenix and Atlas tickets this sprint.",
  },
  {
    id: "MTG-orion-03", projectId: "orion", date: dayOffset(-2), title: "Orion sprint review",
    text: "Telemetry API on track. Sana has spare QA time after the regression suite was automated.",
  },
  // Client decisions and requests for the meeting → Jira workflow.
  {
    id: "MTG-phoenix-12", projectId: "phoenix", date: dayOffset(-1), title: "Kestrel product sync",
    text: "Kestrel asked for a store locator page on Storefront v2 before 12 Dec. They also want the order export to include store codes. Agreed that SSO for store staff moves to January.",
  },
  {
    id: "MTG-atlas-09", projectId: "atlas", date: dayOffset(-1), title: "Bluehaven usability review",
    text: "Usability tests showed customers get lost on the account settings page; Bluehaven wants it reworked with fewer steps. Decision: keep the 5 Dec date for the customer portal release.",
  },
  {
    id: "MTG-lyra-04", projectId: "lyra", date: dayOffset(-2), title: "Tidewater roadmap call",
    text: "Tidewater wants the route optimizer to support delivery time windows. Agreed to plan it as a new feature after M3. They also asked to change the route summary to show distance per stop.",
  },
  {
    id: "MTG-nova-06", projectId: "nova", date: dayOffset(-2), title: "Medora compliance check-in",
    text: "Medora's compliance team rejected the consent wording; the consent screen needs to be redone with their new text. Medora will send the SAML metadata after 2 Dec.",
  },
  {
    id: "MTG-kite-02", projectId: "kite", date: dayOffset(-1), title: "Kite ops sync",
    text: "Aurora ops confirmed the approvals workflow release moves to 18 Dec.",
  },
];

export const clientEmails = [
  {
    id: "EML-atlas-21", projectId: "atlas", date: dayOffset(-2), from: "programme.office@bluehaven.example",
    subject: "Portal release date", body: "Thanks for the update. We are counting on the customer portal release on 5 Dec as agreed.",
  },
  {
    id: "EML-nova-14", projectId: "nova", date: dayOffset(-1), from: "it.lead@medora.example",
    subject: "Portal go-live", body: "Our board expects the patient portal integration by 28 Nov. Please confirm we are still on track.",
  },
];

export const statusReports = [
  { id: "SR-atlas-w47", projectId: "atlas", weekOf: dayOffset(-7), reportedStatus: "Amber" as const, summary: "Portal release tight but achievable." },
  { id: "SR-nova-w47", projectId: "nova", weekOf: dayOffset(-7), reportedStatus: "Green" as const, summary: "Integration progressing well, no blockers." },
  { id: "SR-kite-w47", projectId: "kite", weekOf: dayOffset(-7), reportedStatus: "Green" as const, summary: "Approvals workflow on plan." },
  { id: "SR-phoenix-w47", projectId: "phoenix", weekOf: dayOffset(-7), reportedStatus: "Green" as const, summary: "Storefront v2 on plan." },
  { id: "SR-vega-w47", projectId: "vega", weekOf: dayOffset(-7), reportedStatus: "Amber" as const, summary: "Dashboard on plan, team busy." },
  { id: "SR-lyra-w47", projectId: "lyra", weekOf: dayOffset(-7), reportedStatus: "Amber" as const, summary: "Optimizer started, watching spend." },
  { id: "SR-orion-w47", projectId: "orion", weekOf: dayOffset(-7), reportedStatus: "Green" as const, summary: "Telemetry API on plan." },
];


// ---------- Timesheets (12 weeks, hours per person per project) ----------
function mondayOf(offset: number) {
  const d = new Date(`${dayOffset(offset)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
export const timesheets: Timesheet[] = [];
for (let w = 12; w >= 1; w--) {
  const week = mondayOf(-7 * w);
  for (const a of allocations) {
    const p = people.find((x) => x.id === a.personId);
    if (!p || p.role === "PD") continue;
    const factor = (EFFORT_FACTOR[a.projectId] ?? 1) > 1.3 ? 1.12 : 1;
    const hours = 40 * (p.fte ?? 1) * (a.pct / 100) * factor * (0.9 + hash01(`${a.personId}${a.projectId}${week}`) * 0.2);
    timesheets.push({ id: `TS-${a.personId}-${a.projectId}-${week}`, personId: a.personId, projectId: a.projectId, week, hours: Math.round(hours * 2) / 2 });
  }
}

/** The shared base company (loaded from MongoDB into this object by store.ts). */
export const baseCompany: Company = {
  name: "Aurora Tech Partners",
  today: DEMO_TODAY,
  people,
  allocations,
  projects,
  milestones,
  issues,
  pullRequests,
  workflowRuns,
  meetingNotes,
  clientEmails,
  statusReports,
  leave,
  timesheets,
};

/**
 * The company everyone reads. It resolves to the copy bound to the current run (curveball,
 * what-if, accuracy test, agent run) when there is one, otherwise to the shared base.
 */
const current = () => boundCompany() ?? baseCompany;
export const company: Company = new Proxy({} as Company, {
  get: (_t, prop) => Reflect.get(current(), prop),
  set: (_t, prop, value) => Reflect.set(current(), prop, value),
  has: (_t, prop) => Reflect.has(current(), prop),
  ownKeys: () => Reflect.ownKeys(current()),
  getOwnPropertyDescriptor: (_t, prop) => {
    const d = Reflect.getOwnPropertyDescriptor(current(), prop);
    return d ? { ...d, configurable: true } : undefined;
  },
});

/** Record ids per company object (cached), so evidence is checked against the right data. */
const indexCache = new WeakMap<object, Set<string>>();
function indexOf(c: Company): Set<string> {
  // Arrays are replaced (not mutated) when data loads, so the people array identifies a version.
  let idx = indexCache.get(c.people);
  if (!idx) {
    idx = new Set<string>();
    for (const list of [c.people, c.projects, c.milestones, c.issues, c.pullRequests, c.workflowRuns, c.meetingNotes, c.clientEmails, c.statusReports, c.leave ?? []])
      for (const r of list) idx.add(r.id);
    indexCache.set(c.people, idx);
  }
  return idx;
}

/** Does a record with this id exist in the current company (including this run's interviews)? */
export function hasRecord(id: string): boolean {
  const c = current();
  return indexOf(c).has(id) || (c.conversations ?? []).some((x) => x.id === id);
}

const pristine: string = JSON.stringify(baseCompany);
/** A fresh copy of the built-in demo company (the seed for MongoDB, and the offline fallback). */
export const builtInCompany = (): Company => JSON.parse(pristine);
