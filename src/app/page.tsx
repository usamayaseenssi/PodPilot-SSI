// The first page: what problem PodPilot solves, how, and where the benefit comes from, so anyone who
// opens a dashboard afterwards knows why each panel is there. Every example is computed from the
// demo company's records, so the page never drifts from what the dashboards show.
import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar, StatusPill } from "@/components/kit";
import { AgentFlow } from "@/components/AgentFlow";
import { AgentShowcase } from "@/components/AgentShowcase";
import { ToolLogo } from "@/components/ToolLogo";
import { StartHereButton } from "@/components/StartHereButton";
import { fmtDate } from "@/components/ui";
import { company } from "@/lib/data/seed";
import { latestEval } from "@/lib/data/store";
import { projectIssues } from "@/lib/issues";
import { teamLeads } from "@/lib/lead";
import { allocationPct, idleCapacity, pdRollup, projectHealth, whatIfAddPerson } from "@/lib/metrics";
import { ensureView } from "@/lib/view";
import fileResults from "../../eval/results.json";
import { nDays } from "@/lib/dates";

/** Today → due date → likely landing, to scale. */
function SlipTimeline({ toDue, late }: { toDue: number; late: number }) {
  const span = Math.max(1, toDue + Math.max(0, late));
  const dueAt = (toDue / span) * 100;
  return (
    <div role="img" aria-label={`${nDays(toDue)} to the due date; forecast ${nDays(late)} after it`}>
      <div className="relative h-2.5 rounded-full bg-surface-2">
        <div className="absolute inset-y-0 left-0 rounded-l-full bg-accent/70" style={{ width: `${dueAt}%` }} />
        {late > 0 && <div className="absolute inset-y-0 rounded-r-full bg-crit" style={{ left: `${dueAt}%`, right: 0 }} />}
        <div className="absolute -top-1 h-[18px] w-0.5 bg-ink" style={{ left: `calc(${dueAt}% - 1px)` }} />
      </div>
      <div className="relative mt-1.5 h-4 text-[11px] text-ink-2">
        <span className="absolute left-0">Today</span>
        <span className="absolute -translate-x-1/2" style={{ left: `${dueAt}%` }}>
          Due
        </span>
        {late > 0 && <span className="absolute right-0 font-medium text-crit-ink">Likely +{late}d</span>}
      </div>
    </div>
  );
}

function BeforeAfter({ before, after }: { before: number; after: number }) {
  const max = Math.max(1, before);
  const row = (label: string, v: number, tone: string) => (
    <div className="grid grid-cols-[52px_1fr_80px] items-center gap-2 text-xs">
      <span className="text-ink-2">{label}</span>
      <span className="h-2 rounded-full bg-surface-2">
        <span className={`block h-2 rounded-full ${tone}`} style={{ width: `${Math.max(2, (v / max) * 100)}%` }} />
      </span>
      <span className="tabular text-right text-ink">{v > 0 ? `${nDays(v)} late` : "on time"}</span>
    </div>
  );
  return (
    <div className="space-y-1.5" role="img" aria-label={`Before: ${before} days late. After: ${after} days late.`}>
      {row("Before", before, "bg-crit")}
      {row("After", after, "bg-good")}
    </div>
  );
}

function RuleDots({ checks }: { checks: { level: string; rule: string; hit: boolean }[] }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="img" aria-label={`${checks.filter((c) => c.hit).length} of ${checks.length} status rules fired`}>
      {checks.map((c) => (
        <span
          key={c.rule}
          title={`${c.level}: ${c.rule}${c.hit ? " (fired)" : ""}`}
          className={`flex size-7 items-center justify-center rounded-md text-[10px] font-semibold ${c.hit ? (c.level === "Red" ? "bg-crit text-white" : "bg-warn text-ink") : "bg-surface-2 text-muted"}`}
        >
          {c.level[0]}
        </span>
      ))}
    </div>
  );
}

