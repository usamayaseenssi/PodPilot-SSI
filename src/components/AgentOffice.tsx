"use client";

// The agent office: the run drawn as an isometric office. The real run events are turned into a
// storyboard where every action takes visible time: the Orchestrator asks the PD what they need,
// hands task cards to the analysts, analysts walk to the data stations (Jira, GitHub, People...)
// behind each tool call, carry findings to the Critic, and the work is handed desk to desk until the
// Brief Writer delivers the brief to the PD. Works live (clock follows the run) and in replay.
import { useEffect, useMemo, useRef, useState } from "react";
import type { AgentEvent } from "@/lib/types";

type Pt = { x: number; y: number };

// ---------------------------------------------------------------- floor plan (grid units)
const DESKS: Record<string, { at: Pt; label: string; color: string }> = {
  Orchestrator: { at: { x: 2.0, y: 4.9 }, label: "Orchestrator", color: "var(--ink-2)" },
  "Scenario Agent": { at: { x: 3.0, y: 6.6 }, label: "Scenario", color: "var(--serious)" },
  "Delivery Analyst": { at: { x: 5.2, y: 3.4 }, label: "Delivery", color: "var(--s1)" },
  "Engineering Analyst": { at: { x: 7.4, y: 3.4 }, label: "Engineering", color: "var(--s2)" },
  "Capacity Analyst": { at: { x: 9.6, y: 3.4 }, label: "Capacity", color: "var(--s3)" },
  "Commitments Analyst": { at: { x: 5.2, y: 5.6 }, label: "Commitments", color: "var(--s4)" },
  "Effort Analyst": { at: { x: 7.4, y: 5.6 }, label: "Effort", color: "var(--s5)" },
  "Status Auditor": { at: { x: 9.6, y: 5.6 }, label: "Status", color: "var(--s6)" },
  "Chaser Agent": { at: { x: 11.8, y: 4.4 }, label: "Chaser", color: "var(--accent)" },
  "Persona Agent": { at: { x: 14.9, y: 7.4 }, label: "Persona", color: "var(--lv4)" },
  "Evidence Critic": { at: { x: 11.4, y: 8.6 }, label: "Critic", color: "var(--crit)" },
  "Risk Correlator": { at: { x: 9.4, y: 10.6 }, label: "Correlator", color: "var(--ink-2)" },
  "Action Planner": { at: { x: 7.2, y: 10.8 }, label: "Planner", color: "var(--ink-2)" },
  "Brief Writer": { at: { x: 5.0, y: 10.9 }, label: "Brief Writer", color: "var(--accent-ink)" },
};
const ANALYSTS = ["Delivery Analyst", "Engineering Analyst", "Capacity Analyst", "Commitments Analyst", "Effort Analyst", "Status Auditor"];

const STATIONS: Record<string, { at: Pt; label: string; color: string }> = {
  jira: { at: { x: 2.7, y: 0.8 }, label: "Jira", color: "#2684ff" },
  github: { at: { x: 5.35, y: 0.8 }, label: "GitHub", color: "#6e5494" },
  people: { at: { x: 8.0, y: 0.8 }, label: "People & HR", color: "#1baf7a" },
  comms: { at: { x: 10.65, y: 0.8 }, label: "Client comms", color: "#eda100" },
  effort: { at: { x: 13.3, y: 0.8 }, label: "Timesheets", color: "#e87ba4" },
  metrics: { at: { x: 15.95, y: 0.8 }, label: "Metrics lab", color: "#2a78d6" },
};
const PD_SEAT: Pt = { x: 1.8, y: 10.3 };
const PD_DOOR: Pt = { x: 2.1, y: 8.1 };
const AISLE: Pt = { x: 7.4, y: 4.5 };
const INTERVIEW_SEAT: Pt = { x: 13.5, y: 6.4 };
const SCREEN: Pt = { x: 0.6, y: 10.6 };

const S = 23;
const iso = (p: Pt) => ({ X: (p.x - p.y) * S + 300, Y: (p.x + p.y) * (S * 0.56) + 70 });
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const beside = (p: Pt): Pt => ({ x: p.x + 0.9, y: p.y + 0.3 });
const lerp = (a: Pt, b: Pt, k: number): Pt => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

function stationOf(message: string) {
  const tool = message.split("(")[0].split(".")[0];
  return STATIONS[tool] ? tool : "metrics";
}

