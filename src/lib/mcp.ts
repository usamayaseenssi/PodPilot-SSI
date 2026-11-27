// Minimal MCP server over Streamable HTTP (stateless, JSON responses): initialize, ping,
// notifications, tools/list, tools/call, single messages or batches. Used by every tool server
// route and by the PodPilot MCP server.
export const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

export interface McpTool {
  name: string;
  description: string;
  inputSchema: { type: "object"; properties: Record<string, unknown>; required?: string[] };
  call: (args: Record<string, unknown>) => Promise<unknown> | unknown;
}

export interface McpServer {
  name: string;
  version: string;
  instructions?: string;
  tools: () => McpTool[];
}

type Msg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

async function handleOne(server: McpServer, m: Msg): Promise<object | null> {
  const reply = (body: object) => ({ jsonrpc: "2.0", id: m.id ?? null, ...body });
  if (m.jsonrpc !== "2.0" || typeof m.method !== "string") return reply({ error: { code: -32600, message: "Invalid Request" } });
  const isNotification = m.id === undefined;
  switch (m.method) {
    case "initialize": {
      const asked = String(m.params?.protocolVersion ?? "");
      return reply({
        result: {
          protocolVersion: SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: server.name, version: server.version },
          ...(server.instructions ? { instructions: server.instructions } : {}),
        },
      });
    }
    case "ping":
      return isNotification ? null : reply({ result: {} });
    case "tools/list":
      return reply({ result: { tools: server.tools().map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) } });
    case "tools/call": {
      const name = String(m.params?.name ?? "");
      const tool = server.tools().find((t) => t.name === name);
      if (!tool) return reply({ error: { code: -32602, message: `Unknown tool: ${name}` } });
      try {
        const out = await tool.call((m.params?.arguments as Record<string, unknown>) ?? {});
        return reply({ result: { content: [{ type: "text", text: typeof out === "string" ? out : JSON.stringify(out) }], isError: false } });
      } catch (e) {
        // Tool failures are results (the model can read them), not protocol errors.
        return reply({ result: { content: [{ type: "text", text: (e as Error).message }], isError: true } });
      }
    }
    default:
      if (isNotification) return null; // e.g. notifications/initialized, notifications/cancelled
      return reply({ error: { code: -32601, message: `Method not found: ${m.method}` } });
  }
}

/** Handle a POST body (one message or a batch). Returns 202 when only notifications were sent. */
export async function handleMcpPost(server: McpServer, req: Request): Promise<Response> {
  let body: Msg | Msg[];
  try {
    body = await req.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const list = Array.isArray(body) ? body : [body];
  const replies = (await Promise.all(list.map((m) => handleOne(server, m)))).filter((r): r is object => r !== null);
  if (!replies.length) return new Response(null, { status: 202 });
  return Response.json(Array.isArray(body) ? replies : replies[0], { headers: { "MCP-Protocol-Version": SUPPORTED_VERSIONS[0] } });
}

/** GET: no server-initiated stream in stateless mode (spec: 405). Browsers get a readable listing. */
export function handleMcpGet(server: McpServer, req: Request): Response {
  if ((req.headers.get("accept") ?? "").includes("text/event-stream")) return new Response("SSE stream not supported (stateless server)", { status: 405 });
  return Response.json({ server: server.name, transport: "Streamable HTTP (POST JSON-RPC)", tools: server.tools().map((t) => ({ name: t.name, description: t.description })) });
}
