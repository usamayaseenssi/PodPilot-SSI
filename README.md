# PodPilot

**Know which projects will land late, why, and which fix works, before anyone has to ask.**

PodPilot is a multi-agent delivery assistant for Project Directors (PDs) and team leads. Every
morning a team of agents reads Jira, GitHub, staffing, timesheets and client communications,
checks each other's evidence, and hands each PD a short, cited brief: what is at risk, the cause,
and a fix already tested against the forecast. Client meeting notes become planned, estimated and
assigned Jira tickets once a team lead approves them.

Built for the SSI Agent-A-Thon 2026. All people, clients and projects belong to a fictional company,
Aurora Tech Partners (7 projects, 52 people, 3 PDs), with a fixed demo date of 23 Nov 2026.

![PD overview](docs/screenshots/pd-overview.png)

**New here?** Press **Start here** on the landing page: a 7-step guided demo that opens each page,
highlights what matters and does the action for you (replay the morning run, draft tickets from a
client note, approve a loan between PDs). It uses saved runs and sample data, so it never waits on
a model. **Reset my demo**, at the top of every page, clears only your own changes.

## For judges

**Live app:** https://podpilot-ssi.vercel.app · press **Start here** for the 3-minute guided demo.

[![PodPilot video tour](public/demo/podpilot-tour.jpg)](https://podpilot-ssi.vercel.app/demo/podpilot-tour.mp4)

**Video tour (2 min, every feature explained):** [watch it](https://podpilot-ssi.vercel.app/demo/podpilot-tour.mp4).

**22-second overview:** [watch it](https://podpilot-ssi.vercel.app/demo/podpilot-overview.mp4) (with sound).

**Demo video (3 min):** [watch it](https://podpilot-ssi.vercel.app/demo/podpilot-demo.mp4) or open [`public/demo/podpilot-demo.mp4`](public/demo/podpilot-demo.mp4) here on GitHub.

Two workflows, one agent team:

- **Every morning: the delivery brief.** An Orchestrator sends six analyst agents to read Jira, GitHub,
  staffing, timesheets and client notes through MCP tools. A Chaser interviews the owners of stuck work.
  An Evidence Critic re-checks every claim and sends weak ones back to their analyst. A Risk Correlator
  and Action Planner test fixes on a Monte Carlo forecast, and a Brief Writer delivers a cited brief.
- **After a client meeting: notes to Jira tickets.** The Decision Extractor reads the notes, the Impact
  Analyst prices each request in days, the Planner breaks it into estimated sub-tasks, and the
  Assignment agent picks people. The team lead approves, and real Jira tickets are created.

Agents hand work to each other with structured, A2A-style handoff messages (from, to, intent, evidence,
state), and the War Room shows each one as it happens, including the Critic sending work back.

| Criterion | Where to see it |
|---|---|
| Completeness and multi-agent orchestration | **War Room** (Agents in the sidebar): every step, tool call and handoff, live or replayed; the agent office on the landing page; [agent graph](#daily-brief-the-langgraph-agent-graph) |
| Technical execution | Numbers come from code, not the model; replies validated with a rule-based fallback; key only in environment variables; `npm test` (see [Checks](#checks)) |
| Creativity and uniqueness | Agents *interview* people to find blockers that are in no system, and every fix is tested against the forecast before it is suggested |
| Business value | Built for SSI's Project Directors and team leads; the landing page estimates the time saved per PD, with its assumptions |
| Presentation and live product | Start here guided demo, **Architecture** page with source-linked diagrams, works on phone and desktop |

Models run through the SSI LiteLLM gateway: `claude-haiku` for the analyst steps and
`claude-sonnet-5-5` for the brief. Jira links open a private demo site, so ticket details are shown in the app.

## What it does

| For | What they get |
|---|---|
| **Project Directors** | A daily brief with the top risks and owned fixes; status from 8 fixed rules instead of self-reporting; P50/P85 landing dates from a Monte Carlo forecast; a what-if simulator; lending people across PDs; client status reports drafted from the data |
| **Team leads** | Stuck work, review queue, load and leave for one project; an inbox of client requests that the agents break down, estimate and assign for the lead to approve |
| **Reviewers** | An [architecture page](#architecture) where every box links to the code behind it, and a Proof page with measured accuracy |

<table>
<tr>
<td><img src="docs/screenshots/project.png" alt="Project forecast"></td>
<td><img src="docs/screenshots/lead.png" alt="Team lead view"></td>
</tr>
<tr>
<td align="center">Project: forecast range, drift, scope and the rules behind its status</td>
<td align="center">Team lead: what needs you, progress, client requests</td>
</tr>
</table>

## Architecture

The diagrams below are exports of interactive pages, built from the code with
[Archify](https://github.com/tt-a1i/archify). In the running app, open **Architecture** in the sidebar
(`/architecture`); click any box there to see the files and lines it comes from on GitHub. The
specs and rebuild steps are in [`docs/architecture`](docs/architecture).

### System overview

![System overview](docs/architecture/system.png)

One rule runs through every layer: **the model reads and explains, code computes every number, a
person approves every write.** Pages and API routes load the records from MongoDB into a cached
snapshot; the MCP tools read that snapshot, scoped to the caller's projects. Jira writes go to a
separate demo project (PPD), never a client board.

### Daily brief: the LangGraph agent graph

![Daily brief agent graph](docs/architecture/brief-graph.png)

Six analysts run in one parallel step (schedule, code review, capacity, client promises, effort,
reported status). A Chaser interviews the owners of stuck work. The Evidence Critic is plain code: a
finding whose record ids do not exist, or whose numbers do not recompute, goes back to its analyst
once and is dropped if it still fails. Correlated risks become owned fixes, each tested with the
what-if forecast, then a role-specific brief. It runs at 08:00 PKT (Vercel Cron) and on demand from
the War Room, which streams every step.

### Client meeting to Jira

![Meeting to Jira workflow](docs/architecture/meeting-jira.png)

A PD pastes meeting notes. The Decision Extractor types each request (a quote must appear verbatim in
the notes, Jira keys must exist), the Impact Analyst prices it in days, and the card goes to the
project's lead. On accept, the Planner breaks it down with per-phase PERT estimates and the
Assignment agent picks a person, but only from candidates the code has already vetted against load,
leave and skill. Approval is refused while any sub-task has nobody.

### Lending a person between PDs

![Lending sequence](docs/architecture/lending.png)

Only moves that shorten the slip are offered, only idle time is lent, and only the PD who owns the
person's home project can approve. The approved move applies to that visitor's session, so every
forecast updates without changing anyone else's data.

## Trust and safety

- Numbers come from code (Monte Carlo, capacity, PERT, ranking); the model never generates them.
- Every model reply is validated with zod; an invalid reply falls back to a rule-based path, so a run always completes.
- Notes and emails are data, never instructions: quotes must exist verbatim and ids must exist in the records.
- Write tools run only after a person approves. Jira writes are idempotent and go to the PPD demo project.
- Each visitor gets their own session; approvals, cards and lending moves never change shared data.
- Rate limits on every route that can call a model, plus a daily token cap.
- Live agent runs queue: at most two at once across all visitors, so the model gateway's rate limit is never exceeded; others see their place in line while the last run replays.
- No money anywhere: risk is measured in days late, blocked work and effort hours.

## Accuracy

| Check | Result |
|---|---|
| Planted problems found on 10 random generated companies | **97.1%** recall, **100%** precision |
| Meeting-note typing on a labelled set | 10/10 (rules), 10/10 (model) |
| Forecast, capacity and estimate unit tests | 16/16 |

The Proof page in the app shows every miss and how each number is measured.

## Run it

Requires Node 20+.

```bash
npm install
npm run dev            # http://localhost:3000
```

With no `.env`, PodPilot runs on its built-in seed data with **simulated** agents: the same agents
call the same tools, with deterministic logic instead of a model, and the UI says so. To connect
everything, copy `.env.example` to `.env` and fill in what you have:

| Variables | Enables |
|---|---|
| `LITELLM_BASE_URL`, `LITELLM_API_KEY`, `LITELLM_MODEL` | Live agents through the hackathon gateway (or `GEMINI_API_KEY` / `GROQ_API_KEY` for development) |
| `MONGODB_URI`, `MONGODB_DB` | Persistent data and sessions (`npm run seed:mongo` loads the demo company) |
| `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN` | Real Jira tickets on approval (`npm run seed:jira`) |
| `GITHUB_API_TOKEN`, `GITHUB_OWNER` | Demo repositories with real pull requests (`npm run seed:github`) |
| `CRON_SECRET`, `DAILY_RUN_ENABLED` | The scheduled 08:00 run on Vercel (off unless `DAILY_RUN_ENABLED=true`) |
| `LIVE_RUN_CONCURRENCY` | Live agent runs allowed at once (default 2) |

Secrets are read only by server code and `.env*` is git-ignored.

## Checks

```bash
npm test               # everything below, no network needed
npm run check:seed     # the demo figures match the spec
npm run test:math      # forecast, capacity and estimate unit tests
npm run test:extractor # meeting-note typing accuracy (add --live with a model key)
npm run test:meetings  # client meeting to Jira, end to end through the real routes
npm run test:isolation # a visitor's scenario never changes shared data
npm run test:lending   # lending between PDs, end to end
npm run test:queue     # live-run queue: two at a time, first come first served
npm run eval           # accuracy on randomly generated companies
npm run lint && npm run build
```

## Project layout

```
src/app            pages (PD, lead, person, architecture, proof) and API routes
src/components     UI, charts, War Room, meeting inbox, report view
src/lib/agents     LangGraph orchestrator, analysts, critic, chaser, extractor, planner, assignment
src/lib/math       Monte Carlo forecast, capacity, PERT estimates, candidate ranking
src/lib/tools      MCP tool registry (jira, github, people, comms, effort, metrics)
src/lib/data       seed company, MongoDB store, session overlay
scripts            seeding, tests, evaluation, daily run
docs/architecture  diagram specs and exports
public/architecture interactive diagrams served at /architecture
```

## Stack

Next.js 15 (App Router), TypeScript, Tailwind, Recharts · LangGraph.js · an OpenAI-compatible model
router (LiteLLM, or Gemini and Groq in development) with per-model token budgets · MongoDB Atlas ·
Jira Cloud and GitHub REST APIs · Model Context Protocol over Streamable HTTP · Vercel Cron.