// ---------------------------------------------------------------- storyboard
type Seg = { t0: number; t1: number; from: Pt; to: Pt; carry?: string };
type Bubble = { at: Pt; t0: number; t1: number; text: string; tone: "plain" | "speech" | "pd" };
type Win = { t0: number; t1: number };

class Track {
  segs: Seg[] = [];
  work: Win[] = [];
  free = 0;
  pos: Pt;
  constructor(readonly home: Pt) {
    this.pos = home;
  }
  walk(to: Pt, start: number, carry?: string) {
    const t0 = Math.max(start, this.free);
    const dur = 350 + dist(this.pos, to) * 230;
    this.segs.push({ t0, t1: t0 + dur, from: this.pos, to, carry });
    this.pos = to;
    this.free = t0 + dur;
    return this.free;
  }
  stay(start: number, dur: number, working = false) {
    const t0 = Math.max(start, this.free);
    if (working) this.work.push({ t0, t1: t0 + dur });
    this.free = t0 + dur;
    return this.free;
  }
  at(t: number): { p: Pt; moving: boolean; carry?: string } {
    let p = this.home;
    for (const s of this.segs) {
      if (t >= s.t1) p = s.to;
      else if (t >= s.t0) return { p: lerp(s.from, s.to, ease((t - s.t0) / (s.t1 - s.t0))), moving: true, carry: s.carry };
      else break;
    }
    return { p, moving: false };
  }
}

