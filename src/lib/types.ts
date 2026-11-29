export type Rag = "Green" | "Amber" | "Red";

export type Role =
  | "PD"
  | "PM"
  | "QA Lead"
  | "Tech Lead"
  | "Principal Engineer"
  | "Senior Engineer"
  | "Software Engineer"
  | "Associate Engineer"
  | "Engineer"
  | "QA"
  | "Designer"
  | "Account Manager";

/** Roles that build or test software (used for capacity and staffing what-ifs). */
export const DELIVERY_ROLES: Role[] = [
  "Tech Lead", "Principal Engineer", "Senior Engineer", "Software Engineer", "Associate Engineer", "Engineer", "QA", "QA Lead",
];

export interface Person {
  id: string;
  name: string;
  role: Role;
  pdId?: string;
  location: "Lahore" | "Munich" | "Dubai";
  /** Skill tags; "qa" marks testers for the staffing what-if. */
  skills: string[];
  /** Proficiency 1 (learning) to 5 (expert) per skill, for the skills matrix. */
  skillLevels?: Record<string, number>;
  /** Seniority 1 (associate) to 5 (principal / director). */
  level?: number;
  managerId?: string;
  email?: string;
  /** What this person knows but never typed into any system (only an interview can surface it). */
  privateContext?: string;
  /** SSI Decisions portal-style employee fields (fictional). */
  employeeId?: string;
  designation?: string;
  department?: "Delivery" | "Engineering" | "Quality" | "Design" | "Accounts";
  /** Full-time equivalent, 0.5-1.0. */
  fte?: number;
  joinDate?: string;
  /** Skill rows exactly as kept on the SSI portal: self-rating 1-10, dates and years of experience. */
  skillRows?: SkillRow[];
}

export interface SkillRow {
  skill: string;
  /** Self-rating 1-10. */
  rating: number;
  updatedOn: string;
  lastUsed: string;
  years: number;
}

export interface Timesheet {
  id: string;
  personId: string;
  projectId: string;
  /** Monday of the week. */
  week: string;
  hours: number;
}

export interface Allocation {
  personId: string;
  projectId: string;
  pct: number;
}

export interface Project {
  id: string;
  key: string;
  name: string;
  client: string;
  industry: string;
  pdId: string;
  pmId: string;
  /** Effort planned for the whole project, in hours (from the estimate). */
  plannedHours: number;
  /** Hours logged so far (timesheets). */
  loggedHours: number;
  /** Max points/week the dev team can deliver; caps QA what-if gains. */
  devCapacityPtsPerWeek: number;
  /** Extra points/week from approved staffing changes (session overlay; never in the seed). */
  velocityBoost?: number;
  /** Skills the project needs and the minimum proficiency (1-5) to cover each one. */
  requiredSkills?: { skill: string; min: number }[];
  /** Link to the real Jira project (set by scripts/seed-jira.ts). */
  jira?: ExternalLink;
  /** Link to the real GitHub repository (set by scripts/seed-github.ts). */
  github?: ExternalLink;
}

/** A pointer to the same record in a real external system. */
export interface ExternalLink {
  key: string;
  url: string;
}

export interface Milestone {
  id: string;
  projectId: string;
  name: string;
  startDate: string;
  dueDate: string;
  /** The due date agreed at kickoff; drift is measured against it. */
  baselineDue?: string;
  /** The Jira epic that holds this milestone's work. */
  jira?: ExternalLink;
}

export type IssueStatus = "To Do" | "In Progress" | "Blocked" | "Done";

export interface Issue {
  id: string;
  projectId: string;
  milestoneId: string;
  title: string;
  type: "Story" | "Bug" | "Dependency";
  priority: "Low" | "Medium" | "High" | "Critical";
  points: number;
  status: IssueStatus;
  assigneeId: string;
  dueDate?: string;
  resolvedAt?: string;
  /** When work started (In Progress items); long-running items are candidates for a Chaser interview. */
  startedAt?: string;
  /** When the item was created (scope history). */
  createdAt?: string;
  /** Estimated and actual effort in hours (actual only once done). */
  estimateHours?: number;
  actualHours?: number;
  /** Added after the milestone's baseline was agreed (scope change). */
  addedAfterBaseline?: boolean;
  /** Rework: fixing or redoing something already delivered. */
  rework?: boolean;
  /** The real Jira issue. Dates and history stay authoritative in MongoDB (Jira cannot backdate). */
  jira?: ExternalLink;
}

export interface PullRequest {
  id: string;
  projectId: string;
  title: string;
  authorId: string;
  reviewerId: string;
  reviewWaitDays: number;
  /** The real pull request on GitHub. */
  github?: ExternalLink;
}

export interface WorkflowRun {
  id: string;
  projectId: string;
  conclusion: "success" | "failure";
  finishedAt: string;
}

export interface MeetingNote {
  id: string;
  projectId: string;
  date: string;
  title: string;
  text: string;
}

export interface ClientEmail {
  id: string;
  projectId: string;
  date: string;
  from: string;
  subject: string;
  body: string;
}

export interface StatusReport {
  id: string;
  projectId: string;
  weekOf: string;
  reportedStatus: Rag;
  summary: string;
}

/** Planned leave (HR). */
export interface LeaveRecord {
  id: string;
  personId: string;
  from: string;
  to: string;
  /** In the HR system, or only known to the person (found by an interview). */
  recorded: boolean;
}

