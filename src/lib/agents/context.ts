import { callTool } from "../tools/registry";
import type { AgentEvent, AgentEventType, Scope } from "../types";

export interface RunContext {
  scope: Scope;
  live: boolean;
  startedAt: number;
  toolCalls: number;
  emit: (agent: string, type: AgentEventType, message: string, data?: unknown) => void;
  /** Calls an MCP-shaped tool on behalf of an agent and records it in the timeline. */
  call: <T = unknown>(agent: string, tool: string, args?: Record<string, unknown>) => Promise<T>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createContext(scope: Scope, live: boolean, send: (e: AgentEvent) => void): RunContext {
  const startedAt = Date.now();
  const ctx: RunContext = {
    scope,
    live,
    startedAt,
    toolCalls: 0,
    emit: (agent, type, message, data) => send({ t: Date.now() - startedAt, agent, type, message, data }),
    call: async <T,>(agent: string, tool: string, args: Record<string, unknown> = {}): Promise<T> => {
      ctx.toolCalls++;
      ctx.emit(agent, "tool_call", `${tool}(${Object.keys(args).length ? JSON.stringify(args) : ""})`);
      // Simulated mode paces calls so the parallel run is visible in the War Room.
      if (!live && !process.env.PODPILOT_NO_PACE) await sleep(250 + ((ctx.toolCalls * 137) % 400));
      return callTool(tool, args, scope) as T;
    },
  };
  return ctx;
}

export const pace = (live: boolean, ms = 400) => (live || process.env.PODPILOT_NO_PACE ? Promise.resolve() : sleep(ms));
