// Forecasting from the records: Monte Carlo landing dates, drift against the baseline, scope change.
// Every number here is computed from work items and their dates; nothing comes from a model.
import { company } from "../data/seed";
import { addDays, daysBetween } from "../dates";
import { activeMilestone } from "./milestone";
import type { Issue, Milestone } from "../types";

/** Small seeded PRNG (mulberry32), so a page shows the same forecast on every load. */
/** An independent stream for simulated path `s` (mulberry32 on a mixed seed): cheap, deterministic. */
function pathRng(base: number, s: number) {
  let a = (base ^ Math.imul(s + 1, 0x9e3779b1)) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
  let a = (h << 13) | (h >>> 19);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Weeks of throughput history the forecast samples from. */
export const FORECAST_WEEKS = 4;

export const percentile = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))];

/** Points completed per week for the last `weeks` weeks before `asOf` (oldest first). */
export function weeklyThroughput(projectId: string, asOf = company.today, weeks = 8): number[] {
  const done = company.issues.filter((i) => i.projectId === projectId && i.resolvedAt && i.resolvedAt <= asOf);
  return Array.from({ length: weeks }, (_, k) => {
    const from = addDays(asOf, -7 * (weeks - k));
    const to = addDays(asOf, -7 * (weeks - k - 1));
    return done.filter((i) => i.resolvedAt! > from && i.resolvedAt! <= to).reduce((s, i) => s + i.points, 0);
  });
}

/** Work items of a milestone as they stood on `asOf` (created by then; done only if resolved by then). */
function scopeAsOf(m: Milestone, asOf: string) {
  const items = company.issues.filter((i) => i.milestoneId === m.id && (!i.createdAt || i.createdAt <= asOf));
  const isDone = (i: Issue) => !!i.resolvedAt && i.resolvedAt <= asOf;
  const total = items.reduce((s, i) => s + i.points, 0);
  const done = items.filter(isDone).reduce((s, i) => s + i.points, 0);
  return { items, total, done, remaining: total - done };
}

export interface Landing {
  milestoneId: string;
  remaining: number;
  /** Days from `asOf` until done, at 50% and 85% confidence. */
  p50Days: number;
  p85Days: number;
  p50Date: string;
  p85Date: string;
  /** Distribution of simulated landing weeks: [weeksFromNow, share of simulations]. */
  histogram: { weeks: number; share: number }[];
  /** Weekly throughput samples used (points per week). */
  samples: number[];
  /** Confidence in the forecast and why (data quality). */
  confidence: { level: "high" | "medium" | "low"; reasons: string[] };
}

/**
 * Monte Carlo: resample the last 4 weeks of throughput 10,000 times until the remaining work is done.
 * `capacityFactor` scales throughput (e.g. 1.2 when a person is added) for what-if planning.
 */
// Cached per data version (arrays are replaced, never mutated, when data or a session overlay changes).
const cache = new WeakMap<object, Map<string, Landing>>();

export function monteCarlo(projectId: string, opts: { asOf?: string; sims?: number; capacityFactor?: number; milestone?: Milestone; extraPoints?: number } = {}): Landing {
  const asOf = opts.asOf ?? company.today;
  const m = opts.milestone ?? activeMilestone(projectId);
  const sims = opts.sims ?? 10_000;
  const extra = opts.extraPoints ?? 0;
  const boost = company.projects.find((p) => p.id === projectId)?.velocityBoost ?? 0;
  const key = `${m.id}|${m.dueDate}|${asOf}|${sims}|${opts.capacityFactor ?? 1}|${boost}|${extra}|${company.allocations.length}`;
  let byData = cache.get(company.issues);
  if (!byData) cache.set(company.issues, (byData = new Map()));
  const hit = byData.get(key);
  if (hit) return hit;
  const result = simulate(projectId, m, asOf, sims, opts.capacityFactor ?? 1, boost, extra);
  byData.set(key, result);
  return result;
}

