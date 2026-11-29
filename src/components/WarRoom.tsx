"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { RunResult } from "@/lib/agents/orchestrator";
import type { AgentEvent, HandoffCard } from "@/lib/types";
import { AgentOffice } from "@/components/AgentOffice";

const LANES: { name: string; color: string; group: string }[] = [
  { name: "Scenario Agent", color: "var(--serious)", group: "Curveball" },
  { name: "Orchestrator", color: "var(--ink-2)", group: "Plan" },
  { name: "Delivery Analyst", color: "var(--s1)", group: "Analysts" },
  { name: "Engineering Analyst", color: "var(--s2)", group: "Analysts" },
  { name: "Capacity Analyst", color: "var(--s3)", group: "Analysts" },
  { name: "Commitments Analyst", color: "var(--s4)", group: "Analysts" },
  { name: "Effort Analyst", color: "var(--s5)", group: "Analysts" },
  { name: "Status Auditor", color: "var(--s6)", group: "Analysts" },
  { name: "Chaser Agent", color: "var(--accent)", group: "Interviews" },
  { name: "Persona Agent", color: "var(--lv4)", group: "Interviews" },
  { name: "Evidence Critic", color: "var(--crit)", group: "Verify" },
  { name: "Risk Correlator", color: "var(--ink-2)", group: "Decide" },
  { name: "Action Planner", color: "var(--ink-2)", group: "Decide" },
  { name: "Brief Writer", color: "var(--ink-2)", group: "Decide" },
];

const CURVEBALLS = [
  { id: "bilal-resigns", label: "QA lead Bilal resigns" },
  { id: "atlas-earlier", label: "Atlas due 1 week earlier" },
  { id: "orion-incident", label: "P1 incident on Orion" },
  { id: "lyra-scope", label: "Client adds scope to Lyra" },
];

// v2: runs cached before money and the AVP role were removed are ignored.
const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;
const storeKey = (role: string, id: string) => `podpilot.run.v2.${role}.${id}`;

type Status = "idle" | "working" | "done";

/** The agent graph (same shape as the LangGraph StateGraph), lit up by what each agent is doing. */
function GraphView({ status }: { status: (name: string) => Status }) {
  const W = 720;
  const node = (x: number, y: number, label: string, names: string[], w = 120) => {
    const st: Status = names.some((n) => status(n) === "working") ? "working" : names.some((n) => status(n) === "done") ? "done" : "idle";
    return (
      <g key={label}>
        <rect
          x={x - w / 2}
          y={y - 16}
          width={w}
          height={32}
          rx={9}
          fill={st === "idle" ? "var(--surface)" : st === "working" ? "var(--accent-wash)" : "var(--surface-2)"}
          stroke={st === "idle" ? "var(--line)" : "var(--accent)"}
          strokeWidth={st === "working" ? 2 : 1}
          className={st === "working" ? "working" : ""}
        />
        <text x={x} y={y + 4} textAnchor="middle" fontSize={11} fill={st === "idle" ? "var(--muted)" : "var(--ink)"} fontWeight={st === "working" ? 600 : 400}>
          {st === "done" ? "✓ " : ""}
          {label}
        </text>
      </g>
    );
  };
  const analysts = ["Delivery Analyst", "Engineering Analyst", "Capacity Analyst", "Commitments Analyst", "Effort Analyst", "Status Auditor"];
  const short = ["Delivery", "Engineering", "Capacity", "Commitments", "Finance", "Status"];
  const edge = (x1: number, y1: number, x2: number, y2: number, dashed = false) => (
    <path key={`${x1}${y1}${x2}${y2}`} d={`M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}`} fill="none" stroke="var(--axis)" strokeWidth={1.5} strokeDasharray={dashed ? "4 4" : undefined} markerEnd="url(#arrow)" />
  );
  const ys = analysts.map((_, i) => 30 + i * 40);
  return (
    <svg viewBox={`0 0 ${W} 270`} className="w-full" role="img" aria-label="Agent graph: plan, six analysts in parallel, interviews, critic loop, correlate, plan actions, brief">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="var(--axis)" />
        </marker>
      </defs>
      {ys.map((y) => edge(85, 130, 160, y))}
      {ys.map((y) => edge(260, y, 318, 130))}
      {edge(392, 130, 432, 130)}
      {edge(508, 118, 560, 70)}
      {edge(560, 190, 508, 142, true)}
      {edge(508, 130, 640, 130)}
      {node(50, 130, "Plan", ["Orchestrator", "Scenario Agent"], 70)}
      {analysts.map((a, i) => node(210, ys[i], short[i], [a], 100))}
      {node(355, 130, "Interviews", ["Chaser Agent", "Persona Agent"], 74)}
      {node(470, 130, "Critic", ["Evidence Critic"], 76)}
      {node(600, 70, "Re-check", [], 90)}
      {node(600, 190, "loop ≤ 2 rounds", [], 110)}
      {node(675, 130, "Decide + brief", ["Risk Correlator", "Action Planner", "Brief Writer"], 90)}
    </svg>
  );
}

