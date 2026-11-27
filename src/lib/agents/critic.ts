// The Evidence Critic is deliberately code, not a model: every cited record must exist in the
// source systems, and every number must match a fresh computation from those records.
import { hasRecord } from "../data/seed";
import { allocationPct, projectHealth, scopedProjects } from "../metrics";
import type { Finding, Scope } from "../types";

export interface Verdict {
  ok: boolean;
  reason?: string;
}

function recompute(name: NonNullable<Finding["metric"]>["name"], subjectId: string): number {
  switch (name) {
    case "allocationPct":
      return allocationPct(subjectId);
    case "slipDays":
      return projectHealth(subjectId).active.slipDays;
    case "effortGapPct":
      return projectHealth(subjectId).effortGapPct;
    case "topReviewerSharePct":
      return projectHealth(subjectId).reviews.topReviewerSharePct;
  }
}

/** When a metric means something is wrong (same thresholds as the computed project status). */
const MATERIAL: Partial<Record<NonNullable<Finding["metric"]>["name"], (v: number, subjectId: string) => boolean>> = {
  slipDays: (v) => v > 0,
  allocationPct: (v) => v > 100,
  effortGapPct: (v) => v > 10,
  topReviewerSharePct: (_v, projectId) => projectHealth(projectId).reviews.medianWaitDays > 3,
};

export function verify(f: Finding, scope: Scope): Verdict {
  if (!scopedProjects(scope).some((p) => p.id === f.projectId))
    return { ok: false, reason: `Project "${f.projectId}" is outside this viewer's scope.` };
  if (!f.evidence?.length) return { ok: false, reason: "No evidence cited." };
  const missing = f.evidence.filter((id) => !hasRecord(id));
  if (missing.length) return { ok: false, reason: `Evidence ${missing.join(", ")} not found in any source system.` };
  if (f.metric) {
    let actual: number;
    try {
      actual = recompute(f.metric.name, f.metric.subjectId);
    } catch {
      const expected = f.metric.name === "allocationPct" ? "a person id (e.g. eng-usman)" : `a project id (${scopedProjects(scope).map((p) => p.id).join(", ")})`;
      return { ok: false, reason: `Cannot recompute ${f.metric.name} for "${f.metric.subjectId}": subjectId must be ${expected}.` };
    }
    if (Math.abs(actual - f.metric.value) > 0.5)
      return { ok: false, reason: `Claimed ${f.metric.name}=${f.metric.value}, but the source data gives ${actual}.` };
    // Materiality: a correct number that is not a problem is a false alarm, not a finding.
    const isProblem = MATERIAL[f.metric.name];
    const notAProblem = isProblem !== undefined && !isProblem(actual, f.metric.subjectId);
    if (notAProblem) return { ok: false, reason: `${f.metric.name}=${actual} is within the healthy range, so it is not a problem to report.` };
  }
  return { ok: true };
}
