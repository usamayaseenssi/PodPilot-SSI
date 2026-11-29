// The first page: what problem PodPilot solves, how, and where the benefit comes from, so anyone who
// opens a dashboard afterwards knows why each panel is there. Every example is computed from the
// demo company's records, so the page never drifts from what the dashboards show.
import Link from "next/link";
import { Avatar, StatusPill } from "@/components/kit";
import { fmtDate } from "@/components/ui";
import { analysts } from "@/lib/agents/analysts";
import { company } from "@/lib/data/seed";
import { latestEval } from "@/lib/data/store";
import { projectIssues } from "@/lib/issues";
import { teamLeads } from "@/lib/lead";
import { allocationPct, idleCapacity, pdRollup, projectHealth, whatIfAddPerson } from "@/lib/metrics";
import { servers } from "@/lib/tools/registry";
import { ensureView } from "@/lib/view";
import fileResults from "../../eval/results.json";
import { nDays } from "@/lib/dates";

const nameOf = (id: string) => company.people.find((p) => p.id === id)?.name ?? id;
const first = (id: string) => nameOf(id).split(" ")[0];

export default async function Home() {
  await ensureView();
  const pds = company.people.filter((p) => p.role === "PD").map((p) => pdRollup(p.id));
  const leads = teamLeads();
  const ev = ((await latestEval()) ?? fileResults) as { recall: number; precision: number; companies: number };

  // Live examples from the demo data (they change if the data changes).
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
      title: "Status is self-reported, so it is late and optimistic",
      text: "Weekly reports are written by hand from memory. A project can be reported Green while the records already say Red.",
      example: `Nova was reported ${nova.reportedStatus}; the data says ${nova.computedStatus}, with ${nova.overdueDepIds.length} client dependencies overdue.`,
    },
    {
      title: "The signals are spread over five systems",
      text: "Progress is in Jira, code in GitHub, bookings in a staffing sheet, hours in timesheets, promises in meetings and email. Nobody joins them up every day.",
      example: phoenixPromise ? `Phoenix: ${phoenixPromise.title.charAt(0).toLowerCase()}${phoenixPromise.title.slice(1)}.` :"A promise made in a client call with no matching work in Jira.",
    },
    {
      title: "Overload is invisible until someone burns out",
      text: "Each project sees only its own share of a person, so a person on three projects looks fine to each of them.",
      example: `Usman is booked at ${usman}% across ${usmanProjects} projects.`,
    },
    {
      title: "What people know never reaches a system",
      text: "Blockers and plans live in people's heads until a stand-up happens to ask the right question.",
      example: hiddenLeave ? `Imran plans leave from ${fmtDate(hiddenLeave.from)}; it is not in HR yet, and his Kite task is stuck.` : "An engineer blocked on client access who has not raised it.",
    },
    {
      title: "Help exists, but nobody can see it",
      text: "Free capacity on one PD's projects could rescue another PD's late milestone, but nobody sees both sides.",
      example:
        sana && sanaMove
          ? `Sana is ${sana.freePct}% free on Orion while Atlas is ${nDays(atlas.active.slipDays)} late. With her, Atlas is forecast ${sanaMove.target.after.slipDays <= 0 ? "on time" : `${nDays(sanaMove.target.after.slipDays)} late`}.`
          : "Idle QA time on one project while another misses its date.",
    },
  ];

  const steps = [
    { t: "Read", d: `Every morning at 08:00 (and on demand) the agents read ${servers.length} tool servers: Jira, GitHub, people and leave, client comms, effort hours and computed metrics.` },
    { t: "Analyse", d: `${analysts.length} analyst agents work in parallel, each on one angle: schedule, code review, capacity, client promises, effort, reported status. A Chaser agent interviews the owners of stuck work.` },
    { t: "Check", d: "An Evidence Critic rejects any claim whose records do not exist or whose numbers do not re-compute from the data. Rejected claims go back for a fix or are dropped." },
    { t: "Act", d: "You get a short brief with the top risks, why each one happened, and fixes already tested against the forecast. Approving a fix creates a real Jira task; borrowing a person sends a request to the other PD." },
  ];

  const benefits = [
    ["See a slip while there is still time", "The forecast uses measured pace against remaining work, not the last report.", `Atlas: ${nDays(atlas.active.slipDays)} late with ${atlas.active.daysToDue} days left to act.`],
    ["No more chasing updates for the weekly report", "The brief is assembled from the systems at 08:00; the status report is drafted from the same data.", "Status reports page drafts each client report for you to edit."],
    ["Fixes you can trust before you commit", "Every recovery option is re-run through the same forecast: days saved, and what happens to the project the person comes from.", sanaMove ? `Borrowing Sana: ${atlas.active.slipDays} → ${nDays(Math.max(0, sanaMove.target.after.slipDays))} late; Orion keeps its plan.` : ""],
    ["Statuses anyone can check by hand", "Red, Amber and Green come from 8 fixed rules on the records, shown on every project. No model decides a status.", "Each project page lists the rules and which ones fired."],
    ["Claims backed by evidence", "Every finding cites the Jira issues, pull requests, people or notes behind it, and the Critic checks them.", `On ${ev.companies} random test companies: ${ev.recall}% of planted problems found, ${ev.precision}% of reports correct.`],
    ["Leads see their team, not a report about it", "The team lead view shows stuck work, the review queue, load and leave for one project.", "Built from the same data the PD sees, so lead and PD talk about the same facts."],
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-14 pb-10">
      {/* Hero: the moment the product exists for. */}
      <section className="grid gap-8 pt-2 lg:grid-cols-[1.25fr_1fr] lg:items-center">
        <div>
          <p className="text-sm font-medium text-accent-ink">PodPilot · for Project Directors and team leads</p>
          <h1 className="mt-3 text-[34px] leading-[1.1] font-semibold tracking-tight text-balance text-ink sm:text-[44px]">
            Know which projects will land late, why, and which fix works, before anyone has to ask.
          </h1>
          <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-pretty text-ink-2">
            A team of AI agents reads your delivery systems every morning, checks each other&apos;s evidence, and hands you a short brief: what is at risk, the cause, and a
            fix already tested against the forecast.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href="#dashboards" className="rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:opacity-90">
              Open a dashboard
            </a>
            <a href="#problem" className="rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink shadow-xs hover:bg-surface-2">
              Why it exists
            </a>
          </div>
        </div>

        <figure className="card p-5" aria-label="Example: reported status against the data">
          <figcaption className="text-xs text-ink-2">
            Nova · {nova.project.client} · last week&apos;s status report against today&apos;s records
          </figcaption>
          <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div className="rounded-lg bg-surface-2 p-3 text-center">
              <div className="text-[11px] text-ink-2">Reported</div>
              <div className="mt-1.5 flex justify-center">
                <StatusPill status={nova.reportedStatus} />
              </div>
            </div>
            <span className="text-ink-2" aria-hidden="true">
              →
            </span>
            <div className="rounded-lg bg-crit/10 p-3 text-center">
              <div className="text-[11px] text-ink-2">The data says</div>
              <div className="mt-1.5 flex justify-center">
                <StatusPill status={nova.computedStatus} />
              </div>
            </div>
          </div>
          <ul className="mt-4 space-y-1.5 text-sm">
            {nova.statusChecks
              .filter((c) => c.hit)
              .slice(0, 3)
              .map((c) => (
                <li key={c.rule} className="flex gap-2">
                  <span className={`mt-1.5 size-1.5 shrink-0 rounded-full ${c.level === "Red" ? "bg-crit" : "bg-warn"}`} aria-hidden="true" />
                  <span className="text-ink">
                    {c.rule} <span className="text-ink-2">({c.actual})</span>
                  </span>
                </li>
              ))}
          </ul>
          <Link href={`/pd/${nova.project.pdId}/projects/nova#status-rules`} className="mt-4 inline-block text-xs font-medium text-accent-ink hover:underline">
            See every rule for Nova
          </Link>
        </figure>
      </section>

      {/* The problem, each with a real example from the demo company. */}
      <section id="problem" className="scroll-mt-6">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">The problem</h2>
        <p className="mt-2 max-w-2xl text-ink-2">
          Delivery problems are rarely a surprise in the data. They are a surprise to the people who need to act, because nobody reads all the data every day. In the demo
          company ({company.projects.length} projects, {company.people.length} people) today:
        </p>
        <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {problems.map((p) => (
            <article key={p.title} className="card flex flex-col p-5">
              <h3 className="font-semibold text-ink">{p.title}</h3>
              <p className="mt-1.5 text-sm text-ink-2">{p.text}</p>
              <div className="mt-auto pt-4">
                <p className="border-l-2 border-crit pl-3 text-sm text-ink">{p.example}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* How it works: a real sequence, so numbered. */}
      <section>
        <h2 className="text-2xl font-semibold tracking-tight text-ink">How PodPilot solves it</h2>
        <p className="mt-2 max-w-2xl text-ink-2">Four steps, every morning. Nothing is sent or changed without a person approving it.</p>
        <ol className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.t} className="card p-5">
              <span className="flex size-8 items-center justify-center rounded-full bg-accent text-sm font-semibold text-white">{i + 1}</span>
              <h3 className="mt-3 font-semibold text-ink">{s.t}</h3>
              <p className="mt-1.5 text-sm text-ink-2">{s.d}</p>
            </li>
          ))}
        </ol>
        <Link href="/proof" className="mt-3 inline-block text-sm font-medium text-accent-ink hover:underline">
          See the agent graph and how accuracy is measured
        </Link>
      </section>

      {/* Where the benefit comes from: each benefit tied to the mechanism behind it. */}
      <section>
        <h2 className="text-2xl font-semibold tracking-tight text-ink">Where the benefit comes from</h2>
        <p className="mt-2 max-w-2xl text-ink-2">Each benefit traces back to something the product does, with an example you can open.</p>
        <div className="card mt-6 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-surface-2 text-xs text-ink-2">
              <tr>
                <th className="w-[26%] px-5 py-2.5 font-medium">Benefit</th>
                <th className="w-[40%] px-5 py-2.5 font-medium">Comes from</th>
                <th className="px-5 py-2.5 font-medium">In the demo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {benefits.map(([b, from, ex]) => (
                <tr key={b} className="align-top">
                  <td className="px-5 py-3 font-medium text-ink">{b}</td>
                  <td className="px-5 py-3 text-ink-2">{from}</td>
                  <td className="px-5 py-3 text-ink">{ex}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          {[
            ["Not a scorecard of people", "It shows load and blockers so work can be rebalanced, never a rating of anyone."],
            ["No money involved", "Risk is measured in days late, blocked work and effort hours, all visible in the records."],
            ["Not on autopilot", "Agents recommend; a PD or lead approves. Lending a person needs the other PD's OK."],
          ].map(([t, d]) => (
            <div key={t} className="rounded-lg border border-line p-4">
              <div className="font-medium text-ink">{t}</div>
              <div className="mt-1 text-ink-2">{d}</div>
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
