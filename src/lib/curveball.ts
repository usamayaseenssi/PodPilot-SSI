// Curveballs: a real-world event changes the data for ONE run (the viewer's working copy), and the
// agents re-plan. The base data and every other viewer are untouched.
import { company } from "./data/seed";
import { activeMilestone } from "./metrics";
import type { Company } from "./types";
import { addDays } from "./dates";

export type ScenarioOp =
  | { type: "remove-person"; personId: string }
  | { type: "shift-due"; projectId: string; days: number }
  | { type: "incident"; projectId: string; bugs: number }
  | { type: "scope-add"; projectId: string; points: number };

export const PRESETS: { id: string; label: string; text: string; ops: ScenarioOp[] }[] = [
  { id: "bilal-resigns", label: "QA lead Bilal resigns today", text: "QA lead Bilal Ahmed resigns today", ops: [{ type: "remove-person", personId: "qa-bilal" }] },
  { id: "atlas-earlier", label: "Bluehaven moves Atlas 1 week earlier", text: "Bluehaven moves the Atlas deadline one week earlier", ops: [{ type: "shift-due", projectId: "atlas", days: -7 }] },
  { id: "orion-incident", label: "P1 production incident on Orion", text: "P1 production incident on Orion", ops: [{ type: "incident", projectId: "orion", bugs: 3 }] },
  { id: "lyra-scope", label: "Tidewater adds 20 points of scope to Lyra", text: "Tidewater adds 20 points of new scope to Lyra this milestone", ops: [{ type: "scope-add", projectId: "lyra", points: 20 }] },
];


/** Rule-based reading of free text (used when no model is configured, and to check the model). */
export function parseScenario(text: string): ScenarioOp[] {
  const t = text.toLowerCase();
  const project = company.projects.find((p) => t.includes(p.name.toLowerCase()) || t.includes(p.client.toLowerCase().split(" ")[0]));
  const person = company.people.find((p) => t.includes(p.name.toLowerCase()) || t.includes(p.name.split(" ")[0].toLowerCase()));
  const num = Number(/(\d+)\s*(%|percent|week|day)/.exec(t)?.[1] ?? NaN);
  const ops: ScenarioOp[] = [];
  if (person && /resign|quit|leav|sick|off|unavailable/.test(t)) ops.push({ type: "remove-person", personId: person.id });
  if (project && /deadline|due|earlier|sooner|pulled|moves?/.test(t) && !/scope|feature|adds?/.test(t)) {
    const weeks = /week/.test(t) ? (Number.isFinite(num) ? num : 1) : 0;
    const days = /day/.test(t) && Number.isFinite(num) ? num : weeks * 7 || 7;
    ops.push({ type: "shift-due", projectId: project.id, days: /later|extend|push/.test(t) ? days : -days });
  }
  if (project && /incident|outage|p1|sev|production/.test(t)) ops.push({ type: "incident", projectId: project.id, bugs: 3 });
  if (project && /scope|new feature|adds?|change request/.test(t)) {
    const pts = Number(/(\d+)\s*(points?|pts|story)/.exec(t)?.[1] ?? NaN);
    ops.push({ type: "scope-add", projectId: project.id, points: Number.isFinite(pts) ? pts : 20 });
  }
  return ops;
}

/** Plain-language description of an op, for the War Room. */
export function describe(op: ScenarioOp): string {
  const name = (id: string) => company.people.find((p) => p.id === id)?.name ?? company.projects.find((p) => p.id === id)?.name ?? id;
  switch (op.type) {
    case "remove-person":
      return `${name(op.personId)} leaves: their allocations are removed.`;
    case "shift-due":
      return `${name(op.projectId)}'s active milestone moves ${Math.abs(op.days)} days ${op.days < 0 ? "earlier" : "later"}.`;
    case "incident":
      return `${name(op.projectId)} gets ${op.bugs} critical production bugs in the active milestone.`;
    case "scope-add":
      return `${name(op.projectId)} gets ${op.points} points of new scope in the active milestone.`;
  }
}

/** Apply ops to a working copy (the caller binds that copy to the run). */
export function applyScenario(c: Company, ops: ScenarioOp[]) {
  for (const op of ops) {
    if (op.type === "remove-person") c.allocations = c.allocations.filter((a) => a.personId !== op.personId);
    if (op.type === "shift-due") {
      const m = activeMilestone(op.projectId);
      c.milestones = c.milestones.map((x) => (x.id === m.id ? { ...x, dueDate: addDays(x.dueDate, op.days) } : x));
    }
    if (op.type === "incident") {
      const m = activeMilestone(op.projectId);
      const p = c.projects.find((x) => x.id === op.projectId)!;
      const owner = c.allocations.find((a) => a.projectId === op.projectId)?.personId ?? p.pmId;
      for (let i = 0; i < op.bugs; i++)
        c.issues = [
          ...c.issues,
          { id: `${p.key}-9${i + 1}`, projectId: p.id, milestoneId: m.id, title: `P1 incident: production fault ${i + 1}`, type: "Bug", priority: "Critical", points: 3, status: "To Do", assigneeId: owner },
        ];
    }
    if (op.type === "scope-add") {
      const m = activeMilestone(op.projectId);
      const p = c.projects.find((x) => x.id === op.projectId)!;
      const owner = c.allocations.find((a) => a.projectId === op.projectId)?.personId ?? p.pmId;
      const chunks = Math.max(1, Math.round(op.points / 5));
      for (let i = 0; i < chunks; i++)
        c.issues = [
          ...c.issues,
          { id: `${p.key}-8${i + 1}`, projectId: p.id, milestoneId: m.id, title: `New client scope ${i + 1}`, type: "Story", priority: "High", points: Math.round(op.points / chunks), status: "To Do", assigneeId: owner },
        ];
    }
  }
}
