// GET /api/run?role=PD&id=pd-daniel[&curveball=<preset id>|&event=<free text>]
// Runs the agent team on demand on this viewer's data (shared data + their session's approvals,
// plus an optional curveball), streams every step (Server-Sent Events) and saves the result as
// this session's latest brief. Live (model-backed) runs wait in a shared queue first, so several
// visitors at once never exceed the model gateway's rate limit; the stream reports their place.
import { runAndSave } from "@/lib/agents/schedule";
import { withCompany } from "@/lib/data/context";
import { baseCompany } from "@/lib/data/seed";
import { ensureCompany } from "@/lib/data/store";
import { badRequest, clientIp, parseScope, rateLimited } from "@/lib/guard";
import { isLive } from "@/lib/llm";
import { heartbeat, joinQueue, leaveQueue, MAX_LIVE_RUNS, tryStart } from "@/lib/liveQueue";
import { sessionIdFrom } from "@/lib/session";
import { loadSessionState, overlayFor } from "@/lib/view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Longest a visitor waits in line before we stop and point them to the replay (300 s in all). */
const MAX_WAIT_MS = 120_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function GET(req: Request) {
  await ensureCompany();
  const url = new URL(req.url);
  const scope = parseScope(url.searchParams.get("role"), url.searchParams.get("id"));
  if (!scope) return badRequest("role must be PD, and id must be a PD");
  if (await rateLimited(`run:${clientIp(req)}`)) return badRequest("Too many runs; try again in a minute.", 429);
  const sid = sessionIdFrom(req);
  const session = await loadSessionState(sid);
  const view = overlayFor(baseCompany, session) ?? baseCompany;
  const presetId = url.searchParams.get("curveball") ?? undefined;
  const text = url.searchParams.get("event")?.slice(0, 300) ?? undefined;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      // If the visitor closes the page mid-run, the run still finishes and is saved as their last run;
      // writing to the closed stream must not throw into the agents.
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          /* stream already closed */
        }
      };
      let ticket: string | null = null;
      let beat: ReturnType<typeof setInterval> | null = null;
      try {
        if (isLive()) {
          ticket = await joinQueue(sid);
          const deadline = Date.now() + MAX_WAIT_MS;
          for (;;) {
            if (req.signal.aborted) return; // the visitor left; finally{} frees the place
            const s = await tryStart(ticket);
            if (s.started) break;
            if (Date.now() > deadline) {
              send("failure", { message: "Every live run slot is still busy. The last run stays on screen; try Run again in a minute." });
              return;
            }
            send("queue", { position: s.position, etaSec: s.etaSec, slots: MAX_LIVE_RUNS });
            await sleep(2_000);
            await heartbeat(ticket).catch(() => {});
          }
          send("queue", { position: 0, etaSec: 0, slots: MAX_LIVE_RUNS });
          const t = ticket;
          beat = setInterval(() => void heartbeat(t).catch(() => {}), 5_000);
        }
        // Bound inside start() so the whole run (including LangGraph nodes) sees this viewer's data.
        const { result } = await withCompany(view, () =>
          runAndSave(scope, "on-demand", (e) => send("step", e), { sessionId: sid, curveball: presetId || text ? { presetId, text } : undefined }),
        );
        send("result", result);
      } catch (e) {
        send("failure", { message: (e as Error).message });
      } finally {
        if (beat) clearInterval(beat);
        if (ticket) await leaveQueue(ticket).catch(() => {});
        try {
          controller.close();
        } catch {
          /* already closed by the client */
        }
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" } });
}
