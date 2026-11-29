// Planner: breaks a change item into sub-tasks when it is big enough or spans more than one skill,
// then estimates human hours per phase for each (PERT range). Breakdown + Estimator merged into one
// agent (see PODPILOT_V2_PLAN.html §0b): the hard part (the math) is the same either way.
import { z } from "zod";
import { company } from "../data/seed";
import { complete, isLive, parseJson } from "../llm";
import { estimateTask } from "../math/plan";
import type { ExtractedItem } from "./decisionExtractor";
import type { SubTaskDraft } from "../types";

/** Above this, one person working alone would take more than about 3 days: worth splitting. */
const SPLIT_ABOVE_HOURS = 20;
const MAX_SUBTASKS = 8;

let seq = 0;
const nextId = () => `st${Date.now().toString(36)}${++seq}`;

/** Deterministic split: a second skill (testing, or the backend counterpart of a UI skill) picks up
 * the smaller share. Always available; this is what simulated mode and the fallback use. */
function ruleBasedBreakdown(item: ExtractedItem): { title: string; skill: string; share: number }[] {
  if (item.mostLikelyHours <= SPLIT_ABOVE_HOURS) return [{ title: item.summary, skill: item.skill, share: 1 }];
  const second = item.skill === "react" ? { title: `${item.summary} — API and data`, skill: "node", share: 0.4 } : { title: `${item.summary} — testing`, skill: "qa-automation", share: 0.35 };
  return [{ title: `${item.summary} — ${item.skill === "react" ? "UI" : "implementation"}`, skill: item.skill, share: 1 - second.share }, second];
}

const BreakdownSchema = z.object({
  subtasks: z
    .array(z.object({ title: z.string().min(3).max(140), skill: z.string().min(1).max(40), share: z.coerce.number().min(0.05).max(1) }))
    .min(1)
    .max(MAX_SUBTASKS),
});

/** Live mode: ask the model for a breakdown it can justify; falls back to the rule above on any
 * problem (bad JSON, shares that don't add up, more than 8 parts). */
async function modelBreakdown(item: ExtractedItem, projectId: string): Promise<{ title: string; skill: string; share: number }[] | null> {
  const project = company.projects.find((p) => p.id === projectId)!;
  try {
    const out = await complete(
      `Break this client request into 1-3 sub-tasks for a software team, only splitting if it genuinely spans more than one skill or is more than about 3 days of work (${SPLIT_ABOVE_HOURS}+ hours). Return ONLY JSON: {"subtasks":[{"title":"...", "skill":"one skill word", "share":0-1}]}. Shares must add up to 1. The project's required skills: ${(project.requiredSkills ?? []).map((s) => s.skill).join(", ")}.`,
      `Request: ${item.summary} (about ${item.mostLikelyHours} hours of work for an expert, complexity ${item.complexity}/5)`,
      1500,
      "smart",
    );
    const parsed = parseJson<unknown>(out.text);
    const r = BreakdownSchema.safeParse(parsed);
    if (!r.success) return null;
    const total = r.data.subtasks.reduce((s, x) => s + x.share, 0);
    if (total <= 0) return null;
    return r.data.subtasks.map((s) => ({ ...s, share: s.share / total }));
  } catch {
    return null;
  }
}

export async function planSubtasks(item: ExtractedItem, projectId: string): Promise<{ subtasks: SubTaskDraft[]; source: "model" | "rules" }> {
  let parts = ruleBasedBreakdown(item);
  let source: "model" | "rules" = "rules";
  if (isLive() && item.mostLikelyHours > 0) {
    const fromModel = await modelBreakdown(item, projectId);
    if (fromModel) {
      parts = fromModel;
      source = "model";
    }
  }
  const subtasks: SubTaskDraft[] = parts.map((p) => {
    const mostLikelyHours = Math.round(item.mostLikelyHours * p.share * 10) / 10;
    const est = estimateTask({ mostLikely: mostLikelyHours, complexity: item.complexity, projectId, skill: p.skill });
    return { id: nextId(), title: p.title, skill: p.skill, complexity: item.complexity, mostLikelyHours, phases: est.phases, hoursP50: est.p50, hoursP85: est.p85 };
  });
  return { subtasks, source };
}