function Meters({ items }: { items: { label: string; value: number }[] }) {
  return (
    <div className="space-y-2">
      {items.map((m) => (
        <div key={m.label} className="text-xs">
          <div className="flex justify-between text-ink-2">
            <span>{m.label}</span>
            <span className="tabular font-semibold text-ink">{m.value}%</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-surface-2">
            <div className="h-2 rounded-full bg-good" style={{ width: `${m.value}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function ReportStack({ n }: { n: number }) {
  return (
    <div className="flex items-end gap-1.5" role="img" aria-label={`${n} client reports drafted`}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="flex h-12 w-8 flex-col gap-1 rounded-md border border-line bg-surface p-1.5">
          <span className="h-1 w-full rounded bg-accent/70" />
          <span className="h-1 w-4/5 rounded bg-surface-2" />
          <span className="h-1 w-3/5 rounded bg-surface-2" />
        </div>
      ))}
    </div>
  );
}

function LoadBars({ rows }: { rows: { id: string; name: string; pct: number }[] }) {
  const max = Math.max(100, ...rows.map((r) => r.pct));
  return (
    <div className="space-y-1" role="img" aria-label={rows.map((r) => `${r.name} ${r.pct}%`).join(", ")}>
      {rows.map((r) => (
        <div key={r.id} className="grid grid-cols-[56px_1fr_40px] items-center gap-2 text-[11px]">
          <span className="truncate text-ink-2">{r.name}</span>
          <span className="relative h-1.5 rounded-full bg-surface-2">
            <span className={`block h-1.5 rounded-full ${r.pct > 100 ? "bg-crit" : "bg-accent"}`} style={{ width: `${(r.pct / max) * 100}%` }} />
            <span className="absolute -top-0.5 h-2.5 w-px bg-ink/60" style={{ left: `${(100 / max) * 100}%` }} />
          </span>
          <span className={`tabular text-right ${r.pct > 100 ? "font-medium text-crit-ink" : "text-ink-2"}`}>{r.pct}%</span>
        </div>
      ))}
    </div>
  );
}

const fmtMinutes = (m: number) => (m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} hours`);
const nameOf = (id: string) => company.people.find((p) => p.id === id)?.name ?? id;
const first = (id: string) => nameOf(id).split(" ")[0];

export default async function Home() {
  await ensureView();
  const pds = company.people.filter((p) => p.role === "PD").map((p) => pdRollup(p.id));
  const leads = teamLeads();
  const ev = ((await latestEval()) ?? fileResults) as { recall: number; precision: number; companies: number };

  // Live examples from the demo data (they change if the data changes).
  const danielName = company.people.find((p) => p.id === "pd-daniel")?.name ?? "Daniel";
  const nova = projectHealth("nova");
  const atlas = projectHealth("atlas");
  const phoenixPromise = projectIssues("phoenix").find((i) => i.kind === "commitment");
  const usman = allocationPct("eng-usman");
  const usmanProjects = company.allocations.filter((a) => a.personId === "eng-usman").length;
  const sana = idleCapacity().find((c) => c.person.id === "qa-sana");
  const sanaMove = sana ? whatIfAddPerson("atlas", "qa-sana", sana.freePct) : null;
  const hiddenLeave = (company.leave ?? []).find((l) => l.personId === "eng-imran" && !l.recorded);

  const problems = [
    {
      title: "Status is self-reported",
      text: "Green on paper, Red in the records.",
      example: `Nova was reported ${nova.reportedStatus}; the data says ${nova.computedStatus}, with ${nova.overdueDepIds.length} client dependencies overdue.`,
    },
    {
      title: "Signals are scattered",
      text: "Tickets, code, staffing, hours and meetings are never joined up.",
      example: phoenixPromise ? `Phoenix: ${phoenixPromise.title.charAt(0).toLowerCase()}${phoenixPromise.title.slice(1)}.` : "A promise made in a client call with no matching work in Jira.",
    },
    {
      title: "Overload stays invisible",
      text: "Each project sees only its own share of a person.",
      example: `Usman is booked at ${usman}% across ${usmanProjects} projects.`,
    },
    {
      title: "Blockers stay in heads",
      text: "Until a stand-up happens to ask the right question.",
      example: hiddenLeave ? `Imran plans leave from ${fmtDate(hiddenLeave.from)}; it is not in HR yet, and his Kite task is stuck.` : "An engineer blocked on client access who has not raised it.",
    },
    {
      title: "Help is next door, unseen",
      text: "Free people on another PD's projects could rescue your date.",
      example:
        sana && sanaMove
          ? `Sana is ${sana.freePct}% free on Orion while Atlas is ${nDays(atlas.active.slipDays)} late. With her, Atlas is forecast ${sanaMove.target.after.slipDays <= 0 ? "on time" : `${nDays(sanaMove.target.after.slipDays)} late`}.`
          : "Idle QA time on one project while another misses its date.",
    },
  ];
  const lateNow = pds.reduce((t, r) => t + r.lateProjects, 0);

  // Time saved: an estimate with its assumptions on screen (not a measurement).
  const pdProjects = company.projects.filter((x) => x.pdId === "pd-daniel").length;
  const timeRows = [
    { task: "Client status reports", before: 45 * pdProjects, after: 10 * pdProjects, assumption: `${pdProjects} reports a week: about 45 min each by hand, 10 min to review a draft` },
    { task: "Checking status across tools", before: 20 * 5, after: 5 * 5, assumption: "Each workday: 20 min across Jira, GitHub and chat, or 5 min reading the brief" },
    { task: "Turning client requests into tickets", before: 30 * 2, after: 10 * 2, assumption: "About 2 requests a week: 30 min to break down and assign, or 10 min to review" },
    { task: "Staffing and what-if questions", before: 30, after: 10, assumption: "One staffing question a week, checked with the forecast instead of by hand" },
  ];
  const savedTotal = timeRows.reduce((t, r) => t + r.before - r.after, 0);
  const maxBefore = Math.max(...timeRows.map((r) => r.before));

  // Each benefit with the mechanism behind it and a small visual computed from the demo data.
  const phoenixTeam = [...new Set(company.allocations.filter((a) => a.projectId === "phoenix").map((a) => a.personId))]
    .map((id) => ({ id, name: first(id), pct: allocationPct(id) }))
    .sort((x, y) => y.pct - x.pct)
    .slice(0, 5);
  const afterSana = Math.max(0, sanaMove?.target.after.slipDays ?? atlas.active.slipDays);
  const benefits: { title: string; from: string; example: string; href: string; visual: ReactNode }[] = [
    {
      title: "See a slip while there is still time",
      from: "The forecast uses measured pace against remaining work, not the last report.",
      example: `Atlas: ${nDays(atlas.active.slipDays)} late with ${nDays(atlas.active.daysToDue)} left to act.`,
      href: `/pd/${atlas.project.pdId}/projects/atlas`,
      visual: <SlipTimeline toDue={atlas.active.daysToDue} late={atlas.active.slipDays} />,
    },
    {
      title: "Fixes you can trust before you commit",
      from: "Every recovery option is re-run through the same forecast, including what happens to the project the person comes from.",
      example: `Borrowing Sana: Atlas goes from ${nDays(atlas.active.slipDays)} late to ${afterSana > 0 ? `${nDays(afterSana)} late` : "on time"}; Orion keeps its plan.`,
      href: `/pd/${atlas.project.pdId}/what-if`,
      visual: <BeforeAfter before={atlas.active.slipDays} after={afterSana} />,
    },
    {
      title: "Statuses anyone can check by hand",
      from: "Red, Amber and Green come from 8 fixed rules on the records, shown on every project. No model decides a status.",
      example: `Atlas: ${atlas.statusChecks.filter((c) => c.hit).length} of ${atlas.statusChecks.length} rules fired, so it is ${atlas.computedStatus}.`,
      href: `/pd/${atlas.project.pdId}/projects/atlas#status-rules`,
      visual: <RuleDots checks={atlas.statusChecks} />,
    },
    {
      title: "Claims backed by evidence",
      from: "Every finding cites the Jira issues, pull requests, people or notes behind it, and the Critic checks them.",
      example: `Measured on ${ev.companies} random test companies with planted problems.`,
      href: "/proof",
      visual: (
        <Meters
          items={[
            { label: "Planted problems found", value: ev.recall },
            { label: "Reports that were correct", value: ev.precision },
          ]}
        />
      ),
    },
    {
      title: "No more chasing updates for the client report",
      from: "The brief is assembled from the systems at 08:00, and each client report is drafted from the same data for the PD to edit and approve.",
      example: `${company.projects.length} client reports drafted, for this week, last week or the month.`,
      href: `/pd/${atlas.project.pdId}/reports/atlas`,
      visual: <ReportStack n={company.projects.length} />,
    },
    {
      title: "Leads see their team, not a report about it",
      from: "The team lead view shows stuck work, the review queue, load and leave for one project, from the same data the PD sees.",
      example: "Phoenix team load, across every project each person is on.",
      href: "/lead/p-12",
      visual: <LoadBars rows={phoenixTeam} />,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-14 pb-10">
      {/* Hero: the moment the product exists for. */}
      <section className="grid gap-8 pt-2 lg:grid-cols-[1fr_1.15fr] lg:items-center">
        <div>
          <p className="pp-rise text-sm font-medium text-accent-ink">PodPilot · AI agents for Project Directors and team leads</p>
          <h1 className="pp-rise mt-3 text-[34px] leading-[1.08] font-semibold tracking-tight text-balance text-ink sm:text-[46px]" style={{ animationDelay: "80ms" }}>
            Catch every late project early, with the fix already tested.
          </h1>
          <p className="pp-rise mt-4 max-w-xl text-[17px] leading-relaxed text-pretty text-ink-2" style={{ animationDelay: "160ms" }}>
            13 AI agents read Jira, GitHub, staffing, timesheets and client notes every morning, check each other&apos;s work, and hand you one short brief: what is at
            risk, why, and a fix already tested against the forecast.
          </p>
          <ul className="pp-rise mt-4 grid max-w-xl gap-2 text-sm sm:grid-cols-2" style={{ animationDelay: "240ms" }}>
            <li className="rounded-lg border border-line bg-surface px-3 py-2">
              <span className="font-medium text-ink">Every morning</span>
              <span className="block text-ink-2">Risks, causes and tested fixes in a cited brief</span>
            </li>
            <li className="rounded-lg border border-line bg-surface px-3 py-2">
              <span className="font-medium text-ink">After a client meeting</span>
              <span className="block text-ink-2">Notes become planned, assigned Jira tickets</span>
            </li>
          </ul>
          <div className="pp-rise mt-6 flex flex-wrap gap-3" style={{ animationDelay: "320ms" }}>
            <StartHereButton className="rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:opacity-90">Start here: 3-minute guided demo</StartHereButton>
            <a href="#dashboards" className="rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink shadow-xs hover:bg-surface-2">
              Open a dashboard
            </a>
          </div>
        </div>

        <figure className="pp-rise card overflow-hidden p-0" style={{ animationDelay: "200ms" }} aria-label="Video tour: every PodPilot feature in two minutes">
          <video
            autoPlay
            muted
            loop
            playsInline
            controls
            preload="metadata"
            poster="/demo/podpilot-tour.jpg"
            className="block aspect-video w-full bg-surface-2"
            aria-label="PodPilot video tour, every feature in two minutes"
          >
            <source src="/demo/podpilot-tour.mp4" type="video/mp4" />
          </video>
          <figcaption className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5 text-xs text-ink-2">
            <span>
              <strong className="font-medium text-ink">Every feature in two minutes.</strong> Unmute for music; full screen from the player.
            </span>
            <span>
              <a href="/demo/podpilot-overview.mp4" target="_blank" rel="noreferrer" className="font-medium text-accent-ink hover:underline">
                22-second overview
              </a>
              {" · "}
              <a href="/demo/podpilot-demo.mp4" target="_blank" rel="noreferrer" className="font-medium text-accent-ink hover:underline">
                3-minute walkthrough
              </a>
            </span>
          </figcaption>
        </figure>
      </section>

      {/* What you get, first: the outcomes a PD and a lead feel in week one. */}
      <section aria-labelledby="what-you-get">
        <h2 id="what-you-get" className="text-2xl font-semibold tracking-tight text-ink">
          What you get in week one
        </h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { big: `≈ ${fmtMinutes(savedTotal)}`, title: "back every week, per PD", text: "No status chasing, no hand-written client reports.", href: "#time-saved", cta: "See the estimate" },
            { big: `${lateNow} of ${company.projects.length}`, title: "late projects found today", text: "Status from 8 fixed rules on every project, for every PD.", href: "/pd/pd-daniel", cta: "Open a PD overview" },
            { big: "1 click", title: "to check anyone", text: "Load across every project, leave, skills and what they are stuck on.", href: "/people/eng-usman", cta: "Open a person" },
            {
              big: `${nDays(atlas.active.slipDays)} → ${afterSana > 0 ? nDays(afterSana) : "on time"}`,
              title: "a fix tested before you act",
              text: "Atlas, by borrowing Sana from another PD. Every fix re-runs the forecast.",
              href: `/pd/${atlas.project.pdId}/what-if`,
              cta: "Try the what-if",
            },
          ].map((b) => (
            <Link key={b.title} href={b.href} className="card group flex flex-col border-t-4 border-t-accent p-5 transition hover:border-accent">
              <span className="tabular text-[28px] leading-tight font-semibold tracking-tight text-ink">{b.big}</span>
              <span className="mt-0.5 font-medium text-ink">{b.title}</span>
              <span className="mt-2 text-sm text-pretty text-ink-2">{b.text}</span>
              <span className="mt-auto pt-3 text-xs font-medium text-accent-ink group-hover:underline">{b.cta}</span>
            </Link>
          ))}
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          {[
            {
              who: "For Project Directors",
              href: "/pd/pd-daniel",
              cta: "Open a PD view",
              items: [
                "One morning brief across all your projects, every line cited",
                "Landing dates as a range, so you can promise the client a safe date",
                "Fixes tested on the forecast, including borrowing people from other PDs",
                "Client status reports drafted for you to edit and approve",
              ],
            },
            {
              who: "For team leads",
              href: "/lead/p-12",
              cta: "Open a team lead view",
              items: [
                "Stuck work, the review queue, load and leave for your team on one page",
                "Client requests arrive planned: sub-tasks, estimates and suggested people",
                "You approve, and the Jira tickets are created for you",
                "Overload shows before someone burns out",
              ],
            },
            {
              who: "For the team",
              href: "/people/eng-usman",
              cta: "Open a person",
              items: [
                "Fewer status meetings: the agents read the tools instead",
                "Blockers reach the PD without a chase",
                "No scores or rankings; each person sees what the agents recorded",
                "Help from other teams when a date is at risk",
              ],
            },
          ].map((r) => (
            <div key={r.who} className="card flex flex-col p-5">
              <h3 className="font-semibold text-ink">{r.who}</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {r.items.map((it) => (
                  <li key={it} className="flex gap-2">
                    <span className="mt-0.5 text-good-ink" aria-hidden="true">
                      ✓
                    </span>
                    <span className="text-pretty text-ink-2">{it}</span>
                  </li>
                ))}
              </ul>
              <Link href={r.href} className="mt-auto pt-4 text-xs font-medium text-accent-ink hover:underline">
                {r.cta}
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* The problem, each with a real example from the demo company. */}
      <section id="problem" className="scroll-mt-6">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">The problem: delivery risk hides between your tools</h2>
        <p className="mt-2 max-w-2xl text-pretty text-ink-2">
          Delivery problems are rarely a surprise in the data. They surprise the people who have to act, because nobody reads all of it, every day.
        </p>
        <div className="mt-5 rounded-xl border border-crit/30 bg-crit/5 px-5 py-4">
          <p className="text-lg font-semibold text-pretty text-ink">
            Right now, PodPilot forecasts {lateNow} of the demo company&apos;s {company.projects.length} projects to land late, while Nova&apos;s own status report
            still says it is on track.
          </p>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {problems.map((p, i) => (
            <article key={p.title} className="card flex flex-col p-4">
              <span className="tabular flex size-7 items-center justify-center rounded-full bg-crit/10 text-xs font-semibold text-crit">{i + 1}</span>
              <h3 className="mt-2.5 leading-snug font-semibold text-ink">{p.title}</h3>
              <p className="mt-1 text-sm text-ink-2">{p.text}</p>
              <p className="mt-auto pt-3 text-xs leading-snug text-ink">
                <span className="mb-1 block font-medium text-crit">Today</span>
                {p.example}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* How it works: both flows as one diagram, AI agents highlighted. */}
      <section id="how" className="scroll-mt-6">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">How PodPilot solves it: two flows, one agent team</h2>
        <p className="mt-2 max-w-3xl text-pretty text-ink-2">
          AI agents read and explain; code computes every number and checks every claim; a person approves every write. Nothing reaches Jira without a yes.
        </p>
        <div className="mt-5">
          <AgentFlow />
        </div>
        <Link href="/architecture" className="mt-3 inline-block text-sm font-medium text-accent-ink hover:underline">
          Open the full architecture, with every box linked to its code
        </Link>
      </section>

      {/* The agent team at work: this morning's saved run, replayed in the office (no model call). */}
      <section aria-labelledby="agent-team" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.3fr)] lg:items-center">
        <div>
          <h2 id="agent-team" className="text-2xl font-semibold tracking-tight text-ink">
            The agent team at work
          </h2>
          <p className="mt-2 text-ink-2 text-pretty">
            This is this morning&apos;s run for {danielName}, replayed: 13 agents and 6 data sources, start to finish in under a minute.
          </p>
          <ol className="mt-5 space-y-3 text-sm">
            {[
              ["Hand out the work", "The Orchestrator gives each analyst a task card."],
              ["Read every system", "Six analysts walk to Jira, GitHub, People, Client comms, Timesheets and Metrics."],
              ["Ask the people", "The Chaser interviews the owners of stuck work."],
              ["Check the evidence", "The Critic sends back any claim whose ids or numbers don't hold."],
              ["Plan and deliver", "Fixes are tested with the forecast; the brief lands on the PD's desk."],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-3">
                <span className="tabular flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-wash text-xs font-semibold text-accent-ink">{i + 1}</span>
                <span className="text-pretty text-ink-2">
                  <strong className="font-medium text-ink">{t}.</strong> {d}
                </span>
              </li>
            ))}
          </ol>
          <Link href="/pd/pd-daniel/agents" className="mt-5 inline-block rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink shadow-xs hover:bg-surface-2">
            Run them yourself in the War Room
          </Link>
        </div>
        <AgentShowcase pdId="pd-daniel" pdName={danielName} />
      </section>

      {/* Why not just Jira: the question every reviewer asks first. */}
      <section aria-labelledby="why-not-jira">
        <h2 id="why-not-jira" className="text-2xl font-semibold tracking-tight text-ink">
          Why not just Jira?
        </h2>
        <p className="mt-2 max-w-2xl text-ink-2">PodPilot does not replace Jira. It reads from it, joins it with everything Jira cannot see, and writes approved tasks back.</p>
        <div className="card mt-6 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-surface-2 text-xs text-ink-2">
              <tr>
                <th scope="col" className="w-[18%] px-5 py-2.5 font-medium">
                  <span className="sr-only">Compared on</span>
                </th>
                <th scope="col" className="w-[30%] px-5 py-2.5 font-medium">
                  Jira or Azure DevOps
                </th>
                <th scope="col" className="px-5 py-2.5 font-medium text-accent-ink">
                  PodPilot
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {[
                ["Sees", "Tickets, in one tool", "Tickets, code reviews, staffing, skills, leave, timesheets and client meetings, joined every morning"],
                ["Forecast", "One project's velocity", "A landing range (P50 to P85) per milestone with its confidence, across a PD's whole portfolio"],
                ["People", "An assignee field", "Load across every project, focus lost to switching, and who could help and from when"],
                ["Client requests", "Typed in by hand", "Meeting notes become estimated, assigned tickets once the lead approves"],
                ["Status", "Whatever someone set", "Red, Amber or Green from 8 fixed rules, with the values that fired"],
                ["Checks itself", "No", "An Evidence Critic rejects any claim the records do not support"],
                ["Across PDs", "No", "Finds free people on other PDs' projects and asks their PD"],
              ].map(([row, jira, pp]) => (
                <tr key={row} className="align-top">
                  <th scope="row" className="px-5 py-3 font-medium text-ink">
                    {row}
                  </th>
                  <td className="px-5 py-3 text-ink-2">{jira}</td>
                  <td className="px-5 py-3 text-ink">{pp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Integrations: MCP servers, so new tools plug in without changing the agents. */}
      <section id="integrations" aria-labelledby="integrations-title" className="scroll-mt-6">
        <h2 id="integrations-title" className="text-2xl font-semibold tracking-tight text-ink">
          Plugs into the tools you already use
        </h2>
        <p className="mt-2 max-w-3xl text-pretty text-ink-2">
          Every system sits behind an MCP server. The agents call tools such as &quot;search issues&quot; or &quot;list reviews&quot;, not a vendor, so adding a tool means adding one
          server. The agents, the checks and the forecast stay the same.
        </p>
        <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_2fr] [&>*]:min-w-0">
          <div className="card p-5">
            <div className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-good" aria-hidden="true" />
              <h3 className="font-semibold text-ink">Connected in this demo</h3>
            </div>
            <ul className="mt-3 space-y-2.5 text-sm">
              {[
                ["Jira Cloud", "Reads issues; writes approved tasks"],
                ["GitHub", "Pull requests and code reviews"],
                ["MongoDB Atlas", "Records, runs and visitor sessions"],
                ["SSI LiteLLM gateway", "Claude models for every AI agent"],
              ].map(([n, d]) => (
                <li key={n} className="flex items-start gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface">
                    <ToolLogo name={n} size={20} />
                  </span>
                  <span>
                    <span className="block font-medium text-ink">{n}</span>
                    <span className="block text-xs text-ink-2">{d}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="card p-5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="size-2 rounded-full bg-accent" aria-hidden="true" />
              <h3 className="font-semibold text-ink">Plug in through MCP</h3>
              <span className="text-xs text-ink-2">Same tool contract, one adapter each</span>
            </div>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {(
                [
                  ["Project tracking", ["Azure DevOps", "GitLab", "Linear", "Asana", "Trello", "ClickUp", "Monday.com"]],
                  ["Client communication", ["Slack", "Microsoft Teams", "Outlook", "Gmail"]],
                  ["People and leave", ["BambooHR", "Workday", "Google Calendar"]],
                  ["Timesheets", ["Tempo", "Harvest", "Clockify"]],
                ] as [string, string[]][]
              ).map(([group, tools]) => (
                <div key={group}>
                  <div className="text-xs font-medium text-ink-2">{group}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {tools.map((t) => (
                      <span key={t} className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1.5 text-xs text-ink">
                        <ToolLogo name={t} size={16} />
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Where the benefit comes from: each benefit tied to the mechanism behind it. */}
      <section>
        <h2 className="text-2xl font-semibold tracking-tight text-ink">Where the benefit comes from</h2>
        <p className="mt-2 max-w-2xl text-ink-2">Each benefit traces back to something the product does, with an example you can open.</p>
        <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {benefits.map((x) => (
            <Link key={x.title} href={x.href} className="card group flex flex-col p-5 transition hover:border-accent">
              <h3 className="font-semibold text-ink group-hover:text-accent-ink">{x.title}</h3>
              <div className="my-4">{x.visual}</div>
              <p className="text-sm text-ink">{x.example}</p>
              <p className="mt-1.5 text-xs text-ink-2">{x.from}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* Trust statement and a clearly labelled estimate of time saved. */}
      <section className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <div className="card p-5">
          <h2 className="text-lg font-semibold tracking-tight text-ink">Trust statement</h2>
          <ul className="mt-3 space-y-2.5 text-sm">
            {[
              ["Not a scorecard of people.", "No performance scores or rankings. Load and blockers are shown so work can be rebalanced, never to rate anyone."],
              ["Interviews are about work, not people.", "The Chaser only asks about items that are stuck or overdue."],
              ["Nothing is hidden from the person.", "Each person's page shows exactly what the agents recorded about them."],
              ["Not on autopilot.", "Agents recommend; a PD or lead approves every write. Lending a person needs the other PD's OK."],
              ["No money involved.", "Risk is measured in days late, blocked work and effort hours."],
              ["Fictional data only.", "Every person, client and project in this demo is made up."],
            ].map(([t, d]) => (
              <li key={t} className="flex gap-2">
                <span className="mt-0.5 text-good-ink" aria-hidden>
                  ✓
                </span>
                <span className="text-pretty text-ink-2">
                  <strong className="font-medium text-ink">{t}</strong> {d}
                </span>
              </li>
            ))}
          </ul>
          <Link href="/people/eng-usman" className="mt-3 inline-block text-xs font-medium text-accent-ink hover:underline">
            See what was recorded about Usman
          </Link>
        </div>
        <div id="time-saved" className="card scroll-mt-6 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight text-ink">Time saved per PD</h2>
            <span className="rounded-full bg-warn/15 px-2 py-0.5 text-[11px] font-medium text-warn-ink">Estimate, not measured</span>
          </div>
          <p className="mt-1 text-sm text-ink-2">
            About <strong className="text-ink">{fmtMinutes(savedTotal)}</strong> a week for a PD with {pdProjects} projects, from the assumptions below (minutes a week, by hand, then with
            PodPilot).
          </p>
          <ul className="mt-4 space-y-3">
            {timeRows.map((r) => (
              <li key={r.task} className="text-xs">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <span className="text-ink">{r.task}</span>
                  <span className="tabular text-ink-2">
                    {r.before} → {r.after} min · <strong className="text-good-ink">saves {r.before - r.after}</strong>
                  </span>
                </div>
                <div className="mt-1 space-y-0.5" aria-hidden>
                  <div className="h-1.5 rounded-full bg-axis/50" style={{ width: `${(r.before / maxBefore) * 100}%` }} />
                  <div className="h-1.5 rounded-full bg-good" style={{ width: `${Math.max(2, (r.after / maxBefore) * 100)}%` }} />
                </div>
                <div className="mt-0.5 text-ink-2">{r.assumption}</div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Where it goes next. */}
      <section aria-labelledby="next-title">
        <h2 id="next-title" className="text-2xl font-semibold tracking-tight text-ink">
          What comes next
        </h2>
        <p className="mt-2 max-w-2xl text-ink-2">The same agents and checks, in more places.</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ["The brief in Slack and Teams", "The morning brief, and its approve buttons, where people already work."],
            ["More connectors", "Azure DevOps, GitLab and Linear adapters on the same MCP contract."],
            ["A portfolio view", "Every PD's risks on one page for a head of delivery, ranked by days late."],
            ["Real-time alerts", "When a ticket or pull request changes, re-run only the agents it affects."],
            ["Learning from outcomes", "Compare forecasts with real landing dates and tune confidence per team."],
            ["Async stand-ups", "The Chaser checks in through chat and feeds the answers into the brief."],
          ].map(([t, d]) => (
            <div key={t} className="card p-5">
              <span className="rounded-full bg-accent-wash px-2 py-0.5 text-[11px] font-medium text-accent-ink">Next</span>
              <h3 className="mt-2.5 font-semibold text-ink">{t}</h3>
              <p className="mt-1 text-sm text-pretty text-ink-2">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Pick a view. */}
      <section id="dashboards" className="scroll-mt-6">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">Open a dashboard</h2>
        <p className="mt-2 max-w-2xl text-ink-2">Each PD&apos;s projects show a different kind of problem. Team leads see their own project&apos;s team.</p>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {pds.map((r) => (
            <Link key={r.pd.id} href={`/pd/${r.pd.id}`} className="card group p-5 transition hover:border-accent">
              <div className="flex items-center gap-3">
                <Avatar name={r.pd.name} size={40} />
                <div>
                  <div className="font-semibold text-ink group-hover:text-accent-ink">{r.pd.name}</div>
                  <div className="text-xs text-ink-2">Project Director · {r.health.length} projects</div>
                </div>
              </div>
              <ul className="mt-4 space-y-2">
                {r.health.map((h) => (
                  <li key={h.project.id} className="flex items-center justify-between text-sm">
                    <span className="text-ink">{h.project.name}</span>
                    <StatusPill status={h.computedStatus} />
                  </li>
                ))}
              </ul>
              <div className="mt-4 border-t border-line pt-3 text-xs text-ink-2">
                {r.lateProjects ? `${r.lateProjects} late · ${nDays(r.daysLate)} late in total` : "Everything on time"}
              </div>
            </Link>
          ))}
        </div>

        <h3 className="mt-8 text-[15px] font-semibold text-ink">Team leads</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {leads.map(({ lead, project }) => {
            const h = projectHealth(project.id);
            return (
              <Link key={lead.id} href={`/lead/${lead.id}`} className="card group flex items-center gap-3 p-3 transition hover:border-accent">
                <Avatar name={lead.name} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink group-hover:text-accent-ink">{lead.name}</span>
                  <span className="block text-xs text-ink-2">
                    {project.name} lead · {first(project.pdId)}
                  </span>
                </span>
                <StatusPill status={h.computedStatus} />
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
