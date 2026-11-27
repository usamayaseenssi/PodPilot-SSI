// GET /api/health — app status and agent mode. Never returns secrets.
import { company } from "@/lib/data/seed";
import { llmMode, llmProviderName } from "@/lib/llm";
import { servers } from "@/lib/tools/registry";
import { ensureCompany } from "@/lib/data/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const data = await ensureCompany();
  return Response.json({ ok: true, mode: llmMode(), provider: llmProviderName(), data, demoDate: company.today, toolServers: servers });
}
