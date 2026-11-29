// LLM access from server code only, through the openai library.
// Provider order:
//   1. LITELLM_* set -> SSI's LiteLLM gateway ONLY (the hackathon requirement; nothing else is used).
//   2. otherwise, dev providers in order: Groq (a pool of models, each with its own rate limit),
//      then Gemini. The router budgets tokens per model, cools a model down after a 429, and
//      moves on to the next model or provider.
//   3. no provider -> "simulated" mode: agents run deterministic logic over the same tools.
import OpenAI from "openai";
import type { ChatCompletion, ChatCompletionCreateParamsNonStreaming, ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { callTool, fromFunctionName, toFunctionDefs } from "./tools/registry";
import type { Scope } from "./types";
import { overDailyCap, recordTokens } from "./usage";

export type ModelRole = "fast" | "smart";

interface Provider {
  name: "LiteLLM" | "Groq (dev)" | "Gemini (dev)";
  baseURL: string;
  apiKey: string;
  /** Models to try, in order. Each model has its own rate-limit bucket, so a pool spreads load. */
  models: Record<ModelRole, string[]>;
  /** Max requests in flight at once on this provider. */
  concurrency: number;
  /** Tokens-per-minute budget per model (free tiers); null = not tracked. */
  tpm: number | null;
  /** Provider-specific request options. */
  extra?: Record<string, unknown>;
}

const csv = (v: string | undefined, fallback: string[]) => (v ? v.split(",").map((x) => x.trim()).filter(Boolean) : fallback);

function providers(): Provider[] {
  const e = process.env;
  if (e.LITELLM_BASE_URL && e.LITELLM_API_KEY && e.LITELLM_MODEL)
    return [
      {
        name: "LiteLLM",
        baseURL: e.LITELLM_BASE_URL,
        apiKey: e.LITELLM_API_KEY,
        models: { fast: [e.LITELLM_MODEL], smart: [e.LITELLM_MODEL_SMART || e.LITELLM_MODEL] },
        concurrency: Number(e.LITELLM_CONCURRENCY ?? 6),
        tpm: e.LITELLM_TPM ? Number(e.LITELLM_TPM) : null,
      },
    ];
  const out: Provider[] = [];
  if (e.GROQ_API_KEY)
    out.push({
      name: "Groq (dev)",
      baseURL: "https://api.groq.com/openai/v1",
      apiKey: e.GROQ_API_KEY,
      models: {
        fast: csv(e.GROQ_MODELS_FAST, ["openai/gpt-oss-20b", "qwen/qwen3.8-27b", "openai/gpt-oss-120b"]),
        smart: csv(e.GROQ_MODELS_SMART, ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"]),
      },
      concurrency: Number(e.GROQ_CONCURRENCY ?? 3),
      tpm: Number(e.GROQ_TPM ?? 8000),
      // gpt-oss spends most tokens on hidden reasoning, which counts against the per-minute limit.
      extra: { reasoning_effort: e.GROQ_REASONING_EFFORT || "low" },
    });
  if (e.GEMINI_API_KEY && e.GEMINI_MODEL)
    out.push({
      name: "Gemini (dev)",
      baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
      apiKey: e.GEMINI_API_KEY,
      models: { fast: [e.GEMINI_MODEL], smart: [e.GEMINI_MODEL] },
      concurrency: Number(e.GEMINI_CONCURRENCY ?? 2),
      tpm: null,
    });
  // Dev order is configurable, e.g. LLM_DEV_ORDER=gemini,groq
  const order = csv(e.LLM_DEV_ORDER, ["gemini", "groq"]).map((x) => x.toLowerCase());
  return out.sort((a, b) => order.findIndex((o) => a.name.toLowerCase().startsWith(o)) - order.findIndex((o) => b.name.toLowerCase().startsWith(o)));
}

export const isLive = () => providers().length > 0;
export const llmMode = () => (isLive() ? "live" : "simulated");
/** Shown in the UI so evaluators always know which model path is configured. */
export const llmProviderName = () => providers()[0]?.name ?? null;

// ---- router state (module scope = one per serverless instance) ----
const clients = new Map<string, OpenAI>();
const slots = new Map<string, { active: number; queue: (() => void)[] }>();
const usage = new Map<string, { t: number; tokens: number }[]>(); // per provider|model, last 60 s
const cooldown = new Map<string, number>(); // per provider|model: epoch ms when usable again

function clientFor(p: Provider) {
  let c = clients.get(p.name);
  if (!c) {
    // Retries are handled here so a 429 can move to another model or provider straight away.
    c = new OpenAI({ baseURL: p.baseURL, apiKey: p.apiKey, maxRetries: 0, timeout: 60_000 });
    clients.set(p.name, c);
  }
  return c;
}

async function withSlot<T>(p: Provider, fn: () => Promise<T>): Promise<T> {
  let s = slots.get(p.name);
  if (!s) slots.set(p.name, (s = { active: 0, queue: [] }));
  if (s.active >= p.concurrency) await new Promise<void>((r) => s!.queue.push(r));
  s.active++;
  try {
    return await fn();
  } finally {
    s.active--;
    s.queue.shift()?.();
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const key = (p: Provider, model: string) => `${p.name}|${model}`;

function recentUsage(k: string, now: number) {
  const list = (usage.get(k) ?? []).filter((u) => now - u.t < 60_000);
  usage.set(k, list);
  return list;
}

/** Rough token estimate (~4 chars per token) for budgeting before the call. */
const estimate = (params: Omit<ChatCompletionCreateParamsNonStreaming, "model">) =>
  Math.ceil(JSON.stringify([params.messages, params.tools ?? []]).length / 4) + (params.max_tokens ?? 1000);

/** ms until this model can take `need` more tokens (0 = now). */
function waitFor(p: Provider, model: string, need: number, now: number): number {
  const k = key(p, model);
  const cool = Math.max(0, (cooldown.get(k) ?? 0) - now);
  if (!p.tpm) return cool;
  const budget = p.tpm * 0.9;
  const list = recentUsage(k, now);
  let used = list.reduce((a, u) => a + u.tokens, 0);
  if (used + need <= budget) return cool;
  for (const u of list) {
    used -= u.tokens;
    if (used + need <= budget) return Math.max(cool, u.t + 60_000 - now);
  }
  return Math.max(cool, 60_000);
}

function retryAfterMs(err: unknown): number | null {
  const e = err as { status?: number; headers?: Record<string, string>; message?: string };
  if (e?.status !== 429 && !(e?.status && e.status >= 500)) return null;
  const h = Number(e.headers?.["retry-after"]);
  if (Number.isFinite(h) && h > 0) return h * 1000;
  const m = /try again in ([\d.]+)(ms|s)/i.exec(e.message ?? "");
  if (m) return Number(m[1]) * (m[2] === "ms" ? 1 : 1000) + 250;
  return 3_000;
}

export interface ChatOutcome {
  completion: ChatCompletion;
  provider: string;
  model: string;
}

/**
 * One chat call through the router.
 * - Within a provider it picks the model that can take the request soonest; after a 429 that model
 *   cools down and the next one is tried; if every model is busy it waits (up to maxWaitMs).
 * - Then it falls through to the next provider.
 * - `provider` pins the call to one provider: a tool-calling conversation must stay on the provider
 *   that produced its earlier turns (Gemini rejects tool-call history produced by other models).
 */
export async function chat(
  role: ModelRole,
  params: Omit<ChatCompletionCreateParamsNonStreaming, "model">,
  opts: { provider?: string; maxWaitMs?: number } = {},
): Promise<ChatOutcome> {
  const all = providers().filter((p) => !opts.provider || p.name === opts.provider);
  if (!all.length) throw new Error("No LLM provider configured");
  if (await overDailyCap()) throw new Error("Daily model budget reached (LLM_DAILY_TOKEN_CAP)");
  const need = estimate(params);
  const errors: string[] = [];
  for (const p of all) {
    const deadline = Date.now() + (opts.maxWaitMs ?? 25_000);
    for (let tries = 0; tries < 8; tries++) {
      const now = Date.now();
      const best = p.models[role].map((m) => ({ m, w: waitFor(p, m, need, now) })).sort((a, b) => a.w - b.w)[0];
      if (best.w > 0) {
        if (now + best.w > deadline) {
          errors.push(`${p.name}: every model is rate-limited`);
          break;
        }
        await sleep(best.w);
      }
      try {
        const completion = await withSlot(p, () => clientFor(p).chat.completions.create({ ...params, ...p.extra, model: best.m } as ChatCompletionCreateParamsNonStreaming));
        const k = key(p, best.m);
        usage.set(k, [...(usage.get(k) ?? []), { t: Date.now(), tokens: completion.usage?.total_tokens ?? need }]);
        recordTokens(completion.usage?.total_tokens ?? need);
        return { completion, provider: p.name, model: best.m };
      } catch (err) {
        const e = err as { status?: number; error?: { message?: string }; message?: string };
        errors.push(`${p.name} ${best.m}: ${e.status ?? ""} ${e.error?.message ?? e.message ?? String(err)}`.slice(0, 200));
        const msg = `${e.error?.message ?? ""} ${e.message ?? ""}`;
        // Model-specific failures: a malformed tool call (a known gpt-oss quirk) or a request too large
        // for this model. Rest that model and let another model in the pool take the same turn.
        if (/tool call validation|tool_use_failed|request too large/i.test(msg)) {
          cooldown.set(key(p, best.m), Date.now() + (/too large/i.test(msg) ? 60_000 : 1_500));
          continue;
        }
        const wait = retryAfterMs(err);
        if (wait === null) break; // auth or bad request: this provider cannot serve it
        cooldown.set(key(p, best.m), Date.now() + wait);
      }
    }
  }
  throw new Error(errors.slice(-3).join(" | "));
}

export async function complete(system: string, user: string, maxTokens = 2000, role: ModelRole = "smart"): Promise<ChatOutcome & { text: string }> {
  const out = await chat(role, {
    max_tokens: maxTokens,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  });
  return { ...out, text: out.completion.choices[0]?.message?.content ?? "" };
}

/** Tool results are trimmed so six parallel analysts stay inside free-tier token budgets. */
const MAX_TOOL_RESULT_CHARS = 4_000;

/** Bounded tool-calling loop: the model calls our MCP-shaped tools, then returns its final text. */
export async function runToolAgent(opts: {
  system: string;
  user: string;
  toolNames: string[];
  scope: Scope;
  onToolCall: (name: string, args: Record<string, unknown>) => void;
  maxSteps?: number;
  /** If the final reply has no JSON object, ask once more for JSON only. */
  requireJson?: boolean;
}): Promise<{ text: string; provider: string; model: string }> {
  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: opts.system },
    { role: "user", content: opts.user },
  ];
  const tools = toFunctionDefs(opts.toolNames);
  let used = { provider: "", model: "" };
  const finish = async (text: string) => {
    if (!opts.requireJson || parseJson(text) !== null) return { text, ...used };
    messages.push({ role: "user", content: "Reply again with ONLY the JSON object described in your instructions. No prose, no code fences." });
    const out = await chat("fast", { max_tokens: 2000, messages, tools, tool_choice: "none" }, { provider: used.provider || undefined });
    return { text: out.completion.choices[0]?.message?.content ?? "", provider: out.provider, model: out.model };
  };
  for (let step = 0; step < (opts.maxSteps ?? 5); step++) {
    // The first turn may go to any provider; later turns stay on it.
    // A new conversation takes whichever provider is free within a few seconds (overflow goes to
    // the next provider); once started it waits for its own provider.
    const out = await chat("fast", { max_tokens: 2000, messages, tools }, used.provider ? { provider: used.provider } : { maxWaitMs: 3_000 });
    used = { provider: out.provider, model: out.model };
    const msg = out.completion.choices[0]?.message;
    if (!msg) break;
    // Echo back only standard fields: providers add extras (e.g. Groq's "reasoning") that they
    // reject when sent back in the next request.
    messages.push({ role: "assistant", content: msg.content ?? "", ...(msg.tool_calls?.length ? { tool_calls: msg.tool_calls } : {}) });
    if (!msg.tool_calls?.length) return finish(msg.content ?? "");
    for (const tc of msg.tool_calls) {
      const name = fromFunctionName(tc.function.name);
      let content: string;
      try {
        const args = JSON.parse(tc.function.arguments || "{}");
        opts.onToolCall(name, args);
        content = JSON.stringify(await callTool(name, args, opts.scope));
        if (content.length > MAX_TOOL_RESULT_CHARS)
          content = content.slice(0, MAX_TOOL_RESULT_CHARS) + "… [truncated; call again with a projectId to narrow]";
      } catch (e) {
        content = JSON.stringify({ error: (e as Error).message });
      }
      messages.push({ role: "tool", tool_call_id: tc.id, content });
    }
  }
  // Bedrock-backed gateways reject a history with tool calls unless tools are sent too; "none" forbids new calls.
  messages.push({ role: "user", content: "Stop calling tools and give your final answer now." });
  const out = await chat("fast", { max_tokens: 2000, messages, tools, tool_choice: "none" }, { provider: used.provider || undefined });
  used = { provider: out.provider, model: out.model };
  const text = out.completion.choices[0]?.message?.content ?? "";
  messages.push({ role: "assistant", content: text });
  return finish(text);
}

/** Pull the first JSON object out of a model reply. */
export function parseJson<T>(text: string): T | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}
