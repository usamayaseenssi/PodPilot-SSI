// Assignment: ranks people for a sub-task (skill, free capacity, context, switch cost) and proposes
// who, when and why. The model may only pick among candidates that already passed the hard limits in
// code (load, leave, skill) -- whatever it answers, a choice outside that list is never used. This is
// the Critic for this workflow: membership in the candidate list is the whole check.
import { z } from "zod";
import { company } from "../data/seed";
import { complete, isLive, parseJson } from "../llm";
import { estimateTask, rankCandidates, type Candidate } from "../math/plan";
import type { SubTaskDraft } from "../types";

const PickSchema = z.object({ personId: z.string().min(1), reason: z.string().min(5).max(220) });

/** Live mode: let the model choose among the top candidates and explain why, in the lead's language. */
async function modelPick(skill: string, candidates: Candidate[]): Promise<{ personId: string; reason: string } | null> {
  try {
    const out = await complete(
      `Pick who should do this work from the candidates below, and say why in one short sentence for their team lead. Return ONLY JSON: {"personId":"...","reason":"..."}. You may only pick a personId from this exact list.`,
      JSON.stringify(candidates.map((c) => ({ personId: c.personId, name: c.name, skill, score: c.score, notes: c.reasons }))),
      800,
      "fast",
    );
    const r = PickSchema.safeParse(parseJson<unknown>(out.text));
    if (!r.success) return null;
    // The Critic step: a choice that isn't one of the vetted candidates is never trusted.
    if (!candidates.some((c) => c.personId === r.data.personId)) return null;
    return r.data;
  } catch {
    return null;
  }
}

/** People allocated to the project (engineers and QA, the same roles ranking considers), as manual-pick options. */
export function teamFallback(projectId: string, skill: string): NonNullable<SubTaskDraft["candidates"]> {
  const ids = new Set(company.allocations.filter((a) => a.projectId === projectId).map((a) => a.personId));
  return company.people
    .filter((p) => ids.has(p.id) && !["PD", "PM", "Account Manager", "Designer"].includes(p.role))
    .map((p) => ({ personId: p.id, name: p.name, score: 0, blocked: `no ${skill} on record` }));
}

export async function assignSubtask(sub: SubTaskDraft, projectId: string): Promise<SubTaskDraft & { source: "model" | "rules" }> {
  const ranked = rankCandidates({ projectId, skill: sub.skill, hours: { p50: sub.hoursP50, p85: sub.hoursP85 }, limit: 5 });
  const candidateList: NonNullable<SubTaskDraft["candidates"]> = ranked.map((c) => ({ personId: c.personId, name: c.name, score: c.score, blocked: c.blocked }));
  // Nobody on record has the skill at all: still give the lead the project's own team to pick from,
  // so a card can never get stuck with an empty picker.
  if (!candidateList.length) candidateList.push(...teamFallback(projectId, sub.skill));
  const candidates = ranked.filter((c) => !c.blocked);
  if (!candidates.length) {
    // Nobody fully meets the bar right now (everyone capable is overloaded, on leave, or under-skilled).
    // Never auto-assign a blocked person; tell the lead who came closest, so they can decide by hand.
    const closest = ranked[0];
    return {
      ...sub,
      candidates: candidateList,
      reason: closest ? `No one is fully free and qualified right now. Closest: ${closest.name} (${closest.blocked}).` : "No one on record has this skill.",
      source: "rules",
    };
  }
  let chosen = candidates[0];
  let reason = chosen.reasons.join("; ");
  let source: "model" | "rules" = "rules";
  if (isLive()) {
    const picked = await modelPick(sub.skill, candidates);
    if (picked) {
      chosen = candidates.find((c) => c.personId === picked.personId)!;
      reason = picked.reason;
      source = "model";
    }
  }
  // Per-person adjustment: re-estimate the same base hours for the actual person chosen (their
  // skill level and how split they are), so the number the lead sees is theirs, not a generic average.
  const personal = estimateTask({ mostLikely: sub.mostLikelyHours, complexity: sub.complexity, projectId, personId: chosen.personId, skill: sub.skill });
  return {
    ...sub,
    personId: chosen.personId,
    reason,
    start: chosen.start,
    finishP50: chosen.finishP50,
    finishP85: chosen.finishP85,
    phases: personal.phases,
    hoursP50: personal.p50,
    hoursP85: personal.p85,
    candidates: candidateList,
    source,
  };
}

/** Re-point a sub-task at a different person (the lead overriding the suggestion). Hard limits are
 * shown, not enforced here: a human who knowingly picks someone over 100% is allowed to; the ticket
 * created afterwards says so, so it is never a silent override. */
export function reassignSubtask(sub: SubTaskDraft, projectId: string, personId: string): SubTaskDraft {
  const person = company.people.find((p) => p.id === personId);
  if (!person) return sub;
  const candidate = sub.candidates?.find((c) => c.personId === personId);
  const personal = estimateTask({ mostLikely: sub.mostLikelyHours, complexity: sub.complexity, projectId, personId, skill: sub.skill });
  const dailyHours = 6; // a simple, visible rule for a manual pick: about 6 focused hours a day
  const start = company.today;
  const finishP50 = addDaysIso(start, Math.ceil(personal.p50 / dailyHours));
  const finishP85 = addDaysIso(start, Math.ceil(personal.p85 / dailyHours));
  return {
    ...sub,
    personId,
    start,
    finishP50,
    finishP85,
    phases: personal.phases,
    hoursP50: personal.p50,
    hoursP85: personal.p85,
    reason: candidate?.blocked ? `Assigned by the lead, despite: ${candidate.blocked}.` : "Assigned by the lead.",
  };
}

function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
