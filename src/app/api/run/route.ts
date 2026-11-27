// GET /api/run?role=PD&id=pd-daniel[&curveball=<preset id>|&event=<free text>]
// Runs the agent team on demand on this viewer's data (shared data + their session's approvals,
// plus an optional curveball), streams every step (Server-Sent Events) and saves the result as
// this session's latest brief.
import { runAndSave } from "@/lib/agents/schedule";
import { withCompany } from "@/lib/data/context";
import { baseCompany } from "@/lib/data/seed";
import { ensureCompany } from "@/lib/data/store";
import { badRequest, clientIp, parseScope, rateLimited } from "@/lib/guard";
import { sessionIdFrom } from "@/lib/session";
import { loadSessionState, overlayFor } from "@/lib/view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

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
      const send = (event: string, data: unknown) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      try {
        // Bound inside start() so the whole run (including LangGraph nodes) sees this viewer's data.
        const { result } = await withCompany(view, () =>
          runAndSave(scope, "on-demand", (e) => send("step", e), { sessionId: sid, curveball: presetId || text ? { presetId, text } : undefined }),
        );
        send("result", result);
      } catch (e) {
        send("failure", { message: (e as Error).message });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" } });
}
