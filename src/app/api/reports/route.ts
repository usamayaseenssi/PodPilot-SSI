// /api/reports
//   POST {projectId, status, text, period?}   approve and save the report for a period (this session)
//   POST {projectId, text, polish: true}      return the text with clearer wording (model when live)
import { company } from "@/lib/data/seed";
import { ensureCompany } from "@/lib/data/store";
import { badRequest, clientIp, rateLimited } from "@/lib/guard";
import { complete, isLive } from "@/lib/llm";
import { parsePeriod, reportKey, saveReport } from "@/lib/reports";
import { sessionIdFrom } from "@/lib/session";

/** Numbers, percentages and dates in a report ("8", "64%", "12 Dec", "2026-12-05"). */
const factsIn = (t: string) => [...new Set(t.match(/\d+(?:[.,:/-]\d+)*%?(?: (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b)?/g) ?? [])];

export async function POST(req: Request) {
  await ensureCompany();
  const b = await req.json().catch(() => null);
  const project = company.projects.find((p) => p.id === b?.projectId);
  const text = String(b?.text ?? "").slice(0, 6000);
  if (!project || !text.trim()) return badRequest("Need projectId and text");

  if (b.polish) {
    if (!isLive()) return Response.json({ text, polished: false, note: "No model configured: wording unchanged." });
    if (await rateLimited(`reports-polish:${clientIp(req)}`, 6, 60_000)) return badRequest("Too many polish requests; try again in a minute.", 429);
    try {
      const out = await complete(
        "You edit weekly client status reports for a software delivery firm. Improve clarity and tone for a client audience. Keep every fact, number, date and section heading exactly; do not add facts. Plain text, same structure.",
        text,
        2500,
        "smart",
      );
      const polished = out.text.trim();
      // The model may reword, never change facts: every number and date in the original must survive.
      const missing = factsIn(text).filter((f) => !polished.includes(f));
      if (!polished || missing.length) {
        return Response.json({ text, polished: false, note: `Kept your wording: the rewrite dropped or changed ${missing.slice(0, 3).join(", ") || "the text"}.` });
      }
      return Response.json({ text: polished, polished: true, note: `Polished by ${out.model}; every number and date checked.` });
    } catch (e) {
      return Response.json({ text, polished: false, note: `Model unavailable (${(e as Error).message.slice(0, 80)}).` });
    }
  }

  const status = ["Green", "Amber", "Red"].includes(b.status) ? b.status : "Amber";
  const r = { sessionId: sessionIdFrom(req), projectId: project.id, weekOf: reportKey(parsePeriod(b.period)), status, text, at: new Date().toISOString() };
  await saveReport(r);
  return Response.json(r);
}
