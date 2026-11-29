// Live-run queue: at most 2 runs at once, first come first served, places freed when a run ends.
// In memory:   npx tsx scripts/test-queue.ts
// On MongoDB:  npx tsx --env-file=.env scripts/test-queue.ts   (as on Vercel, across instances)
import { closeDb } from "../src/lib/data/store";
import { joinQueue, leaveQueue, MAX_LIVE_RUNS, tryStart } from "../src/lib/liveQueue";

const ok = (label: string, cond: boolean, extra = "") => console.log(`${cond ? "PASS" : "FAIL"}  ${label} ${extra}`);

(async () => {
  ok("two slots by default", MAX_LIVE_RUNS === 2);
  const a = await joinQueue("s-a");
  const b = await joinQueue("s-b");
  const c = await joinQueue("s-c");
  const d = await joinQueue("s-d");
  const ra = await tryStart(a);
  const rb = await tryStart(b);
  ok("first two visitors start at once", ra.started && rb.started);
  const rc = await tryStart(c);
  const rd = await tryStart(d);
  ok("third waits, first in line", !rc.started && rc.position === 1, JSON.stringify(rc));
  ok("fourth waits, second in line", !rd.started && rd.position === 2, JSON.stringify(rd));
  ok("fourth cannot jump the line", !(await tryStart(d)).started);
  await leaveQueue(a);
  ok("a finished run frees a slot for the next in line", (await tryStart(c)).started);
  const rd2 = await tryStart(d);
  ok("the rest move up", !rd2.started && rd2.position === 1, JSON.stringify(rd2));
  await leaveQueue(b);
  ok("and start when the next slot frees", (await tryStart(d)).started);
  await leaveQueue(c);
  await leaveQueue(d);
  const e = await joinQueue("s-e");
  ok("an empty line starts immediately", (await tryStart(e)).started);
  await leaveQueue(e);
  await closeDb();
})();