export function WarRoom({ role, id, pdName }: { role: "PD"; id: string; pdName?: string }) {
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [result, setResult] = useState<RunResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"office" | "graph" | "timeline">("office");
  const [liveRun, setLiveRun] = useState(false);
  const [eventText, setEventText] = useState("");
  const [replayed, setReplayed] = useState<string | null>(null);
  /** Place in the live-run queue while waiting (the previous run stays on screen meanwhile). */
  const [queue, setQueue] = useState<{ position: number; etaSec: number; slots: number } | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const sourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    let local = false;
    try {
      const saved = localStorage.getItem(storeKey(role, id));
      if (saved) {
        const s = JSON.parse(saved);
        setEvents(s.events);
        setResult(s.result);
        local = true;
      }
    } catch {}
    // No local run: replay the latest saved run from the server (08:00 schedule or this session).
    if (!local)
      fetch(`/api/runs/latest?role=${role}&id=${id}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((r) => {
          if (r?.events) {
            setEvents(r.events);
            setResult(r.result);
            setReplayed(`${r.trigger === "scheduled" ? "Saved morning run" : "Your last run"} · ${new Date(r.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" })}`);
          }
        })
        .catch(() => {});
    if (new URLSearchParams(window.location.search).get("run") === "1") run();
    return () => sourceRef.current?.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, id]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [events.length]);

  function run(curveball?: { preset?: string; text?: string }) {
    sourceRef.current?.close();
    setError(null);
    setQueue(null);
    setRunning(true);
    // Keep the last run on screen until the new one actually starts (it may wait in the queue first).
    let started = false;
    const collected: AgentEvent[] = [];
    const q = new URLSearchParams({ role, id });
    if (curveball?.preset) q.set("curveball", curveball.preset);
    if (curveball?.text) q.set("event", curveball.text);
    const es = new EventSource(`/api/run?${q}`);
    sourceRef.current = es;
    es.addEventListener("queue", (m) => {
      const q = JSON.parse((m as MessageEvent).data) as { position: number; etaSec: number; slots: number };
      setQueue(q.position > 0 ? q : null);
    });
    es.addEventListener("step", (m) => {
      if (!started) {
        started = true;
        setQueue(null);
        setResult(null);
        setReplayed(null);
        setLiveRun(true);
      }
      collected.push(JSON.parse((m as MessageEvent).data) as AgentEvent);
      setEvents([...collected]);
    });
    es.addEventListener("result", (m) => {
      const r = JSON.parse((m as MessageEvent).data) as RunResult;
      setResult(r);
      setRunning(false);
      es.close();
      try {
        localStorage.setItem(storeKey(role, id), JSON.stringify({ events: collected, result: r }));
      } catch {}
    });
    es.addEventListener("failure", (m) => {
      setError(JSON.parse((m as MessageEvent).data).message);
      setQueue(null);
      setRunning(false);
      es.close();
    });
    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) return;
      setError("Connection lost (rate limit or network). Try again in a minute.");
      setQueue(null);
      setRunning(false);
      es.close();
    };
  }

  const total = Math.max(1000, ...events.map((e) => e.t));
  const laneState = (name: string) => {
    const mine = events.filter((e) => e.agent === name);
    const finished = mine.some((e) => e.type === "done" || e.type === "accept" || e.type === "brief" || e.type === "plan") || (!!result && mine.length > 0);
    return {
      mine,
      last: mine[mine.length - 1],
      status: (mine.length === 0 ? "idle" : finished ? "done" : "working") as Status,
      tools: mine.filter((e) => e.type === "tool_call").length,
      findings: mine.filter((e) => e.type === "finding").length,
    };
  };
  const rejections = events.filter((e) => e.type === "reject" || e.type === "revise");
  const messages = events.filter((e) => e.type === "message");
  const handoffs = events.filter((e) => e.type === "handoff" && e.data).map((e) => ({ t: e.t, card: e.data as HandoffCard }));
  const fallbacks = events.filter((e) => e.type === "fallback").length;
  const shownLanes = LANES.filter((l) => l.name !== "Scenario Agent" || laneState(l.name).mine.length > 0);

  return (
    <section data-guide="war-room" className="card p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-ink">Agent War Room</h2>
          <p className="text-xs text-ink-2">
            13 agents · parallel analysts, interviews, critic loop. Every tool call, message and decision is shown.
            {replayed && <span className="ml-1 font-medium text-ink">Replaying: {replayed}.</span>}
          </p>
        </div>
        <button onClick={() => run()} disabled={running} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white shadow-sm disabled:opacity-60">
          {queue ? "Waiting for a slot…" : running ? "Agents working…" : result ? "Run again" : "Run the agent team"}
        </button>
      </header>

      {/* Curveball: an event changes this run's data, and the agents re-plan. */}
      <div className="mt-4 rounded-lg border border-dashed border-line p-3">
        <div className="mb-2 text-xs font-semibold text-ink-2">Throw a curveball (changes this run only)</div>
        <div className="flex flex-wrap gap-2">
          {CURVEBALLS.map((c) => (
            <button key={c.id} disabled={running} onClick={() => run({ preset: c.id })} className="rounded-full border border-line px-3 py-1 text-xs text-ink hover:border-serious hover:bg-serious/10 disabled:opacity-50">
              ⚡ {c.label}
            </button>
          ))}
        </div>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (eventText.trim()) run({ text: eventText.trim() });
          }}
        >
          <input
            value={eventText}
            onChange={(e) => setEventText(e.target.value)}
            maxLength={300}
            placeholder="Or describe an event, e.g. “Hamza is off sick for two weeks”"
            className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink"
          />
          <button disabled={running || !eventText.trim()} className="rounded-lg border border-line px-3 py-1.5 text-sm text-ink hover:bg-surface-2 disabled:opacity-50">
            Re-plan
          </button>
        </form>
      </div>

      {queue && (
        <p role="status" className="mt-3 flex flex-wrap items-center gap-x-2 rounded-lg bg-accent-wash px-3 py-2 text-sm text-accent-ink">
          <span className="font-medium">
            You are {ordinal(queue.position)} in line for a live run, about {queue.etaSec} s.
          </span>
          <span className="text-xs">Live runs go {queue.slots} at a time to stay within the model&apos;s rate limit; the last run stays on screen meanwhile.</span>
        </p>
      )}
      {error && <p className="mt-3 rounded-lg border border-crit px-3 py-2 text-sm text-crit-ink">{error}</p>}

      {result?.scenario && (
        <div className="mt-3 rounded-lg bg-serious/10 px-3 py-2 text-xs text-ink">
          <span className="font-semibold">Curveball:</span> {result.scenario.text}. {result.scenario.changes.join(" ")}
        </div>
      )}

      {events.length > 0 && (
        <>
          <div className="mt-4 flex items-center gap-1 text-xs">
            {(["office", "graph", "timeline"] as const).map((v) => (
              <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`rounded-md px-2.5 py-1 ${view === v ? "bg-surface-2 font-medium text-ink" : "text-ink-2 hover:text-ink"}`}>
                {v === "office" ? "Office" : v === "graph" ? "Graph" : "Timeline"}
              </button>
            ))}
            <span className="tabular ml-auto text-ink-2">
              {(total / 1000).toFixed(1)}s · {events.filter((e) => e.type === "tool_call").length} tool calls · {messages.length} messages
              {result?.tokens ? ` · ≈${result.tokens.toLocaleString("en-US")} model tokens` : result?.mode === "simulated" ? " · simulated (no model tokens)" : ""}
              {fallbacks ? ` · ${fallbacks} fallback${fallbacks > 1 ? "s" : ""}` : ""}
            </span>
          </div>

          {view === "office" ? (
            <div className="mt-2">
              <AgentOffice events={events} live={liveRun} running={running} pdName={pdName} />
            </div>
          ) : view === "graph" ? (
            <div className="mt-2 overflow-x-auto">
              <div className="min-w-[560px]">
                <GraphView status={(n) => laneState(n).status} />
              </div>
            </div>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <div className="min-w-[560px] space-y-1">
                {shownLanes.map((lane) => {
                  const s = laneState(lane.name);
                  return (
                    <div key={lane.name} className="grid grid-cols-[180px_1fr_88px] items-center gap-3">
                      <div className="flex items-center gap-2 truncate">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${s.status === "working" ? "working" : ""}`} style={{ background: s.status === "idle" ? "var(--axis)" : lane.color }} />
                        <span className={`truncate text-xs ${s.status === "idle" ? "text-muted" : "text-ink"}`}>{lane.name}</span>
                      </div>
                      <div className="relative h-5 rounded bg-surface-2" title={s.last?.message}>
                        {s.mine.map((e, i) => (
                          <span
                            key={i}
                            title={`${(e.t / 1000).toFixed(1)}s · ${e.message}`}
                            className="absolute top-1/2 -translate-y-1/2 rounded-full ring-2 ring-[var(--surface-2)]"
                            style={{
                              left: `calc(${(e.t / total) * 100}% - 4px)`,
                              width: e.type === "tool_call" ? 6 : 9,
                              height: e.type === "tool_call" ? 6 : 9,
                              background: e.type === "reject" ? "var(--crit)" : lane.color,
                              opacity: e.type === "tool_call" ? 0.6 : 1,
                            }}
                          />
                        ))}
                      </div>
                      <div className="tabular text-right text-[11px] text-ink-2">
                        {s.tools ? `${s.tools} tools` : ""}
                        {s.findings ? ` · ${s.findings} found` : ""}
                      </div>
                    </div>
                  );
                })}
                <p className="mt-1 text-[11px] text-muted">Small dots: tool calls. Large dots: findings, messages and decisions. Red: Critic rejections.</p>
              </div>
            </div>
          )}
        </>
      )}

      {handoffs.length > 0 && (
        <div className="mt-4 rounded-lg border border-line p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink">Handoffs · {handoffs.length} typed cards between agents</span>
            <span className="text-[11px] text-ink-2">A2A-style messages: agents never pass free text; each handoff carries from, to, intent, evidence ids and state.</span>
          </div>
          <ol className="space-y-1.5">
            {handoffs.map(({ t, card }, i) => (
              <li key={i} className="grid grid-cols-[44px_1fr] items-start gap-2 text-xs sm:grid-cols-[44px_1fr_auto]">
                <span className="tabular pt-0.5 text-muted">{(t / 1000).toFixed(1)}s</span>
                <div className="min-w-0">
                  <span className="font-medium text-ink">{card.from}</span>
                  <span className="mx-1 text-ink-2">→</span>
                  <span className="font-medium text-ink">{card.to}</span>
                  <span className="ml-2 rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-ink-2">{card.intent}</span>
                  <div className="truncate text-ink-2" title={card.subject}>
                    {card.subject}
                    {card.evidence.length > 0 && <span className="text-muted"> · {card.evidence.slice(0, 4).join(", ")}{card.evidence.length > 4 ? "…" : ""}</span>}
                  </div>
                </div>
                <span
                  className={`hidden w-fit rounded-full px-2 py-0.5 text-[10px] font-semibold sm:inline ${
                    card.state === "sent_back" ? "bg-crit/10 text-crit-ink" : card.state === "done" ? "bg-good/10 text-good-ink" : card.state === "in_review" ? "bg-warn/15 text-warn-ink" : "bg-accent-wash text-accent-ink"
                  }`}
                >
                  {card.state.replace("_", " ")}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {messages.length > 0 && (
        <div className="mt-4 rounded-lg border border-line p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-ink">Interviews · Chaser ⇄ Persona</span>
            <span className="text-[11px] text-ink-2">Fictional employees answer from their records and what only they know</span>
          </div>
          <div className="space-y-2">
            {messages.map((e, i) => {
              const fromChaser = e.agent === "Chaser Agent";
              const [who, ...rest] = e.message.split(": ");
              return (
                <div key={i} className={`flex ${fromChaser ? "justify-start" : "justify-end"}`}>
                  <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs ${fromChaser ? "rounded-bl-sm bg-surface-2 text-ink" : "rounded-br-sm bg-accent-wash text-ink"}`}>
                    <div className="mb-0.5 text-[10px] font-semibold text-ink-2">{fromChaser ? `Chaser → ${who.replace(/^To /, "")}` : who}</div>
                    {rest.join(": ")}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {rejections.length > 0 && (
        <div className="mt-4 rounded-lg border border-line bg-surface-2 p-3">
          <div className="mb-1 text-xs font-semibold text-ink">Critic loop</div>
          {result?.mode === "simulated" && (
            <p className="mb-1 text-[11px] text-muted">Simulated mode: one unsupported claim is injected on purpose to exercise the Critic. In live mode it checks real model output.</p>
          )}
          {rejections.map((e, i) => (
            <p key={i} className="text-xs text-ink-2">
              <span className="font-medium text-ink">{e.agent}:</span> {e.message}
            </p>
          ))}
        </div>
      )}

      {(result || events.length > 0) && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <h3 className="mb-2 text-xs font-semibold text-ink">Brief</h3>
            {result ? (
              <div className="space-y-1.5 text-sm text-ink">
                {result.brief.map((l, i) =>
                  l.startsWith("- ") ? (
                    <p key={i} className="border-l-2 border-line pl-3 text-ink">
                      {l.slice(2)}
                    </p>
                  ) : (
                    <p key={i} className={i === 0 ? "font-medium" : "pt-2 text-xs font-semibold text-ink-2"}>
                      {l}
                    </p>
                  ),
                )}
                <p className="pt-2 text-[11px] text-ink-2">
                  {result.mode === "simulated" ? "Simulated agents" : "Live agents"} · {(result.stats.durationMs / 1000).toFixed(1)}s · {result.stats.toolCalls} tool calls · {result.findings.length} verified
                  findings · {result.rejected.length} rejected ·{" "}
                  <Link href={`/pd/${id}`} className="text-accent-ink hover:underline">
                    see it on the overview
                  </Link>
                </p>
              </div>
            ) : (
              <p className="text-sm text-ink-2">Waiting for the agents…</p>
            )}
          </div>
          <div>
            <h3 className="mb-2 text-xs font-semibold text-ink">Activity log</h3>
            <div ref={logRef} className="max-h-72 space-y-1 overflow-y-auto rounded-lg border border-line p-2">
              {events.map((e, i) => (
                <p key={i} className="text-[11px] leading-snug text-ink-2">
                  <span className="tabular text-muted">{(e.t / 1000).toFixed(1)}s</span> <span className="font-medium text-ink">{e.agent}</span>{" "}
                  <span className={e.type === "reject" ? "text-crit-ink" : e.type === "fallback" ? "font-medium text-ink" : ""}>
                    {e.type === "fallback" ? "⚠ Fallback: " : ""}
                    {e.message}
                  </span>
                </p>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
