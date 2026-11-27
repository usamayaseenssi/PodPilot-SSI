"use client";

// The agent office: the same run as the War Room timeline, drawn as an isometric office where each
// agent is a person at a desk. Everything on screen is derived from the run's real events
// (tool calls, findings, Critic rejections, interviews, the brief), replayed on a clock so agents
// move live during a run and in replay.
import { useEffect, useMemo, useRef, useState } from "react";
import type { AgentEvent } from "@/lib/types";

type Pt = { x: number; y: number };

// Floor plan in grid units (0..13 × 0..10), projected isometrically below.
const DESKS: Record<string, { at: Pt; label: string; color: string }> = {
  Orchestrator: { at: { x: 1.2, y: 4.6 }, label: "Orchestrator", color: "var(--ink-2)" },
  "Scenario Agent": { at: { x: 1.2, y: 7.6 }, label: "Scenario", color: "var(--serious)" },
  "Delivery Analyst": { at: { x: 3.6, y: 1.4 }, label: "Delivery", color: "var(--s1)" },
  "Engineering Analyst": { at: { x: 3.6, y: 3.6 }, label: "Engineering", color: "var(--s2)" },
  "Capacity Analyst": { at: { x: 3.6, y: 5.8 }, label: "Capacity", color: "var(--s3)" },
  "Commitments Analyst": { at: { x: 5.8, y: 1.4 }, label: "Commitments", color: "var(--s4)" },
  "Effort Analyst": { at: { x: 5.8, y: 3.6 }, label: "Effort", color: "var(--s5)" },
  "Status Auditor": { at: { x: 5.8, y: 5.8 }, label: "Status", color: "var(--s6)" },
  "Chaser Agent": { at: { x: 7.4, y: 3.2 }, label: "Chaser", color: "var(--accent)" },
  "Persona Agent": { at: { x: 11.0, y: 2.0 }, label: "Persona", color: "var(--lv4)" },
  "Evidence Critic": { at: { x: 8.4, y: 6.4 }, label: "Critic", color: "var(--crit)" },
  "Risk Correlator": { at: { x: 10.0, y: 4.4 }, label: "Correlator", color: "var(--ink-2)" },
  "Action Planner": { at: { x: 12.6, y: 5.6 }, label: "Planner", color: "var(--ink-2)" },
  "Brief Writer": { at: { x: 10.6, y: 8.6 }, label: "Brief Writer", color: "var(--accent-ink)" },
};
const ANALYSTS = ["Delivery Analyst", "Engineering Analyst", "Capacity Analyst", "Commitments Analyst", "Effort Analyst", "Status Auditor"];
const INTERVIEW_SEAT: Pt = { x: 9.0, y: 1.0 };
const AISLE: Pt = { x: 4.7, y: 3.6 };
const SCREEN: Pt = { x: 13.2, y: 9.0 };

const S = 27;
const iso = (p: Pt) => ({ X: (p.x - p.y) * S + 330, Y: (p.x + p.y) * (S * 0.56) + 46 });
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

function toolLabel(message: string) {
  const tool = message.split("(")[0];
  if (tool.startsWith("jira")) return "Reading Jira…";
  if (tool.startsWith("github")) return "Checking GitHub…";
  if (tool.startsWith("people")) return "Looking at the team…";
  if (tool.startsWith("comms")) return "Reading notes…";
  if (tool.startsWith("effort")) return "Checking hours…";
  if (tool.startsWith("metrics")) return "Running the numbers…";
  return "Working…";
}

/** Rhombus (top of a desk / room tile) centred on a grid point. */
function tile(c: Pt, w: number, d: number) {
  const pts = [
    { x: c.x - w / 2, y: c.y - d / 2 },
    { x: c.x + w / 2, y: c.y - d / 2 },
    { x: c.x + w / 2, y: c.y + d / 2 },
    { x: c.x - w / 2, y: c.y + d / 2 },
  ].map(iso);
  return pts.map((p) => `${p.X},${p.Y}`).join(" ");
}

