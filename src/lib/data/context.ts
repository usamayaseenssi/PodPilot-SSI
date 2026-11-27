// Per-run company data. Everything in the app reads `company` (seed.ts); that object resolves to
// the copy bound to the current async context when there is one, else to the shared base.
// Agent runs, curveballs, what-ifs and accuracy tests each work on their own copy, so they never
// change what other viewers see.
import { AsyncLocalStorage } from "node:async_hooks";
import { cache } from "react";
import type { Company } from "../types";

const als = new AsyncLocalStorage<Company>();

// One slot per server request (React cache is request-scoped in server components), so a page can
// bind this viewer's session data and every child component in the same request sees it.
const requestSlot = cache((): { company?: Company } => ({}));
function slot(): { company?: Company } | undefined {
  try {
    return requestSlot();
  } catch {
    return undefined; // outside a React server render (scripts, some route handlers)
  }
}

/** The company bound to the current run or request, if any. Runs take precedence. */
export const boundCompany = (): Company | undefined => als.getStore() ?? slot()?.company;

/** Run `fn` with `c` as the company for everything it calls (including awaited work). */
export function withCompany<T>(c: Company, fn: () => T): T {
  return als.run(c, fn);
}

/**
 * A cheap working copy: top-level lists are new arrays (so pushes and removals stay local) and
 * records are shallow-copied (so field edits stay local). Nested objects inside records are shared,
 * so callers must replace, not mutate, nested values.
 */
export function workingCopy(c: Company): Company {
  const out = { ...c } as Company;
  for (const [k, v] of Object.entries(c)) if (Array.isArray(v)) (out as unknown as Record<string, unknown>)[k] = v.map((r) => (r && typeof r === "object" ? { ...r } : r));
  out.conversations = [...(c.conversations ?? [])];
  return out;
}

/** Bind `c` for the rest of the current server request (used at the top of a page render). */
export function bindCompany(c: Company) {
  const s = slot();
  if (s) s.company = c;
}
