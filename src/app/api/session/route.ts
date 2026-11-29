// DELETE /api/session: "Reset my demo". Clears everything this visitor changed (lending requests and
// decisions, approved fixes, client-meeting cards, approved reports, their own agent runs) and
// nothing anyone else sees. Shared data and the 08:00 runs are untouched.
import { deleteSessionRuns } from "@/lib/data/store";
import { clearMeetings } from "@/lib/meetings";
import { clearReports } from "@/lib/reports";
import { sessionIdFrom } from "@/lib/session";
import { clearSession } from "@/lib/workflow";

export const dynamic = "force-dynamic";

export async function DELETE(req: Request) {
  const sid = sessionIdFrom(req);
  if (sid === "anonymous") return Response.json({ ok: true, cleared: false });
  await Promise.all([clearSession(sid), clearMeetings(sid), clearReports(sid), deleteSessionRuns(sid)]);
  return Response.json({ ok: true, cleared: true });
}