function buildStory(events: AgentEvent[], pdFirst: string) {
  const tracks: Record<string, Track> = Object.fromEntries(Object.entries(DESKS).map(([n, d]) => [n, new Track(d.at)]));
  const bubbles: Bubble[] = [];
  const say = (at: Pt, t0: number, dur: number, text: string, tone: Bubble["tone"] = "plain") => {
    bubbles.push({ at, t0, t1: t0 + dur, text, tone });
    return t0 + dur;
  };
  let screenOn = Infinity;
  if (!events.length) return { tracks, bubbles, end: 0, screenOn };

  // 1. The Orchestrator asks the PD what they need, then hands out task cards.
  const orch = tracks.Orchestrator;
  const scenario = events.find((e) => e.agent === "Scenario Agent" && e.type === "plan");
  const request = scenario ? `Re-plan: ${scenario.message.replace(/^Curveball:\s*/, "").split(".")[0]}` : "Check my projects for today's risks";
  let t = orch.walk(PD_DOOR, events[0].t);
  t = say(PD_DOOR, t, 1500, `What do you need today, ${pdFirst}?`);
  t = say(PD_SEAT, t, 1900, request, "pd");
  orch.stay(t - 3400, 3400);
  t = orch.walk(AISLE, orch.free, "var(--accent)");
  t = say(AISLE, t, 1300, "Task cards for 6 analysts");
  orch.stay(t - 1300, 1300);
  const gate = orch.free;
  orch.walk(DESKS.Orchestrator.at, orch.free);

  // Hand-offs down the pipeline: each stage starts when the cards physically arrive.
  let cardsAtCritic = gate;
  let atCorrelator = 0;
  let atPlanner = 0;
  let atBrief = 0;
  const pending: Record<string, number> = {};
  let talk = 0;
  let chaserFindings = 0;

  for (const e of events) {
    const tr = tracks[e.agent];
    if (!tr) continue;
    const home = DESKS[e.agent].at;

    if (ANALYSTS.includes(e.agent)) {
      if (e.type === "start") tr.stay(Math.max(e.t, gate), 500, true);
      else if (e.type === "tool_call") {
        const st = STATIONS[stationOf(e.message)];
        const arrive = tr.walk(beside(st.at), Math.max(e.t, gate));
        say(st.at, arrive, 800, `${st.label}: fetching…`);
        tr.stay(arrive, 800);
        const back = tr.walk(home, tr.free);
        tr.stay(back, 700, true);
      } else if (e.type === "finding") pending[e.agent] = (pending[e.agent] ?? 0) + 1;
      else if (e.type === "done" && pending[e.agent]) {
        const arrive = tr.walk(beside(DESKS["Evidence Critic"].at), Math.max(e.t, tr.free), DESKS[e.agent].color);
        say(DESKS["Evidence Critic"].at, arrive, 900, `${pending[e.agent]} finding${pending[e.agent] > 1 ? "s" : ""} to check`);
        tr.stay(arrive, 500);
        cardsAtCritic = Math.max(cardsAtCritic, arrive);
        tr.walk(home, tr.free);
        pending[e.agent] = 0;
      } else if (e.type === "revise") {
        const t1 = tr.stay(Math.max(e.t, tr.free), 900, true);
        if (e.message.startsWith("Corrected")) {
          const arrive = tr.walk(beside(DESKS["Evidence Critic"].at), t1, DESKS[e.agent].color);
          say(DESKS["Evidence Critic"].at, arrive, 900, "Corrected claim");
          cardsAtCritic = Math.max(cardsAtCritic, arrive);
          tr.walk(home, arrive + 400);
        }
      }
      continue;
    }

    switch (e.agent) {
      case "Scenario Agent":
        tr.stay(e.t, 1200, true);
        break;
      case "Chaser Agent":
      case "Persona Agent": {
        const chaser = tracks["Chaser Agent"];
        if (e.type === "message") {
          if (!talk) talk = chaser.walk(INTERVIEW_SEAT, Math.max(e.t, gate));
          const who = e.agent === "Chaser Agent" ? INTERVIEW_SEAT : DESKS["Persona Agent"].at;
          talk = say(who, Math.max(talk, e.t), 2100, e.message.replace(/^To [^:]+:\s*/, "").replace(/^[^:]+:\s*/, ""), "speech");
          chaser.stay(talk - 2100, 2100);
        } else if (e.agent === "Chaser Agent" && e.type === "finding") chaserFindings++;
        else if (e.agent === "Chaser Agent" && e.type === "done") {
          if (talk) chaser.walk(DESKS["Chaser Agent"].at, Math.max(e.t, talk));
          if (chaserFindings) {
            const arrive = chaser.walk(beside(DESKS["Evidence Critic"].at), chaser.free, DESKS["Chaser Agent"].color);
            say(DESKS["Evidence Critic"].at, arrive, 900, "Heard in interviews");
            cardsAtCritic = Math.max(cardsAtCritic, arrive);
            chaser.walk(DESKS["Chaser Agent"].at, arrive + 400);
          }
        } else if (e.agent === "Chaser Agent" && e.type === "start") chaser.stay(Math.max(e.t, gate), 600, true);
        break;
      }
      case "Evidence Critic": {
        if (e.type === "start") tr.stay(Math.max(e.t, cardsAtCritic), 1400, true);
        else if (e.type === "reject") {
          const owner = ANALYSTS.find((a) => e.message.includes(a)) ?? "Delivery Analyst";
          tr.stay(Math.max(e.t, cardsAtCritic), 700, true);
          const arrive = tr.walk(beside(DESKS[owner].at), tr.free, "var(--crit)");
          say(DESKS[owner].at, arrive, 1100, "Not supported: re-check");
          tr.stay(arrive, 600);
          tr.walk(home, tr.free);
        } else if (e.type === "accept") {
          tr.stay(Math.max(e.t, cardsAtCritic), 900, true);
          const arrive = tr.walk(beside(DESKS["Risk Correlator"].at), tr.free, "var(--good)");
          say(DESKS["Risk Correlator"].at, arrive, 1000, "Verified findings");
          atCorrelator = arrive;
          tr.walk(home, arrive + 400);
        }
        break;
      }
      case "Risk Correlator":
        if (e.type === "start" || e.type === "risk") tr.stay(Math.max(e.t, atCorrelator), e.type === "risk" ? 600 : 900, true);
        break;
      case "Action Planner": {
        if (e.type === "start") {
          const corr = tracks["Risk Correlator"];
          const arrive = corr.walk(beside(home), Math.max(e.t, corr.free), "var(--accent)");
          say(home, arrive, 900, "Risks, ranked");
          atPlanner = arrive;
          corr.walk(DESKS["Risk Correlator"].at, arrive + 400);
          tr.stay(Math.max(e.t, atPlanner), 900, true);
        } else if (e.type === "action") tr.stay(Math.max(e.t, atPlanner), 500, true);
        break;
      }
      case "Brief Writer": {
        if (e.type === "start") {
          const pl = tracks["Action Planner"];
          const arrive = pl.walk(beside(home), Math.max(e.t, pl.free), "var(--accent)");
          say(home, arrive, 900, "Actions, checked");
          atBrief = arrive;
          pl.walk(DESKS["Action Planner"].at, arrive + 400);
          tr.stay(Math.max(e.t, atBrief), 1600, true);
        } else if (e.type === "brief") {
          const written = tr.stay(Math.max(e.t, atBrief), 1200, true);
          screenOn = written;
          const arrive = tr.walk(PD_DOOR, written, "var(--accent)");
          const t2 = say(PD_DOOR, arrive, 1600, `Today's brief, ${pdFirst}`);
          say(PD_SEAT, t2, 1400, "Thanks, on it.", "pd");
          tr.stay(arrive, 3000);
          tr.walk(home, tr.free);
        }
        break;
      }
    }
  }
  const end = Math.max(...Object.values(tracks).map((x) => x.free), ...bubbles.map((b) => b.t1));
  return { tracks, bubbles, end, screenOn };
}