function simulate(projectId: string, m: Milestone, asOf: string, sims: number, capacityFactor: number, boost: number, extraPoints = 0): Landing {
  const { remaining: baseRemaining, items } = scopeAsOf(m, asOf);
  // `extraPoints` models scope not yet in Jira (a what-if for a client request before it is created).
  const remaining = baseRemaining + extraPoints;
  // Recent pace: the last 4 weeks (teams change speed between milestones; older weeks mislead).
  const raw = weeklyThroughput(projectId, asOf, FORECAST_WEEKS);
  // Approved staffing changes (session overlay) add points per week on top of measured pace.
  const meanRaw = raw.reduce((a, b) => a + b, 0) / raw.length || 1;
  const boostFactor = boost ? 1 + boost / meanRaw : 1;
  let samples = raw.map((x) => x * capacityFactor * boostFactor);
  const reasons: string[] = [];
  const zeroWeeks = samples.filter((x) => x === 0).length;
  if (zeroWeeks >= 2) reasons.push(`${zeroWeeks} of the last ${FORECAST_WEEKS} weeks had no completed work`);
  const unestimated = items.filter((i) => !i.points).length;
  if (unestimated) reasons.push(`${unestimated} items have no estimate`);
  const late = items.filter((i) => i.addedAfterBaseline && !i.resolvedAt).length;
  if (late > items.length * 0.25) reasons.push(`${late} open items were added after the baseline`);
  if (samples.every((x) => x === 0)) samples = [1];

  // Each simulated path has its own seeded stream of weekly draws, so a what-if with more scope
  // replays exactly the same weeks on every path; it can only finish the same day or later.
  const base = Math.floor(rng(`${projectId}|${m.id}|${asOf}|${capacityFactor}`)() * 4294967296) | 0;
  const weeks: number[] = [];
  const days: number[] = [];
  const counts = new Map<number, number>();
  for (let s = 0; s < sims; s++) {
    const r = pathRng(base, s);
    let left = remaining;
    let w = 0;
    let day = 0;
    while (left > 0 && w < 104) {
      const x = samples[Math.floor(r() * samples.length)];
      // The finishing week: the day within it is the share of that week's pace still needed.
      if (x > 0 && left - x <= 0) day = w * 7 + Math.max(1, Math.round((7 * left) / x));
      left -= x;
      w++;
    }
    if (left > 0) day = w * 7; // capped at two years
    weeks.push(w);
    days.push(day);
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  days.sort((a, b) => a - b);
  const p50Days = percentile(days, 0.5);
  const p85Days = Math.max(p50Days, percentile(days, 0.85));
  const level = reasons.length === 0 ? "high" : reasons.length === 1 ? "medium" : "low";
  return {
    milestoneId: m.id,
    remaining,
    p50Days,
    p85Days,
    p50Date: addDays(asOf, p50Days),
    p85Date: addDays(asOf, p85Days),
    histogram: [...counts.entries()].sort((a, b) => a[0] - b[0]).map(([w, c]) => ({ weeks: w, share: c / sims })),
    samples,
    confidence: { level, reasons },
  };
}

export interface DriftPoint {
  date: string;
  /** Days late (positive) or early (negative) against the baseline, at 50% and 85% confidence. */
  p50: number;
  p85: number;
}

/** The forecast re-computed for each of the last `days` days, using only what was known that day. */
export function driftSeries(projectId: string, days = 30): { points: DriftPoint[]; ratePerDay: number; baselineDue: string; milestone: string } {
  const m = activeMilestone(projectId);
  const baseline = m.baselineDue ?? m.dueDate;
  const raw: DriftPoint[] = [];
  // Start a week into the milestone: before that the forecast rests on almost no data.
  const from = addDays(m.startDate, 7);
  for (let d = days; d >= 0; d -= 2) {
    const asOf = addDays(company.today, -d);
    if (asOf < from) continue;
    // Today uses the full forecast, so the chart ends exactly where the headline numbers are.
    const l = monteCarlo(projectId, { asOf, sims: d === 0 ? undefined : 1500, milestone: m });
    raw.push({ date: asOf, p50: daysBetween(baseline, l.p50Date), p85: daysBetween(baseline, l.p85Date) });
  }
  // 3-point rolling mean so one unusual week does not swing the line.
  const points = raw.map((p, i) => {
    if (i === raw.length - 1) return p;
    const win = raw.slice(Math.max(0, i - 1), i + 2);
    const avg = (k: "p50" | "p85") => Math.round(win.reduce((s, x) => s + x[k], 0) / win.length);
    return { date: p.date, p50: avg("p50"), p85: Math.max(avg("p50"), avg("p85")) };
  });
  // Least-squares slope of the P50 drift over the last 7 days.
  const recent = points.filter((p) => daysBetween(p.date, company.today) <= 7);
  let ratePerDay = 0;
  if (recent.length >= 2) {
    const xs = recent.map((p) => -daysBetween(p.date, company.today));
    const ys = recent.map((p) => p.p50);
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    const den = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
    ratePerDay = den ? Math.round((xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / den) * 100) / 100 : 0;
  }
  return { points, ratePerDay, baselineDue: baseline, milestone: m.name };
}

/** Weekly scope of the active milestone: baseline work, added after baseline, rework, and done. */
export function scopeSeries(projectId: string, maxWeeks = 8) {
  const m = activeMilestone(projectId);
  const items = company.issues.filter((i) => i.milestoneId === m.id);
  // From the week the milestone started (scope before that is meaningless).
  const weeks = Math.min(maxWeeks, Math.max(1, Math.ceil(daysBetween(m.startDate, company.today) / 7)));
  return Array.from({ length: weeks + 1 }, (_, k) => {
    const asOf = addDays(company.today, -7 * (weeks - k));
    const present = items.filter((i) => !i.createdAt || i.createdAt <= asOf);
    const pts = (f: (i: Issue) => boolean) => present.filter(f).reduce((s, i) => s + i.points, 0);
    return {
      week: asOf,
      baseline: pts((i) => !i.addedAfterBaseline),
      added: pts((i) => !!i.addedAfterBaseline && !i.rework),
      rework: pts((i) => !!i.rework),
      done: pts((i) => !!i.resolvedAt && i.resolvedAt <= asOf),
    };
  });
}
