// Unit tests for the planning math.  Run: npm run test:math
import assert from "node:assert/strict";
import { test } from "node:test";
import { company } from "../data/seed";
import { daysBetween } from "../dates";
import { activeMilestone, projectHealth } from "../metrics";
import { focus, personCapacity, rampUp, skillWeight } from "./capacity";
import { driftSeries, monteCarlo, percentile, rng, scopeSeries, weeklyThroughput } from "./forecast";
import { calibration, estimateTask, optimizeStaffing, pert, rankCandidates } from "./plan";

test("seeded random numbers repeat", () => {
  const a = rng("x");
  const b = rng("x");
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});

test("percentile picks the right element", () => {
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.5), 5);
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.85), 9);
});

test("throughput has 8 weekly samples that add up to the points resolved", () => {
  const t = weeklyThroughput("atlas");
  assert.equal(t.length, 8);
  const resolved = company.issues
    .filter((i) => i.projectId === "atlas" && i.resolvedAt && daysBetween(i.resolvedAt, company.today) < 56 && i.resolvedAt <= company.today)
    .reduce((s, i) => s + i.points, 0);
  assert.equal(t.reduce((a, b) => a + b, 0), resolved);
});

test("Monte Carlo: P85 is never earlier than P50, and stable across calls", () => {
  for (const p of company.projects) {
    const a = monteCarlo(p.id);
    const b = monteCarlo(p.id);
    assert.ok(a.p85Days >= a.p50Days, p.id);
    assert.equal(a.p50Date, b.p50Date);
    assert.ok(Math.abs(a.histogram.reduce((s, h) => s + h.share, 0) - 1) < 1e-9);
  }
});

test("Monte Carlo agrees with the planted stories: Atlas late, Kite and Orion not", () => {
  const late = (id: string) => daysBetween(activeMilestone(id).dueDate, monteCarlo(id).p50Date);
  assert.ok(late("atlas") > 0, `atlas ${late("atlas")}`);
  assert.ok(late("kite") <= 0, `kite ${late("kite")}`);
  assert.ok(late("orion") <= 0, `orion ${late("orion")}`);
});

test("more capacity never makes a forecast later", () => {
  const base = monteCarlo("atlas");
  const more = monteCarlo("atlas", { capacityFactor: 1.5 });
  assert.ok(more.p50Days <= base.p50Days);
});

test("drift series has points and a finite rate", () => {
  const d = driftSeries("atlas");
  assert.ok(d.points.length >= 5);
  assert.ok(Number.isFinite(d.ratePerDay));
});

test("scope series: added work appears after the baseline", () => {
  const s = scopeSeries("atlas");
  assert.ok(s[s.length - 1].added + s[s.length - 1].rework > s[0].added + s[0].rework);
});

test("focus factor and capacity", () => {
  assert.equal(focus(1), 1);
  assert.equal(focus(3), 0.6);
  assert.equal(focus(9), 0.45);
  const u = personCapacity("eng-usman");
  assert.equal(u.allocatedPct, 140);
  assert.equal(u.projects, 3);
  assert.equal(u.overload, 40);
});

test("skill weight decays with time since last used", () => {
  const fresh = skillWeight({ skill: "x", rating: 10, years: 4, lastUsed: company.today, updatedOn: company.today });
  const stale = skillWeight({ skill: "x", rating: 10, years: 4, lastUsed: "2024-11-23", updatedOn: company.today });
  assert.equal(fresh, 1);
  assert.ok(stale < 0.2);
});

test("ramp-up: newcomers start slow, domain experts do not", () => {
  assert.equal(rampUp(1, 0.2), 0.25);
  assert.equal(rampUp(4, 0.2), 1);
  assert.equal(rampUp(1, 0.9), 1);
});

test("PERT and estimates", () => {
  assert.equal(pert(2, 4, 12), 5);
  const e = estimateTask({ mostLikely: 20, complexity: 3, projectId: "kite" });
  assert.ok(e.p85 >= e.p50 && e.p50 > 0);
  assert.equal(e.phases.length, 6);
  assert.ok(calibration("lyra") > 1.3, "Lyra history overruns");
});

test("assignment never proposes an overloaded person first", () => {
  const ranked = rankCandidates({ projectId: "phoenix", skill: "sso", hours: { p50: 16, p85: 24 } });
  assert.ok(ranked.length > 0);
  const firstOk = ranked.find((c) => !c.blocked);
  if (firstOk) assert.notEqual(firstOk.personId, "eng-usman");
  assert.ok(ranked.filter((c) => c.personId === "eng-usman").every((c) => !!c.blocked));
});

test("optimizer improves a late project and only uses free time", () => {
  assert.ok(projectHealth("atlas").active.slipDays > 0);
  const plans = optimizeStaffing("atlas", { skill: "qa-automation" });
  assert.ok(plans.length > 0);
  assert.ok(plans[0].after < plans[0].before);
  for (const h of plans[0].homeImpact) assert.equal(h.after, h.before);
});

test("adding scope never lands earlier, and moves the worst case on some project", () => {
  let moved = false;
  for (const p of company.projects) {
    const before = monteCarlo(p.id);
    for (const extra of [1, 3, 8]) {
      const after = monteCarlo(p.id, { extraPoints: extra });
      assert.ok(after.p50Days >= before.p50Days, `${p.id} +${extra}: P50 ${after.p50Days} < ${before.p50Days}`);
      assert.ok(after.p85Days >= before.p85Days, `${p.id} +${extra}: P85 ${after.p85Days} < ${before.p85Days}`);
      if (extra === 1 && after.p85Days > before.p85Days) moved = true;
    }
  }
  assert.ok(moved, "one more point moved no project's P85 date");
});

test("landing dates are real days, not snapped to week boundaries", () => {
  const p85 = company.projects.map((p) => monteCarlo(p.id).p85Days);
  assert.ok(p85.some((d) => d % 7 !== 0), `every P85 is a whole number of weeks: ${p85.join(", ")}`);
});