// ---------------------------------------------------------------- drawing
function tile(c: Pt, w: number, d: number) {
  return [
    { x: c.x - w / 2, y: c.y - d / 2 },
    { x: c.x + w / 2, y: c.y - d / 2 },
    { x: c.x + w / 2, y: c.y + d / 2 },
    { x: c.x - w / 2, y: c.y + d / 2 },
  ]
    .map(iso)
    .map((p) => `${p.X},${p.Y}`)
    .join(" ");
}
const zone = (x0: number, y0: number, x1: number, y1: number) =>
  [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }].map(iso).map((p) => `${p.X},${p.Y}`).join(" ");

function Desk({ at, working, done, color }: { at: Pt; working: boolean; done: boolean; color: string }) {
  const top = iso(at);
  return (
    <g>
      <polygon points={tile(at, 1.4, 0.85)} transform="translate(0,5)" fill="var(--surface-2)" />
      <polygon points={tile(at, 1.4, 0.85)} fill="var(--surface)" stroke="var(--axis)" strokeWidth={1} />
      <rect x={top.X - 10} y={top.Y - 21} width={20} height={14} rx={2} fill={working ? color : done ? "var(--surface-2)" : "var(--line)"} stroke="var(--axis)" strokeWidth={0.8} className={working ? "working" : ""} />
      <rect x={top.X - 1.5} y={top.Y - 7} width={3} height={4} fill="var(--axis)" />
    </g>
  );
}

function Station({ at, label, color, busy }: { at: Pt; label: string; color: string; busy: boolean }) {
  const p = iso(at);
  return (
    <g>
      <polygon points={tile(at, 1.5, 0.9)} fill="var(--surface-2)" stroke="var(--axis)" />
      <rect x={p.X - 15} y={p.Y - 34} width={30} height={34} rx={3} fill="var(--surface)" stroke={busy ? color : "var(--axis)"} strokeWidth={busy ? 2 : 1} />
      {[0, 1, 2].map((i) => (
        <rect key={i} x={p.X - 10} y={p.Y - 29 + i * 9} width={20} height={5} rx={1.5} fill={color} opacity={busy ? 0.9 : 0.35} className={busy ? "working" : ""} />
      ))}
      <text x={p.X} y={p.Y + 14} textAnchor="middle" fontSize={9} fontWeight={600} fill="var(--ink-2)">
        {label}
      </text>
    </g>
  );
}

function Person({ at, color, working, walking, done, name, carry }: { at: Pt; color: string; working: boolean; walking: boolean; done: boolean; name: string; carry?: string }) {
  const p = iso({ x: at.x, y: at.y + 0.75 });
  return (
    <g transform={`translate(${p.X}, ${p.Y})`}>
      <g className={walking ? "pp-walk" : working ? "pp-type" : ""}>
        <ellipse cx={0} cy={13} rx={8} ry={2.8} fill="var(--ink)" opacity={0.12} />
        <rect x={-5.5} y={-5} width={11} height={16} rx={4.5} fill={color} />
        <circle cx={0} cy={-10} r={5.5} fill="#f2c9a8" stroke="var(--ink)" strokeOpacity={0.15} />
        {carry && (
          <g transform="translate(5,-4)">
            <rect width={10} height={13} rx={1.5} fill="var(--surface)" stroke={carry} strokeWidth={1.6} />
            <path d="M2.5,4 H7.5 M2.5,7 H7.5 M2.5,10 H6" stroke="var(--axis)" strokeWidth={1} />
          </g>
        )}
        {done && !walking && (
          <g transform="translate(7,-17)">
            <circle r={5} fill="var(--good)" />
            <path d="M-2.3,0 L-0.5,1.8 L2.5,-1.8" stroke="white" strokeWidth={1.5} fill="none" />
          </g>
        )}
      </g>
      <text y={27} textAnchor="middle" fontSize={9} fill="var(--ink-2)" fontWeight={500}>
        {name}
      </text>
    </g>
  );
}

