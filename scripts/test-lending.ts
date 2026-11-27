// Lending flow between PDs: request, who may answer, approve applies the move to that session only,
// decline keeps the reason. Jira is switched off so no real tickets are created:
//   npx tsx --env-file=.env -e "delete process.env.JIRA_API_TOKEN; import(\"./scripts/test-lending.ts\")"
import { GET, POST, DELETE } from "../src/app/api/escalations/route";
import { POST as ANSWER } from "../src/app/api/escalations/approve/route";
import { baseCompany } from "../src/lib/data/seed";
import { closeDb, ensureCompany } from "../src/lib/data/store";
import { withCompany } from "../src/lib/data/context";
import { projectHealth } from "../src/lib/metrics";
import { loadSessionState, overlayFor } from "../src/lib/view";

const sid = "abcdef00-" + Math.random().toString(16).slice(2, 14);
const req = (url: string, method = "GET", body?: unknown) =>
  new Request(`http://x${url}`, { method, headers: { cookie: `pp_sid=${sid}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const ok = (label: string, cond: boolean, extra = "") => console.log(`${cond ? "PASS" : "FAIL"}  ${label} ${extra}`);

(async () => {
  await ensureCompany();
  const list0 = await (await GET(req("/api/escalations"))).json();
  ok("demo request Daniel → Omar for Sana", list0[0]?.fromPdId === "pd-daniel" && list0[0]?.toPdId === "pd-omar" && list0[0]?.personId === "qa-sana", list0[0]?.id);
  const wrong = await POST(req("/api/escalations", "POST", { projectId: "atlas", pdId: "pd-omar" }));
  ok("only the project's PD can ask", wrong.status === 403);
  const sent = await POST(req("/api/escalations", "POST", { projectId: "atlas", pdId: "pd-daniel" }));
  const r = await sent.json();
  ok("Daniel sends request", sent.status === 200 && r.status === "open", r.request);
  const byDaniel = await ANSWER(req("/x", "POST", { requestId: r.id, pdId: "pd-daniel", decision: "approve" }));
  ok("requester cannot approve own request", byDaniel.status === 403);
  const byAyesha = await ANSWER(req("/x", "POST", { requestId: r.id, pdId: "pd-ayesha", decision: "approve" }));
  ok("a third PD cannot approve", byAyesha.status === 403);
  const before = projectHealth("atlas").active.slipDays;
  const ans = await ANSWER(req("/x", "POST", { requestId: r.id, pdId: "pd-omar", decision: "approve" }));
  const out = await ans.json();
  ok("Omar approves", ans.status === 200 && out.status === "approved", `${out.ticketKey} real=${out.real}`);
  const again = await ANSWER(req("/x", "POST", { requestId: r.id, pdId: "pd-omar", decision: "approve" }));
  ok("cannot approve twice", again.status === 409);
  const state = await loadSessionState(sid);
  const view = overlayFor(baseCompany, state);
  const after = view ? withCompany(view, () => projectHealth("atlas").active.slipDays) : before;
  const sanaPct = view?.allocations.filter((a) => a.personId === "qa-sana").reduce((s, a) => s + a.pct, 0);
  ok("Atlas forecast improves in this session", after < before, `${before} → ${after} days late`);
  ok("Sana now fully booked in this session", sanaPct === 100, `${sanaPct}%`);
  const base = projectHealth("atlas").active.slipDays;
  ok("other sessions unchanged", base === before);
  await DELETE(req("/api/escalations", "DELETE"));
  // Decline path on a fresh session.
  const sent2 = await (await POST(req("/api/escalations", "POST", { projectId: "atlas", pdId: "pd-daniel" }))).json();
  const dec = await (await ANSWER(req("/x", "POST", { requestId: sent2.id, pdId: "pd-omar", decision: "decline", reason: "Orion release next week" }))).json();
  const l2 = await (await GET(req("/api/escalations"))).json();
  ok("Omar declines with a reason", dec.status === "declined" && l2.find((x: { id: string }) => x.id === sent2.id)?.outcome?.reason === "Orion release next week");
  await DELETE(req("/api/escalations", "DELETE"));
  // Evaluator path: Omar opens his page first and approves the (unsaved) demo request directly.
  const demo = (await (await GET(req("/api/escalations"))).json())[0];
  const direct = await ANSWER(req("/x", "POST", { requestId: demo.id, pdId: "pd-omar", decision: "approve" }));
  const dj = await direct.json();
  const st = await loadSessionState(sid);
  const v2 = overlayFor(baseCompany, st);
  const after2 = v2 ? withCompany(v2, () => projectHealth("atlas").active.slipDays) : before;
  const rows = await (await GET(req("/api/escalations"))).json();
  ok("Omar approves the demo request directly", direct.status === 200 && dj.status === "approved", `${before} → ${after2} days late`);
  ok("demo row replaced by the approved request", rows.length === 1 && !rows[0].demo && rows[0].status === "approved");
  await DELETE(req("/api/escalations", "DELETE"));
  await closeDb();
})();
