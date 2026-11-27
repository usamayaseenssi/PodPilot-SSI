// Runs the agent team for one scope and saves the result, for both triggers:
//  - "scheduled": the daily 08:00 PKT cron (/api/cron/daily) runs every PD
//  - "on-demand": a PD presses "Run agent team"
import { company } from "../data/seed";
import { saveRun, type RunTrigger } from "../data/store";
import type { AgentEvent, Scope } from "../types";
import { runBrief, type RunOptions, type RunResult } from "./orchestrator";

export const scopeKey = (s: Scope) => `${s.role}:${s.id}`;

export async function runAndSave(scope: Scope, trigger: RunTrigger, onEvent?: (e: AgentEvent) => void, opts: RunOptions & { sessionId?: string } = {}): Promise<{ result: RunResult; saved: boolean }> {
  const events: AgentEvent[] = [];
  const result = await runBrief(
    scope,
    (e) => {
      events.push(e);
      onEvent?.(e);
    },
    opts,
  );
  const saved = await saveRun({
    scopeKey: scopeKey(scope),
    ...(opts.sessionId ? { sessionId: opts.sessionId } : {}),
    trigger,
    at: new Date().toISOString(),
    mode: result.mode,
    brief: result.brief,
    stats: result.stats,
    findings: result.findings.length,
    rejected: result.rejected.length,
    risks: result.risks.length,
    actions: result.actions.length,
    result,
    events,
  });
  return { result, saved };
}

/** Every scope the daily schedule covers: one run per PD. */
export function scheduledScopes(): Scope[] {
  return company.people.filter((p) => p.role === "PD").map((p) => ({ role: "PD" as const, id: p.id }));
}
