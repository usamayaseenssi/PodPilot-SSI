# PodPilot: AI chief of staff for delivery (concept prototype)

PodPilot is a multi-agent system for delivery management.
- **PDs** track every milestone against plan and escalate with evidence in one click.
- **AVPs** see all their PDs at once, catch projects reported Green that are really Red, and approve cross-PD staffing from an escalation inbox.

> **Concept prototype** for the SSI Agent-A-Thon 2026 idea. All data belongs to a fictional company (Aurora Tech Partners).
> Without LiteLLM credentials, the agents run in **simulated mode**: the same agents call the same tools, but with deterministic logic instead of a model. The UI labels this mode.

## Run it

```bash
npm install
npm run check:seed      # asserts every demo figure (48% vs 70%, 6-day slip, $52K, 140%, …)
npm run brief           # runs the agent team in the terminal (AVP view)
npm run brief -- PD pd-daniel
npm run dev             # http://localhost:3000
```

For live agents, copy `.env.example` to `.env.local` and fill in the values from the organizers. The key is only read by server code, and `.env*` is git-ignored.

```
LITELLM_BASE_URL=...   # ends in /v1
LITELLM_API_KEY=sk-...
LITELLM_MODEL=...
```

## Agent orchestration

```
Orchestrator (scope: AVP or PD)
  ├─ Delivery Analyst ─────────┐
  ├─ Engineering Analyst       │
  ├─ Capacity Analyst          ├─ in parallel (Promise.all), each calling MCP-shaped tools
  ├─ Commitments Analyst       │
  ├─ Finance & Contracts       │
  └─ Status Auditor ───────────┘
        ↓ typed findings with evidence ids
  Evidence Critic ⇄ analyst re-check (≤ 2 rounds)   ← rejects missing records / numbers that don't re-compute
        ↓
  Risk Correlator → Action Planner (what-if staffing) → Brief Writer (role-specific, cited)
```

- **Numbers come from code** (`src/lib/metrics.ts`); agents reason about them and never generate them.
- **The Critic is deterministic.** It checks every evidence id against the source records and re-computes every metric.
- **Live mode:** the analysts use native tool calling through LiteLLM, with a bounded loop per agent. The Brief Writer is a model call.
- **Simulated mode:** one analyst emits a deliberately unsupported claim, so the critic loop is visible.

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Mode (live/simulated) and tool servers; never returns secrets |
| GET | `/api/portfolio?role=AVP&id=avp-hina` | Computed roll-up for the viewer's scope |
| GET | `/api/run?role=PD&id=pd-daniel` | Runs the agent team, streaming each step over Server-Sent Events |
| GET | `/api/mcp/{server}` | Lists the tools on one server |
| POST | `/api/mcp/{server}?role=&id=` | JSON-RPC 2.0 `tools/list` and `tools/call` (MCP-shaped, read-only, scope-checked) |
| POST | `/api/escalations` | PD escalation: returns the evidence bundle and what-if options |
| POST | `/api/escalations/approve` | AVP approval: creates a Jira issue and drafts messages through the write tools |

Tool servers: `jira`, `github`, `people`, `comms`, `finance`, `contracts`, `metrics` (`src/lib/tools/registry.ts`). Each tool has a name, a description and a JSON schema. Replacing a server with a real Jira or GitHub MCP server keeps the same contracts.

## Pages

- `/`: landing page with the choice of role
- `/avp/avp-hina`: the AVP view, "My PDs"
- `/pd/pd-daniel`: the PD view, "My Projects"
- `/how-it-works`: architecture, API reference and hackathon rules checklist

Add `?run=1` to an AVP or PD page to start the agent team on load.

## Hackathon rules covered

- Multi-agent: 11 agents, using pipeline, parallel and critic-loop orchestration.
- Every agent step is visible in the War Room.
- Made-up data only.
- LiteLLM is called through the `openai` library from server code only.
- Stateless API that works on Vercel (escalations are kept in the browser).
- Agent runs are rate-limited, and tool loops and critic rounds are capped.
