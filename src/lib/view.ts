// What this viewer sees: the shared data plus their own session's approved changes (Omar approving
// Daniel's request to lend Sana to Atlas updates allocations and Atlas's forecast for this session only).
import { cache } from "react";
import { bindCompany, workingCopy } from "./data/context";
import { baseCompany } from "./data/seed";
import { ensureCompany, type DataSource } from "./data/store";
import { sessionId } from "./session";
import type { Company } from "./types";
import { listDecisions, listLendRequests, type Decision, type StoredLendRequest } from "./workflow";

export interface SessionState {
  sessionId: string;
  escalations: StoredLendRequest[];
  decisions: Decision[];
  /** Approved staffing changes applied to this session's data. */
  lends: NonNullable<NonNullable<StoredLendRequest["outcome"]>["lend"]>[];
}

export async function loadSessionState(sid: string): Promise<SessionState> {
  const [escalations, decisions] = await Promise.all([listLendRequests(sid).catch(() => []), listDecisions(sid).catch(() => [])]);
  // Requests saved before lending moved to PD-to-PD (no toPdId) are ignored.
  const current = escalations.filter((e) => e.toPdId);
  const lends = current.filter((e) => e.status === "approved" && e.outcome?.lend).map((e) => e.outcome!.lend!);
  return { sessionId: sid, escalations: current, decisions, lends };
}

/** A copy of `base` with the session's approved changes applied (null when there are none). */
export function overlayFor(base: Company, s: SessionState): Company | null {
  if (!s.lends.length) return null;
  const c = workingCopy(base);
  for (const l of s.lends) {
    c.allocations = [...c.allocations.filter((a) => !(a.personId === l.personId && a.projectId === l.projectId)), { personId: l.personId, projectId: l.projectId, pct: l.pct }];
    c.projects = c.projects.map((p) => (p.id === l.projectId ? { ...p, velocityBoost: (p.velocityBoost ?? 0) + l.velocityBoost } : p));
  }
  return c;
}

/** For pages and layouts: load data, then bind this session's view for the whole request. */
export const ensureView = cache(async (): Promise<{ data: DataSource; session: SessionState }> => {
  const data = await ensureCompany();
  const session = await loadSessionState(await sessionId());
  const overlay = overlayFor(baseCompany, session);
  if (overlay) bindCompany(overlay);
  return { data, session };
});

export interface Approval {
  ticketKey?: string;
  ticketUrl?: string;
  personName?: string;
  /** The PD who approved the loan. */
  approverName?: string;
}

/** Approved lending requests by project, for "✓ Approved by Omar" labels. */
export function approvalsOf(s: SessionState, personName: (id: string) => string | undefined): Record<string, Approval> {
  return Object.fromEntries(
    s.escalations
      .filter((e) => e.status === "approved" && e.outcome)
      .map((e) => [e.projectId, { ticketKey: e.outcome!.ticketKey, ticketUrl: e.outcome!.ticketUrl, personName: personName(e.personId), approverName: personName(e.toPdId)?.split(" ")[0] }]),
  );
}