function Desk({ at, working, done, color }: { at: Pt; working: boolean; done: boolean; color: string }) {
  const top = iso(at);
  return (
    <g>
      <polygon points={tile(at, 1.3, 0.8)} fill="var(--surface)" stroke="var(--axis)" strokeWidth={1} />
      <polygon points={tile({ x: at.x, y: at.y }, 1.3, 0.8)} transform="translate(0,6)" fill="var(--surface-2)" opacity={0.9} />
      {/* monitor */}
      <rect x={top.X - 10} y={top.Y - 22} width={20} height={14} rx={2} fill={working ? color : done ? "var(--surface-2)" : "var(--line)"} stroke="var(--axis)" strokeWidth={0.8} className={working ? "working" : ""} />
      <rect x={top.X - 1.5} y={top.Y - 8} width={3} height={5} fill="var(--axis)" />
    </g>
  );
}

function Person({ at, color, working, walking, done, name }: { at: Pt; color: string; working: boolean; walking: boolean; done: boolean; name: string }) {
  const p = iso({ x: at.x, y: at.y + 0.75 });
  return (
    <g style={{ transform: `translate(${p.X}px, ${p.Y}px)`, transition: "transform 1.3s ease-in-out" }}>
      <g className={walking ? "pp-walk" : working ? "pp-type" : ""}>
        <ellipse cx={0} cy={14} rx={9} ry={3} fill="var(--ink)" opacity={0.12} />
        <rect x={-6} y={-6} width={12} height={17} rx={5} fill={color} />
        <circle cx={0} cy={-11} r={6} fill="#f2c9a8" stroke="var(--ink)" strokeOpacity={0.15} />
        {done && (
          <g transform="translate(8,-18)">
            <circle r={5.5} fill="var(--good)" />
            <path d="M-2.5,0 L-0.5,2 L2.8,-2" stroke="white" strokeWidth={1.6} fill="none" />
          </g>
        )}
      </g>
      <text y={30} textAnchor="middle" fontSize={9.5} fill="var(--ink-2)" fontWeight={500}>
        {name}
      </text>
    </g>
  );
}

function Bubble({ at, text, tone = "plain" }: { at: Pt; text: string; tone?: "plain" | "speech" }) {
  const p = iso(at);
  const w = Math.min(170, 12 + text.length * 5.2);
  return (
    <g transform={`translate(${p.X - w / 2}, ${p.Y - 54})`}>
      <g className="pp-pop">
      <rect width={w} height={18} rx={9} fill={tone === "speech" ? "var(--accent-wash)" : "var(--surface)"} stroke="var(--line)" />
      <text x={w / 2} y={12.5} textAnchor="middle" fontSize={9.5} fill="var(--ink)">
        {text.length > 32 ? text.slice(0, 31) + "…" : text}
      </text>
      </g>
    </g>
  );
}

