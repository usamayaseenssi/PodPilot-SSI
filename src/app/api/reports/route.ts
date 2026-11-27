// /api/reports
//   POST {projectId, status, text}            approve and save this week's report (this session)
//   POST {projectId, text, polish: true}      return the text with clearer wording (model when live)
import { company } from "@/lib/data/seed";
import { ensureCompany } from "@/lib/data/store";
import { badRequest } from "@/lib/guard";
import { complete, isLive } from "@/lib/llm";
import { saveReport } from "@/lib/reports";
import { sessionIdFrom } from "@/lib/session";

export async function POST(req: Request) {
  await ensureCompany();
  const b = await req.json().catch(() => null);
  const project = company.projects.find((p) => p.id === b?.projectId);
  const text = String(b?.text ?? "").slice(0, 6000);
  if (!project || !text.trim()) return badRequest("Need projectId and text");

  if (b.polish) {
    if (!isLive()) return Response.json({ text, polished: false, note: "No model configured: wording unchanged." });
    try {
      const out = await complete(
        "You edit weekly client status reports for a software delivery firm. Improve clarity and tone for a client audience. Keep every fact, number, date and section heading exactly; do not add facts. Plain text, same structure.",
        text,
        900,
        "smart",
      );
      return Response.json({ text: out.text.trim() || text, polished: true, note: `Polished by ${out.model}.` });
    } catch (e) {
      return Response.json({ text, polished: false, note: `Model unavailable (${(e as Error).message.slice(0, 80)}).` });
    }
  }

  const status = ["Green", "Amber", "Red"].includes(b.status) ? b.status : "Amber";
  const r = { sessionId: sessionIdFrom(req), projectId: project.id, weekOf: company.today, status, text, at: new Date().toISOString() };
  await saveReport(r);
  return Response.json(r);
}