/** One agent-to-person interview (Chaser asks, Persona answers as the fictional employee). */
export interface Conversation {
  id: string;
  personId: string;
  projectId: string;
  about: string;
  turns: { from: "Chaser" | "Persona"; text: string }[];
  /** What the interview revealed, if anything. */
  revealed?: string;
}

export interface Company {
  name: string;
  today: string;
  leave?: LeaveRecord[];
  /** Weekly hours per person per project (timesheets). */
  timesheets?: Timesheet[];
  /** Interviews made during the current run (run-scoped, never stored in the base data). */
  conversations?: Conversation[];
  people: Person[];
  allocations: Allocation[];
  projects: Project[];
  milestones: Milestone[];
  issues: Issue[];
  pullRequests: PullRequest[];
  workflowRuns: WorkflowRun[];
  meetingNotes: MeetingNote[];
  clientEmails: ClientEmail[];
  statusReports: StatusReport[];
}

// ---------- Workflow 2: client meeting -> lead inbox -> Jira ----------

/** What kind of request a sentence from a client meeting turned out to be. */
export type ChangeItemType = "feature" | "change" | "rework" | "date" | "decision";

/** The impact of one item, computed by code (never the model) from the records. */
export interface ChangeImpact {
  pointsAdded: number;
  before: { p50: string; p85: string };
  after: { p50: string; p85: string };
  peopleAffected: string[];
}

/** One sub-task of a change item, with its own estimate and (once assigned) its own person and dates. */
export interface SubTaskDraft {
  id: string;
  title: string;
  skill: string;
  complexity: number;
  /** Base effort for an expert (hours), before any person's skill or focus is applied. */
  mostLikelyHours: number;
  phases: { key: string; label: string; p50: number; p85: number }[];
  hoursP50: number;
  hoursP85: number;
  personId?: string;
  reason?: string;
  start?: string;
  finishP50?: string;
  finishP85?: string;
  /** Top candidates the Assignment agent ranked (for the lead to reassign without recomputing). */
  candidates?: { personId: string; name: string; score: number; blocked?: string }[];
  /** Set once the lead approves and the ticket is created. */
  jira?: ExternalLink;
}

/** One item extracted from a client meeting, tracked from the PD's notes to a Jira ticket. */
export interface ChangeCard {
  id: string;
  sessionId: string;
  projectId: string;
  pdId: string;
  /** The tech lead (or PM, if the project has none) who owns this request. */
  leadId: string;
  type: ChangeItemType;
  /** Plain summary of the request. */
  summary: string;
  /** The sentence from the notes this came from. */
  quote: string;
  /** For "change" / "rework": the existing Jira issues this touches. */
  linkedIssueKeys: string[];
  /** For "date": the milestone and the new date agreed. */
  milestoneId?: string;
  newDate?: string;
  /** For "date": the new date checked against the Monte Carlo landing range for that milestone. */
  dateCheck?: { milestoneName: string; currentDue: string; p50: string; p85: string; verdict: "fits" | "tight" | "at_risk" };
  /** Why the lead dismissed it, if they said. */
  dismissReason?: string;
  impact?: ChangeImpact;
  /** For feature / change / rework: what the Planner needs to size the work (set at extraction). */
  mostLikelyHours?: number;
  complexity?: number;
  skill?: string;
  /** Set by the Planner once the lead accepts the card. */
  subtasks?: SubTaskDraft[];
  /** "logged": a decision/date item the lead acknowledged (no Jira ticket -- there is no new work). */
  state: "sent" | "accepted" | "in_jira" | "logged" | "dismissed";
  meetingNoteId?: string;
  /** How the item was produced: live model, or the rule-based fallback. */
  source: "model" | "rules";
  createdAt: string;
  updatedAt: string;
}

/** Whose projects an agent run covers: a PD and their projects. */
export interface Scope {
  role: "PD";
  id: string;
}

export type Severity = "low" | "medium" | "high" | "critical";

export interface Finding {
  id: string;
  agent: string;
  projectId: string;
  claim: string;
  severity: Severity;
  /** Record ids from the source systems; the Critic checks each one exists. */
  evidence: string[];
  /** Optional number the Critic re-computes from source data. */
  metric?: { name: MetricName; value: number; subjectId: string };
}

export type MetricName =
  | "slipDays"
  | "allocationPct"
  | "effortGapPct"
  | "topReviewerSharePct";

export interface Risk {
  id: string;
  projectId: string;
  headline: string;
  severity: Severity;
  /** Forecast days late on the active milestone (0 when on time); risks are ranked by it. */
  slipDays: number;
  findingIds: string[];
}

export interface Action {
  id: string;
  riskId: string;
  projectId: string;
  title: string;
  ownerId: string;
  /** Set when the action borrows someone from another PD: that PD must approve. */
  approverPdId?: string;
}

export type AgentEventType =
  | "plan"
  | "start"
  | "tool_call"
  | "finding"
  | "reject"
  | "revise"
  | "accept"
  | "risk"
  | "action"
  | "brief"
  | "done"
  | "info"
  | "model"
  | "message"
  | "handoff"
  | "fallback"
  | "error";

/** A typed agent-to-agent hand-off: what moves, why, with which evidence, and its state. */
export interface HandoffCard {
  from: string;
  to: string;
  intent: "investigate" | "verify" | "re-check" | "correlate" | "plan actions" | "write brief" | "deliver";
  subject: string;
  evidence: string[];
  facts?: Record<string, string | number>;
  state: "handed_off" | "in_review" | "sent_back" | "done";
}

export interface AgentEvent {
  t: number;
  agent: string;
  type: AgentEventType;
  message: string;
  data?: unknown;
}