export function AgentOffice({ events, live, running }: { events: AgentEvent[]; live: boolean; running: boolean }) {
  const [playT, setPlayT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(2);
  const [selected, setSelected] = useState<string | null>(null);
  const last = useRef<number | null>(null);
  const end = events.length ? events[events.length - 1].t : 0;

  // Live: follow the newest event. Replay: advance a clock (compressing long gaps).
  useEffect(() => {
    if (live) {
      setPlayT(end);
      return;
    }
    let raf = 0;
    const tick = (now: number) => {
      const dt = last.current === null ? 0 : now - last.current;
      last.current = now;
      if (playing) setPlayT((t) => (t >= end + 2500 ? t : t + dt * speed));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      last.current = null;
    };
  }, [live, playing, speed, end]);

  // Restart the replay whenever a different run is loaded.
  useEffect(() => {
    if (!live) setPlayT(0);
  }, [live, events.length === 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // In live mode, keep a smooth clock between events so flights animate.
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!live) return;
    const started = performance.now() - end;
    const id = setInterval(() => setNow(performance.now() - started), 60);
    return () => clearInterval(id);
  }, [live, end]);
  const t = live ? Math.max(playT, now) : playT;

  const seen = useMemo(() => events.filter((e) => e.t <= t), [events, t]);

  const runFinished = seen.some((e) => e.type === "brief");
  const state = (name: string) => {
    const mine = seen.filter((e) => e.agent === name);
    const lastE = mine[mine.length - 1];
    const done =
      (mine.length > 0 && runFinished) ||
      mine.some((e) => e.type === "done" || e.type === "brief") ||
      (name === "Evidence Critic" && mine.some((e) => e.type === "accept"));
    return { mine, lastE, working: mine.length > 0 && !done, done };
  };

  // Who is where.
  const orch = state("Orchestrator");
  const analystsStarted = seen.some((e) => ANALYSTS.includes(e.agent));
  const orchAt = orch.mine.length && !analystsStarted ? AISLE : DESKS.Orchestrator.at;
  const chaserMsgs = seen.filter((e) => e.agent === "Chaser Agent" || e.agent === "Persona Agent");
  const chaser = state("Chaser Agent");
  const interviewing = chaserMsgs.some((e) => e.type === "message") && !chaser.done;
  const chaserAt = interviewing ? INTERVIEW_SEAT : DESKS["Chaser Agent"].at;

  // Flights: cards travelling between desks for ~1.1s after the event.
  const FLY = 1100;
  const flights = seen
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => t - e.t >= 0 && t - e.t < FLY + 400)
    .flatMap(({ e, i }) => {
      const p = Math.min(1, (t - e.t) / FLY);
      const critic = DESKS["Evidence Critic"].at;
      if (e.type === "finding" && DESKS[e.agent]) return [{ key: i, from: DESKS[e.agent].at, to: critic, p, color: DESKS[e.agent].color, stamp: null as null | "ok" | "no" }];
      if (e.type === "reject") {
        const owner = ANALYSTS.find((a) => e.message.includes(a)) ?? "Delivery Analyst";
        return [{ key: i, from: critic, to: DESKS[owner].at, p, color: "var(--crit)", stamp: "no" as const }];
      }
      if (e.type === "risk") return [{ key: i, from: critic, to: DESKS["Risk Correlator"].at, p, color: "var(--accent)", stamp: "ok" as const }];
      if (e.type === "action") return [{ key: i, from: DESKS["Action Planner"].at, to: DESKS["Brief Writer"].at, p, color: "var(--accent)", stamp: null }];
      return [];
    });

  // Bubbles: a tool call or interview line shows for 1.6s.
  const bubbles = Object.keys(DESKS).flatMap((name): { key: string; at: Pt; text: string; tone: "plain" | "speech" }[] => {
    const s = state(name);
    const e = s.lastE;
    if (!e || t - e.t > 1600) return [];
    const at = name === "Chaser Agent" ? chaserAt : name === "Orchestrator" ? orchAt : DESKS[name].at;
    if (e.type === "tool_call") return [{ key: name, at, text: toolLabel(e.message), tone: "plain" as const }];
    if (e.type === "message") return [{ key: name, at, text: e.message.replace(/^To [^:]+:\s*/, "").replace(/^[^:]+:\s*/, ""), tone: "speech" as const }];
    if (e.type === "reject") return [{ key: name, at, text: "Not supported, sent back", tone: "plain" as const }];
    return [];
  });

  const briefDone = runFinished;
  const latest = seen[seen.length - 1];
  const progress = end ? Math.min(1, t / end) : 0;
  const selectedEvents = selected ? seen.filter((e) => e.agent === selected).slice(-6) : [];

  const order = Object.keys(DESKS).sort((a, b) => DESKS[a].at.x + DESKS[a].at.y - (DESKS[b].at.x + DESKS[b].at.y));
  const floor = [{ x: 0, y: 0 }, { x: 13, y: 0 }, { x: 13, y: 10 }, { x: 0, y: 10 }].map(iso);
  const room = [{ x: 8.3, y: 0.3 }, { x: 12, y: 0.3 }, { x: 12, y: 3.1 }, { x: 8.3, y: 3.1 }].map(iso);
  const scr = iso(SCREEN);

  return (
    <div>
      <style>{`
        @keyframes pp-bob { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-1.6px) } }
        @keyframes pp-step { 0%,100% { transform: translateY(0) rotate(0) } 25% { transform: translateY(-2px) rotate(-3deg) } 75% { transform: translateY(-2px) rotate(3deg) } }
        @keyframes pp-in { from { opacity: 0; transform: translateY(4px) } to { opacity: 1; transform: none } }
        .pp-type { animation: pp-bob .5s ease-in-out infinite; }
        .pp-walk { animation: pp-step .45s ease-in-out infinite; }
        .pp-pop { animation: pp-in .2s ease-out; }
        @media (prefers-reduced-motion: reduce) { .pp-type, .pp-walk, .pp-pop { animation: none } }
      `}</style>

      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        {live ? (
          <span className="flex items-center gap-1.5 rounded-full bg-accent-wash px-2.5 py-1 font-medium text-accent-ink">
            <span className={`size-2 rounded-full bg-accent ${running ? "working" : ""}`} /> {running ? "Live: agents working" : "Live run finished"}
          </span>
        ) : (
          <>
            <button onClick={() => setPlaying((v) => !v)} className="rounded-md border border-line px-2.5 py-1 text-ink hover:bg-surface-2">
              {playing ? "Pause" : "Play"}
            </button>
            <button onClick={() => { setPlayT(0); setPlaying(true); }} className="rounded-md border border-line px-2.5 py-1 text-ink hover:bg-surface-2">
              Restart
            </button>
            {[1, 2, 4].map((s) => (
              <button key={s} onClick={() => setSpeed(s)} aria-pressed={speed === s} className={`rounded-md px-2 py-1 ${speed === s ? "bg-surface-2 font-medium text-ink" : "text-ink-2"}`}>
                {s}×
              </button>
            ))}
          </>
        )}
        <div className="ml-auto flex min-w-[140px] flex-1 items-center gap-2 sm:max-w-[260px]">
          <div className="h-1.5 flex-1 rounded-full bg-surface-2">
            <div className="h-1.5 rounded-full bg-accent" style={{ width: `${progress * 100}%` }} />
          </div>
          <span className="tabular text-ink-2">{(Math.min(t, end) / 1000).toFixed(1)}s</span>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-surface-2/40">
        <svg viewBox="0 0 690 430" className="min-w-[620px]" role="img" aria-label="Agent office: agents at their desks, live view of the run">
          <polygon points={floor.map((p) => `${p.X},${p.Y}`).join(" ")} fill="var(--surface)" stroke="var(--line)" />
          {/* zones */}
          <polygon points={room.map((p) => `${p.X},${p.Y}`).join(" ")} fill="var(--accent-wash)" opacity={0.55} stroke="var(--accent)" strokeDasharray="4 3" />
          <text x={iso({ x: 10.2, y: 0.2 }).X} y={iso({ x: 10.2, y: 0.2 }).Y - 4} textAnchor="middle" fontSize={10} fill="var(--accent-ink)" fontWeight={600}>
            Interview room
          </text>
          <text x={iso({ x: 4.7, y: 0.1 }).X} y={iso({ x: 4.7, y: 0.1 }).Y - 4} textAnchor="middle" fontSize={10} fill="var(--ink-2)" fontWeight={600}>
            Analyst row
          </text>
          {/* big screen for the brief */}
          <g transform={`translate(${scr.X - 30}, ${scr.Y - 66})`}>
            <rect width={74} height={44} rx={4} fill={briefDone ? "var(--accent)" : "var(--line)"} stroke="var(--axis)" />
            <text x={37} y={18} textAnchor="middle" fontSize={9} fill={briefDone ? "white" : "var(--ink-2)"} fontWeight={600}>
              {briefDone ? "Brief ready" : "Today's brief"}
            </text>
            <text x={37} y={32} textAnchor="middle" fontSize={8} fill={briefDone ? "white" : "var(--muted)"}>
              {briefDone ? "✓ cited lines" : "waiting…"}
            </text>
          </g>

          {order.map((name) => {
            const d = DESKS[name];
            const s = state(name);
            if (name === "Scenario Agent" && s.mine.length === 0) return null;
            return (
              <g key={name} onClick={() => setSelected(name)} style={{ cursor: "pointer" }}>
                <Desk at={d.at} working={s.working} done={s.done} color={d.color} />
              </g>
            );
          })}
          {order.map((name) => {
            const d = DESKS[name];
            const s = state(name);
            if (name === "Scenario Agent" && s.mine.length === 0) return null;
            const at = name === "Chaser Agent" ? chaserAt : name === "Orchestrator" ? orchAt : d.at;
            const moving = (name === "Chaser Agent" && interviewing && !!s.lastE && t - s.lastE.t < 1300) || (name === "Orchestrator" && orch.working && !analystsStarted);
            return (
              <g key={`p-${name}`} onClick={() => setSelected(name)} style={{ cursor: "pointer" }}>
                <Person at={at} color={d.color} working={s.working} walking={moving} done={s.done} name={d.label} />
              </g>
            );
          })}

          {flights.map((f) => {
            const pos = iso(lerp(f.from, f.to, ease(f.p)));
            const arc = Math.sin(Math.PI * f.p) * 26;
            return (
              <g key={f.key} transform={`translate(${pos.X - 8}, ${pos.Y - 30 - arc})`}>
                <rect width={16} height={20} rx={2} fill="var(--surface)" stroke={f.color} strokeWidth={1.6} />
                <path d="M4,6 H12 M4,10 H12 M4,14 H9" stroke="var(--axis)" strokeWidth={1.2} />
                {f.stamp && f.p > 0.05 && (
                  <circle cx={14} cy={4} r={5} fill={f.stamp === "no" ? "var(--crit)" : "var(--good)"}>
                    <title>{f.stamp === "no" ? "Rejected by the Critic" : "Verified"}</title>
                  </circle>
                )}
              </g>
            );
          })}
          {bubbles.map((b) => (
            <Bubble key={b.key} at={b.at} text={b.text} tone={b.tone} />
          ))}
        </svg>
      </div>

      <div className="mt-2 grid gap-2 text-xs sm:grid-cols-[1fr_auto]">
        <p className="min-h-[1.5em] truncate text-ink-2" aria-live="polite">
          {latest ? (
            <>
              <span className="font-medium text-ink">{latest.agent}:</span> {latest.message}
            </>
          ) : (
            "Press Run to watch the agents work, or replay this morning's run."
          )}
        </p>
        <span className="text-muted">Click a person to see what they did.</span>
      </div>
      {selected && (
        <div className="mt-2 rounded-lg border border-line p-3">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-semibold text-ink">{selected}</span>
            <button onClick={() => setSelected(null)} className="text-xs text-ink-2 underline">
              Close
            </button>
          </div>
          {selectedEvents.length ? (
            selectedEvents.map((e, i) => (
              <p key={i} className="text-[11px] leading-snug text-ink-2">
                <span className="tabular text-muted">{(e.t / 1000).toFixed(1)}s</span> {e.type === "tool_call" ? "tool · " : ""}
                {e.message}
              </p>
            ))
          ) : (
            <p className="text-[11px] text-ink-2">Not started yet.</p>
          )}
        </div>
      )}
    </div>
  );
}
