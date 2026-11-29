import Link from "next/link";
import { RequestHelpButton } from "@/components/Escalations";
import { Avatar, StatusPill } from "@/components/kit";
import type { Approval } from "@/lib/view";
import type { PlannedAction, RunResult } from "@/lib/agents/orchestrator";
import { company } from "@/lib/data/seed";
import type { StoredRun } from "@/lib/data/store";
import { projectHealth } from "@/lib/metrics";
import { nDays } from "@/lib/dates";

const timeFmt = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });

/** Pick an icon for a risk signal from its wording. */
function signalIcon(s: string) {
  if (/slip|late|date/.test(s)) return "◷";
  if (/%/.test(s)) return "▲";
  if (/bug/.test(s)) return "✖";
  if (/dependenc|blocked/.test(s)) return "⛔";
  if (/reported/.test(s)) return "◐";
  if (/review/.test(s)) return "⏳";
  if (/effort/.test(s)) return "⧗";
  return "•";
}

function RiskTile({ risk, color }: { risk: RunResult["risks"][number]; color: string }) {
  const href = `/pd/${projectHealth(risk.projectId).project.pdId}/projects/${risk.projectId}`;
  const h = projectHealth(risk.projectId);
  const [, rest = risk.headline] = risk.headline.split(/:\s(.+)/);
  const signals = rest.replace(/\s*\(\d+ signals? from \d+ agents?\)\s*$/, "").split(" · ");
  const slip = Math.max(0, h.active.slipDays);
  return (
    <Link href={href} className="block rounded-xl border border-line p-4 transition hover:border-accent">
      <div className="flex items-center gap-2">
        <span className="size-2.5 rounded-full" style={{ background: color }} />
        <span className="font-semibold text-ink">{h.project.name}</span>
        <span className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-semibold ${risk.severity === "critical" || risk.severity === "high" ? "bg-crit/10 text-crit-ink" : "bg-warn/15 text-warn-ink"}`}>
          {risk.severity}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <div className="text-[11px] text-ink-2">Status (from rules)</div>
          <div className="mt-1">
            <StatusPill status={h.computedStatus} />
          </div>
        </div>
        <div>
          <div className="text-[11px] text-ink-2">Days late</div>
          <div className="tabular text-xl font-semibold text-ink">{slip}</div>
          <div className="mt-1 h-1.5 rounded-full bg-surface-2">
            <div className="h-1.5 rounded-full bg-crit" style={{ width: `${Math.min(100, (slip / 14) * 100)}%` }} />
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {signals.map((s) => (
          <span key={s} className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-ink">
            <span aria-hidden="true" className="text-crit-ink">
              {signalIcon(s)}
            </span>
            {s}
          </span>
        ))}
      </div>
    </Link>
  );
}

export type Approvals = Record<string, Approval>;

function ActionStep({ a, n, approvals, names }: { a: PlannedAction; n: number; approvals: Approvals; names: Record<string, string> }) {
  const owner = company.people.find((p) => p.id === a.ownerId);
  const approved = a.approverPdId ? approvals[a.projectId] : undefined;
  const pdId = company.projects.find((p) => p.id === a.projectId)?.pdId ?? "";
  const projectHref = `/pd/${company.projects.find((p) => p.id === a.projectId)?.pdId}/projects/${a.projectId}`;
  const w = a.whatIf?.target;
  const max = Math.max(1, w?.before.slipDays ?? 1);
  return (
    <li className="grid grid-cols-[28px_1fr] gap-3">
      <span className="flex size-7 items-center justify-center rounded-full bg-accent text-xs font-semibold text-white">{n}</span>
      <div className="min-w-0 pb-1">
        <Link href={projectHref} className={`text-sm hover:text-accent-ink ${approved ? "text-ink-2 line-through" : "text-ink"}`}>
          {a.title.replace(/:.*$/, "")}
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-ink-2">
          {owner && (
            <Link href={`/people/${owner.id}`} className="flex items-center gap-1 hover:text-ink">
              <Avatar name={owner.name} size={18} /> {owner.name}
            </Link>
          )}
          {approved ? (
            <span className="rounded-full bg-good/10 px-2 py-0.5 font-semibold text-good-ink">
              ✓ Approved by {approved.approverName ?? "the lending PD"} ·{" "}
              {approved.ticketUrl ? (
                <a href={approved.ticketUrl} target="_blank" rel="noreferrer" className="underline">
                  Jira {approved.ticketKey}
                </a>
              ) : (
                approved.ticketKey
              )}
            </span>
          ) : (
            a.approverPdId && (
              <>
                <span className="rounded-full bg-warn/15 px-2 py-0.5 font-semibold text-warn-ink">Needs {names[a.approverPdId]?.split(" ")[0]}&apos;s OK</span>
                <RequestHelpButton projectId={a.projectId} pdId={pdId} names={names} label={`Send request to ${names[a.approverPdId]?.split(" ")[0]}`} />
              </>
            )
          )}
        </div>
        {w && (
          <div className="mt-2 grid max-w-sm grid-cols-[56px_1fr_84px] items-center gap-x-2 gap-y-1 text-[11px]">
            <span className="text-ink-2">Before</span>
            <span className="h-2 rounded-full bg-crit" style={{ width: `${(Math.max(0, w.before.slipDays) / max) * 100}%` }} />
            <span className="tabular text-ink">
              {nDays(w.before.slipDays)} late
            </span>
            <span className="text-ink-2">After</span>
            <span className="h-2 rounded-full bg-good" style={{ width: `${Math.max(4, (Math.max(0, w.after.slipDays) / max) * 100)}%` }} />
            <span className="tabular font-semibold text-good-ink">
              {w.after.slipDays > 0 ? `${nDays(w.after.slipDays)} late` : "on time"}
            </span>
          </div>
        )}
      </div>
    </li>
  );
}

/** How much the agents did, as a funnel: raw tool calls narrowing to verified findings and actions. */
function Funnel({ run }: { run: StoredRun }) {
  const steps = [
    { label: "Tool calls", v: run.stats.toolCalls, color: "var(--lv1)" },
    { label: "Findings", v: run.findings + run.rejected, color: "var(--lv2)" },
    { label: "Verified", v: run.findings, color: "var(--lv3)" },
    { label: "Risks", v: run.risks, color: "var(--lv4)" },
    { label: "Actions", v: run.actions, color: "var(--lv5)" },
  ];
  const max = Math.max(1, ...steps.map((s) => s.v));
  return (
    <div className="rounded-xl bg-surface-2 px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-ink-2">What the agents did</span>
        <span className="text-[11px] text-ink-2">
          {run.rejected} claim{run.rejected === 1 ? "" : "s"} rejected by the Evidence Critic · {(run.stats.durationMs / 1000).toFixed(1)}s
        </span>
      </div>
      <ol className="mt-2 grid grid-cols-5 gap-2" aria-label="Agent run, step by step">
        {steps.map((s) => (
          <li key={s.label} className="min-w-0">
            <div className="tabular text-base font-semibold text-ink">{s.v}</div>
            <div className="truncate text-[11px] text-ink-2">{s.label}</div>
            <div className="mt-1 h-1.5 rounded-full bg-surface">
              <div className="h-1.5 rounded-full" style={{ width: `${Math.max(6, (s.v / max) * 100)}%`, background: s.color }} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Today's brief from the agent team: the 08:00 scheduled run, or a newer on-demand run. */
export function LatestBrief({
  run,
  agentsHref,
  colorOf,
  approvals = {},
  names,
}: {
  run: StoredRun | null;
  agentsHref: string;
  colorOf: (projectId: string) => string;
  approvals?: Approvals;
  names: Record<string, string>;
}) {
  const result = run?.result as RunResult | undefined;
  const changedSince = Object.entries(approvals).filter(() => run !== null);
  return (
    <section data-guide="brief" className="card min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-[linear-gradient(90deg,var(--accent-wash),transparent)] px-5 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-white" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1M12 8a4 4 0 100 8 4 4 0 000-8z" />
            </svg>
          </span>
          <div>
            <h2 className="text-[15px] font-semibold text-ink">Today&apos;s brief from the agent team</h2>
            <p className="text-xs text-ink-2">
              {run ? `${run.trigger === "scheduled" ? "Scheduled run" : "Run on demand"} · ${timeFmt(run.at)} PKT · ${run.mode === "live" ? "live model" : "simulated"}` : "No run yet"} · runs
              automatically every day at 08:00 PKT
            </p>
          </div>
        </div>
        <Link href={agentsHref} className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink shadow-xs hover:bg-surface-2">
          {run ? "Run again / replay" : "Run now"}
        </Link>
      </div>

      {!run || !result ? (
        <p className="p-5 text-sm text-ink-2">The first scheduled run happens at 08:00 PKT. Run the agent team now to get today&apos;s brief.</p>
      ) : (
        <div className="space-y-5 p-5">
          {changedSince.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-accent-wash px-4 py-3 text-sm text-accent-ink">
              <span>
                Approved loans: {changedSince.map(([pid, a]) => `${a.personName ?? "staffing"} for ${company.projects.find((p) => p.id === pid)?.name}`).join(", ")}. Your numbers below already include it.
              </span>
              <Link href={`${agentsHref}${agentsHref.includes("?") ? "&" : "?"}run=1`} className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white">
                Re-plan with the agents
              </Link>
            </div>
          )}
          <p className="text-[15px] font-medium text-pretty text-ink">{run.brief[0]}</p>
          <Funnel run={run} />
          <div>
            <div className="space-y-5">
              {result.risks.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold text-ink-2">Top risks</h3>
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {result.risks.slice(0, 4).map((r) => (
                      <RiskTile key={r.id} risk={r} color={colorOf(r.projectId)} />
                    ))}
                  </div>
                </div>
              )}
              {result.actions.length > 0 && (
                <div>
                  <h3 className="mb-3 text-xs font-semibold text-ink-2">Recommended next steps</h3>
                  <ol className="space-y-3">
                    {result.actions.slice(0, 5).map((a, i) => (
                      <ActionStep key={a.id} a={a} n={i + 1} approvals={approvals} names={names} />
                    ))}
                  </ol>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
