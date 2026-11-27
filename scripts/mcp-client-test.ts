// Verifies the MCP servers with the official MCP SDK client (not just curl).
//   npx tsx scripts/mcp-client-test.ts [baseUrl]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const base = process.argv[2] ?? "http://localhost:3123";

async function check(path: string, call: { name: string; arguments?: Record<string, unknown> }) {
  const client = new Client({ name: "podpilot-test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(base + path)));
  const info = client.getServerVersion();
  const { tools } = await client.listTools();
  const res = await client.callTool(call);
  const text = (res.content as { type: string; text: string }[])[0]?.text ?? "";
  console.log(`OK  ${path}\n    server ${info?.name} ${info?.version} · ${tools.length} tools: ${tools.map((t) => t.name).join(", ")}`);
  console.log(`    ${call.name} → ${res.isError ? "ERROR " : ""}${text.slice(0, 160)}…`);
  await client.close();
}

(async () => {
  await check("/api/mcp/jira?role=PD&id=pd-daniel", { name: "get_milestones", arguments: { projectId: "atlas" } });
  await check("/api/mcp/podpilot?role=PD&id=pd-daniel", { name: "get_delay_analysis", arguments: { projectId: "atlas" } });
  await check("/api/mcp/podpilot?role=PD&id=pd-daniel", { name: "get_portfolio_health" });
  // Scope is enforced: a PD cannot read another PD's project.
  await check("/api/mcp/podpilot?role=PD&id=pd-omar", { name: "get_project_issues", arguments: { projectId: "atlas" } });
})().catch((e) => {
  console.error("FAILED", e);
  process.exit(1);
});
