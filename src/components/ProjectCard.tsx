import Link from "next/link";
import { RequestHelpButton } from "@/components/Escalations";
import { Avatar, Sparkline, StatusPill } from "@/components/kit";
import { fmtDate } from "@/components/ui";
import { canRequestHelp } from "@/lib/escalation";
import { burnupSpark } from "@/lib/charts";
import { company } from "@/lib/data/seed";
import type { ProjectHealth } from "@/lib/metrics";
import { nDays } from "@/lib/dates";

function Progress({ label, value, marker, markerLabel, color = "var(--accent)" }: { label: string; value: number; marker: number; markerLabel: string; color?: string }) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-xs">
        <span className="text-ink-2">{label}</span>
        <span className="tabular text-ink-2">
          <span className="font-semibold text-ink">{value}%</span> · {markerLabel} {marker}%
        </span>
      </div>
      <div className="relative h-2 rounded-full bg-surface-2">
        <div className="h-2 rounded-full" style={{ width: `${Math.min(100, value)}%`, background: color }} />
        <div className="absolute -top-1 h-4 w-0.5 rounded bg-ink" style={{ left: `${Math.min(100, marker)}%` }} title={`${markerLabel} ${marker}%`} />
      </div>
    </div>
  );
}

/** "13–20 Dec", or "28 Dec–6 Jan" across months. */
function dateRange(a: string, b: string) {
  const [d1, m1] = fmtDate(a).split(" ");
  const [d2, m2] = fmtDate(b).split(" ");
  if (a === b) return fmtDate(a);
  return m1 === m2 ? `${d1}–${d2} ${m2}` : `${d1} ${m1}–${d2} ${m2}`;
}

export function ProjectCard({ h, pdId, names, color }: { h: ProjectHealth; pdId: string; names: Record<string, string>; color: string }) {
  const p = h.project;
  const team = company.allocations.filter((a) => a.projectId === p.id).map((a) => company.people.find((x) => x.id === a.personId)!);
  const late = h.active.slipDays > 0;
  const spark = burnupSpark(p.id);
  return (
    <article className="card flex min-w-0 flex-col p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white" style={{ background: color }}>
            {p.name.slice(0, 2).toUpperCase()}
          </span>
          <div className="min-w-0">
            <Link href={`/pd/${pdId}/projects/${p.id}`} className="block truncate text-base font-semibold text-ink hover:text-accent-ink">
              {p.name}
            </Link>
            <p className="truncate text-xs text-ink-2">{p.client}</p>
          </div>
        </div>
        <Link href={`/pd/${pdId}/projects/${p.id}#status-rules`} title="See which rules set this status">
          <StatusPill status={h.computedStatus} />
        </Link>
      </header>

      <div className="mt-4 grid grid-cols-[1fr_auto] items-end gap-3">
        <div>
          <div className="text-xs text-ink-2">{h.active.name}</div>
          <div className={`tabular mt-0.5 text-lg font-semibold ${late ? "text-crit-ink" : "text-good-ink"}`}>
            {late ? `${nDays(h.active.slipDays)} late` : h.active.slipDays === 0 ? "On time" : `${nDays(-h.active.slipDays)} early`}
          </div>
        </div>
        <div className="w-28">
          <Sparkline values={spark} color={color} height={36} label={`${p.name} points completed this milestone`} />
        </div>
      </div>

      <div className="mt-4 space-y-3">
        <Progress label="Milestone done" value={h.active.pctDone} marker={h.active.pctExpected} markerLabel="plan" color={color} />
        <Progress label="Effort hours used" value={h.effortPct} marker={h.progressPct} markerLabel="complete" color={h.effortGapPct > 10 ? "var(--crit)" : "var(--axis)"} />
      </div>

      <dl className="tabular mt-4 grid grid-cols-3 gap-2 rounded-lg bg-surface-2 px-3 py-2.5 text-center text-xs">
        <div>
          <dt className="text-ink-2">Due</dt>
          <dd className="font-semibold text-ink">{fmtDate(h.active.dueDate)}</dd>
        </div>
        <div>
          <dt className="text-ink-2" title="50%–85% confidence">Lands</dt>
          <dd className={`font-semibold ${late ? "text-crit-ink" : "text-ink"}`}>{dateRange(h.active.forecastDate, h.active.forecastP85)}</dd>
        </div>
        <div>
          <dt className="text-ink-2">Blockers</dt>
          <dd className={`font-semibold ${h.overdueDepIds.length + h.criticalBugIds.length ? "text-crit-ink" : "text-ink"}`}>{h.overdueDepIds.length + h.criticalBugIds.length}</dd>
        </div>
      </dl>

      <footer className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex -space-x-2" aria-label={`${team.length} people`}>
          {team.slice(0, 5).map((t) => (
            <Link key={t.id} href={`/people/${t.id}`} className="rounded-full ring-2 ring-[var(--surface)] hover:z-10 hover:ring-[var(--accent)]" title={t.name}>
              <Avatar name={t.name} size={26} />
            </Link>
          ))}
          {team.length > 5 && (
            <span className="flex size-[26px] items-center justify-center rounded-full bg-surface-2 text-[10px] font-semibold text-ink-2 ring-2 ring-[var(--surface)]">+{team.length - 5}</span>
          )}
        </div>
        <div className="flex items-center gap-3 text-xs">
          {p.jira && (
            <a href={p.jira.url} title="Opens the private demo Jira site (sign-in needed)" target="_blank" rel="noreferrer" className="text-ink-2 hover:text-ink">
              Jira
            </a>
          )}
          {p.github && (
            <a href={p.github.url} target="_blank" rel="noreferrer" className="text-ink-2 hover:text-ink">
              GitHub
            </a>
          )}
          {late && canRequestHelp(p.id) ? <RequestHelpButton projectId={p.id} pdId={pdId} names={names} /> : null}
        </div>
      </footer>
    </article>
  );
}