function SpeechBubble({ b }: { b: Bubble }) {
  const p = iso(b.at);
  const text = b.text.length > 38 ? b.text.slice(0, 37) + "…" : b.text;
  const w = Math.min(200, 14 + text.length * 5);
  return (
    <g transform={`translate(${Math.min(Math.max(4, p.X - w / 2), 696 - w)}, ${p.Y - 52})`}>
      <g className="pp-pop">
        <rect width={w} height={18} rx={9} fill={b.tone === "speech" ? "var(--accent-wash)" : "var(--surface)"} stroke={b.tone === "pd" ? "var(--accent)" : "var(--line)"} />
        <text x={w / 2} y={12.5} textAnchor="middle" fontSize={9.5} fill="var(--ink)">
          {text}
        </text>
      </g>
    </g>
  );
}

export function AgentOffice({
  events,
  live,
  running,
  pdName = "the PD",
  showcase = false,
  active = true,
  still = false,
}: {
  events: AgentEvent[];
  live: boolean;
  running: boolean;
  pdName?: string;
  /** Landing-page mode: no controls, scales to fit, loops the replay, shows running counters. */
  showcase?: boolean;
  /** Showcase only: false pauses the clock (e.g. while off screen). */
  active?: boolean;
  /** Showcase only: show the finished office without motion (reduced-motion preference). */
  still?: boolean;
}) {
  const pdFirst = pdName.split(" ")[0];
  const story = useMemo(() => buildStory(events, pdFirst), [events, pdFirst]);
  const [playT, setPlayT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(2);
  const [selected, setSelected] = useState<string | null>(null);
  const liveStart = useRef<number | null>(null);
  const endRef = useRef(story.end);
  useEffect(() => {
    endRef.current = story.end;
  }, [story.end]);

  // Live: the clock follows real time since the run started. Replay: a clock with speed control.
  useEffect(() => {
    if (live && events.length && liveStart.current === null) liveStart.current = performance.now() - events[events.length - 1].t;
    if (!live) liveStart.current = null;
  }, [live, events]);

  useEffect(() => {
    let raf = 0;
    let prev: number | null = null;
    const tick = (now: number) => {
      const dt = prev === null ? 0 : now - prev;
      prev = now;
      if (live) {
        if (liveStart.current !== null) setPlayT(Math.min(now - liveStart.current, endRef.current + 1500));
      } else if (playing && active) setPlayT((x) => Math.min(x + dt * speed, endRef.current + 1500));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [live, playing, speed, active]);

  // Showcase: hold the finished office for a moment, then play the run again.
  const finishedHold = showcase && story.end > 0 && playT >= story.end + 1500;
  useEffect(() => {
    if (!finishedHold || !active || still) return;
    const id = setTimeout(() => setPlayT(0), 5000);
    return () => clearTimeout(id);
  }, [finishedHold, active, still]);

  // A different run loaded for replay: start from the beginning.
  const firstT = events[0]?.t;
  useEffect(() => {
    if (!live) setPlayT(0);
  }, [live, firstT, events.length === 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = still ? story.end + 1500 : playT;
  const seen = events.filter((e) => e.t <= t);
  const runFinished = story.screenOn <= t;
  const latest = seen[seen.length - 1];
  const progress = story.end ? Math.min(1, t / story.end) : 0;

  const people = Object.keys(DESKS)
    .filter((n) => n !== "Scenario Agent" || events.some((e) => e.agent === n))
    .map((name) => {
      const tr = story.tracks[name];
      const pos = tr.at(t);
      const working = tr.work.some((w) => t >= w.t0 && t < w.t1);
      const started = events.some((e) => e.agent === name && e.t <= t) || (tr.segs[0]?.t0 ?? Infinity) <= t;
      const done = runFinished && started && tr.free <= t;
      return { name, ...pos, working, done };
    })
    .sort((a, b) => a.p.x + a.p.y - (b.p.x + b.p.y));
  const busyStations = new Set(
    Object.entries(STATIONS)
      .filter(([, st]) => people.some((pp) => dist(pp.p, beside(st.at)) < 0.3))
      .map(([k]) => k),
  );
  const bubbles = story.bubbles.filter((b) => t >= b.t0 && t < b.t1);
  const selectedEvents = selected ? seen.filter((e) => e.agent === selected).slice(-6) : [];
  const scr = iso(SCREEN);
  const pd = iso({ x: PD_SEAT.x, y: PD_SEAT.y });
  const pdLabel = iso({ x: 2.0, y: 12.2 });
  const roomLabel = iso({ x: 16.1, y: 8.6 });

  return (
    <div>
      <style>{`
        @keyframes pp-bob { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-1.5px) } }
        @keyframes pp-step { 0%,100% { transform: translateY(0) rotate(0) } 25% { transform: translateY(-2px) rotate(-4deg) } 75% { transform: translateY(-2px) rotate(4deg) } }
        @keyframes pp-in { from { opacity: 0 } to { opacity: 1 } }
        .pp-type { animation: pp-bob .5s ease-in-out infinite; }
        .pp-walk { animation: pp-step .4s ease-in-out infinite; }
        .pp-pop { animation: pp-in .2s ease-out; }
        @media (prefers-reduced-motion: reduce) { .pp-type, .pp-walk, .pp-pop { animation: none } }
      `}</style>

      {!showcase && (
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        {live ? (
          <span className="flex items-center gap-1.5 rounded-full bg-accent-wash px-2.5 py-1 font-medium text-accent-ink">
            <span className={`size-2 rounded-full bg-accent ${running ? "working" : ""}`} /> {running ? "Live: agents working" : "Live run"}
          </span>
        ) : (
          <>
            <button onClick={() => setPlaying((v) => !v)} className="rounded-md border border-line px-2.5 py-1 text-ink hover:bg-surface-2">
              {playing ? "Pause" : "Play"}
            </button>
            <button
              onClick={() => {
                setPlayT(0);
                setPlaying(true);
              }}
              data-guide-action="replay"
              className="rounded-md border border-line px-2.5 py-1 text-ink hover:bg-surface-2"
            >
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
          <span className="tabular text-ink-2">{Math.round(progress * 100)}%</span>
        </div>
      </div>
      )}

      {!showcase && <p className="mb-1 text-[11px] text-ink-2 sm:hidden">Swipe sideways to see the whole office.</p>}
      <div className={showcase ? "" : "overflow-x-auto rounded-xl border border-line bg-surface-2/40"}>
        <svg viewBox={showcase ? "22 62 672 404" : "0 0 700 470"} className={showcase ? "h-auto w-full" : "min-w-[640px]"} role="img" aria-label="Agent office: agents fetch data from Jira, GitHub and other stations, hand work desk to desk, and deliver the brief to the PD">
          <polygon points={zone(0, 0, 16.5, 12.2)} fill="var(--surface)" stroke="var(--line)" />
          <polygon points={zone(0.3, 8.6, 3.4, 12)} fill="var(--accent-wash)" opacity={0.6} stroke="var(--accent)" strokeDasharray="4 3" />
          <text x={pdLabel.X} y={pdLabel.Y + 16} textAnchor="middle" fontSize={10} fontWeight={600} fill="var(--accent-ink)">
            {pdFirst}&apos;s office (PD)
          </text>
          <polygon points={zone(1.0, 3.9, 3.9, 7.6)} fill="var(--surface-2)" opacity={0.5} />
          <text x={iso({ x: 1.0, y: 3.7 }).X - 6} y={iso({ x: 1.0, y: 3.7 }).Y} textAnchor="end" fontSize={10} fontWeight={600} fill="var(--ink-2)">
            Orchestration
          </text>
          <polygon points={zone(4.2, 2.5, 10.6, 6.5)} fill="var(--surface-2)" opacity={0.5} />
          <text x={iso({ x: 4.2, y: 2.2 }).X - 6} y={iso({ x: 4.2, y: 2.2 }).Y} textAnchor="end" fontSize={10} fontWeight={600} fill="var(--ink-2)">
            Analyst room
          </text>
          <polygon points={zone(4.2, 9.8, 12.4, 11.8)} fill="var(--surface-2)" opacity={0.5} />
          <text x={iso({ x: 12.4, y: 11.9 }).X} y={iso({ x: 12.4, y: 11.9 }).Y + 4} fontSize={10} fontWeight={600} fill="var(--ink-2)">
            Review line
          </text>
          <polygon points={zone(12.6, 5.2, 16.1, 8.6)} fill="var(--accent-wash)" opacity={0.45} stroke="var(--accent)" strokeDasharray="4 3" />
          <text x={roomLabel.X} y={roomLabel.Y + 18} textAnchor="middle" fontSize={10} fontWeight={600} fill="var(--accent-ink)">
            Interview room
          </text>
          {Object.entries(STATIONS).map(([k, st]) => (
            <Station key={k} at={st.at} label={st.label} color={st.color} busy={busyStations.has(k)} />
          ))}
          <Desk at={{ x: PD_SEAT.x, y: PD_SEAT.y - 0.8 }} working={false} done={false} color="var(--accent)" />
          <g transform={`translate(${pd.X}, ${pd.Y})`}>
            <ellipse cx={0} cy={13} rx={8} ry={2.8} fill="var(--ink)" opacity={0.12} />
            <rect x={-6} y={-5} width={12} height={17} rx={5} fill="var(--accent)" />
            <circle cx={0} cy={-10} r={6} fill="#e8b48f" stroke="var(--ink)" strokeOpacity={0.15} />
            <text y={28} textAnchor="middle" fontSize={9} fontWeight={600} fill="var(--accent-ink)">
              {pdFirst}
            </text>
          </g>
          <g transform={`translate(${scr.X - 34}, ${scr.Y - 72})`}>
            <rect width={70} height={40} rx={4} fill={runFinished ? "var(--accent)" : "var(--line)"} stroke="var(--axis)" />
            <text x={35} y={17} textAnchor="middle" fontSize={9} fill={runFinished ? "white" : "var(--ink-2)"} fontWeight={600}>
              {runFinished ? "Brief ready" : "Today's brief"}
            </text>
            <text x={35} y={30} textAnchor="middle" fontSize={8} fill={runFinished ? "white" : "var(--muted)"}>
              {runFinished ? "✓ every line cited" : "in progress…"}
            </text>
          </g>

          {people.map((pp) => (
            <g key={`d-${pp.name}`} onClick={showcase ? undefined : () => setSelected(pp.name)} style={showcase ? undefined : { cursor: "pointer" }}>
              <Desk at={DESKS[pp.name].at} working={pp.working} done={pp.done} color={DESKS[pp.name].color} />
            </g>
          ))}
          {people.map((pp) => (
            <g key={pp.name} onClick={showcase ? undefined : () => setSelected(pp.name)} style={showcase ? undefined : { cursor: "pointer" }}>
              <Person at={pp.p} color={DESKS[pp.name].color} working={pp.working} walking={pp.moving} done={pp.done} name={DESKS[pp.name].label} carry={pp.carry} />
            </g>
          ))}
          {bubbles.map((b, i) => (
            <SpeechBubble key={`${b.t0}-${i}`} b={b} />
          ))}
        </svg>
      </div>

      {showcase && <ShowcaseFooter seen={seen} progress={progress} />}
      {!showcase && (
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
      )}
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

/** Landing-page footer: what is happening now, and the run's tallies so far. */
function ShowcaseFooter({ seen, progress }: { seen: AgentEvent[]; progress: number }) {
  const latest = [...seen].reverse().find((e) => e.type !== "tool_call");
  const tally = [
    { n: seen.filter((e) => e.type === "tool_call").length, label: "tool calls" },
    { n: seen.filter((e) => e.type === "finding").length, label: "findings" },
    { n: seen.filter((e) => e.type === "action").length, label: "fixes planned" },
  ];
  return (
    <div className="mt-3 grid gap-3 border-t border-line pt-3 sm:grid-cols-[1fr_auto] sm:items-center">
      <p className="min-h-[2.6em] text-sm leading-snug text-pretty text-ink-2 sm:min-h-[1.4em] sm:truncate" aria-live="off">
        {latest ? (
          <>
            <span className="font-medium text-ink">{latest.agent}</span> {latest.message}
          </>
        ) : (
          "The Orchestrator is handing out today's work…"
        )}
      </p>
      <dl className="flex gap-5">
        {tally.map((x) => (
          <div key={x.label} className="text-right">
            <dt className="text-[11px] text-ink-2">{x.label}</dt>
            <dd className="tabular text-lg leading-tight font-semibold text-ink">{x.n}</dd>
          </div>
        ))}
      </dl>
      <div className="h-1 rounded-full bg-surface-2 sm:col-span-2" aria-hidden="true">
        <div className="h-1 rounded-full bg-accent" style={{ width: `${progress * 100}%` }} />
      </div>
    </div>
  );
}
