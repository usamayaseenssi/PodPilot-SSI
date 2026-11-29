import Link from "next/link";
import { Avatar } from "@/components/kit";
import { RequestHelpButton } from "@/components/Escalations";
import { company } from "@/lib/data/seed";
import { nameMap } from "@/lib/records";
import type { DelayAnalysis } from "@/lib/delay";
import type { SkillCoverage } from "@/lib/skills";
import { nDays } from "@/lib/dates";

const CAUSE_ICON: Record<string, string> = { pace: "◷", blocked: "⛔", rework: "✖", overload: "▲", review: "⏳" };

/** Where the slip comes from (quantified causes) and which recovery options work (what-if checked). */
export function DelayPanel({ d }: { d: DelayAnalysis }) {
  const late = d.slipDays > 0;
  const project = company.projects.find((p) => p.id === d.projectId);
  const names = nameMap();
  const maxImpact = Math.max(1, ...d.drivers.map((x) => x.impactDays ?? 0));
  const link = (id: string) => company.issues.find((i) => i.id === id)?.jira?.url ?? company.pullRequests.find((p) => p.id === id)?.github?.url;
  return (
    <section className="card min-w-0 p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-ink">{late ? "Why it's late and how to recover" : "Delivery risk check"}</h2>
          <p className="mt-0.5 text-xs text-ink-2">
            {late ? `Forecast is ${d.slipDays} days past the due date. Causes are measured from Jira and GitHub; each fix is checked with the same forecast.` : "No slip forecast. Watch these signals."}
          </p>
        </div>
        {late && <span className="rounded-full bg-crit/10 px-2.5 py-1 text-xs font-semibold text-crit-ink">{nDays(d.slipDays)} late</span>}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-xs font-semibold text-ink-2">Causes</h3>
          <ul className="space-y-3">
            {d.drivers.map((x) => (
              <li key={x.key} className="rounded-lg border border-line p-3">
                <div className="flex items-center gap-2">
                  <span aria-hidden="true" className="text-crit-ink">
                    {CAUSE_ICON[x.key]}
                  </span>
                  <span className="text-sm font-medium text-ink">{x.title}</span>
                  <span className="tabular ml-auto text-xs font-semibold text-ink">
                    {x.impactDays === null ? "not quantified" : x.impactDays === 0 ? "minor" : `≈ ${x.impactDays} days`}
                  </span>
                </div>
                {x.impactDays ? (
                  <div className="mt-2 h-1.5 rounded-full bg-surface-2">
                    <div className="h-1.5 rounded-full bg-crit" style={{ width: `${(x.impactDays / maxImpact) * 100}%` }} />
                  </div>
                ) : null}
                <p className="mt-2 text-xs text-ink-2">{x.detail}</p>
                {x.key !== "pace" && x.key !== "overload" && (
                  <p className="mt-1 flex flex-wrap gap-x-2 text-[11px]">
                    {x.evidence.slice(0, 4).map((e) =>
                      link(e) ? (
                        <a key={e} href={link(e)} target="_blank" rel="noreferrer" className="font-medium text-accent-ink hover:underline">
                          {e}
                        </a>
                      ) : (
                        <span key={e} className="text-ink-2">
                          {company.people.find((p) => p.id === e)?.name ?? e}
                        </span>
                      ),
                    )}
                  </p>
                )}
              </li>
            ))}
          </ul>
          {late && <p className="mt-2 text-[11px] text-ink-2">Causes overlap (blocked work is part of the slow pace), so the days do not add up to the slip.</p>}
        </div>

        <div>
          <h3 className="mb-2 text-xs font-semibold text-ink-2">Recovery options, best first</h3>
          {d.options.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line p-4 text-sm text-ink-2">{late ? "No option in the model recovers this slip; consider re-baselining with the client." : "Nothing to recover."}</p>
          ) : (
            <ol className="space-y-3">
              {d.options.map((o, i) => {
                const lands = o.newSlipDays === null ? null : o.newSlipDays <= 0 ? "on time" : `${nDays(o.newSlipDays)} late`;
                return (
                  <li key={o.key} className={`rounded-lg border p-3 ${i === 0 && o.daysSaved ? "border-accent bg-accent-wash/40" : "border-line"}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      {i === 0 && o.daysSaved ? <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-white">Best option</span> : null}
                      <span className="text-sm font-medium text-ink">{o.title}</span>
                    </div>
                    <p className="mt-1 text-xs text-ink-2">{o.detail}</p>
                    <div className="tabular mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                      {o.daysSaved !== null ? (
                        <>
                          <span>
                            Saves <strong className="text-good-ink">{o.daysSaved} days</strong>
                          </span>
                          <span>
                            Lands <strong className="text-ink">{lands}</strong>
                          </span>
                        </>
                      ) : (
                        <span className="text-ink-2">Required for the forecast to hold</span>
                      )}
                      <span className="text-ink-2">Owner: {o.owner}</span>
                    </div>
                    {o.lenderPdId && project && (
                      <div className="mt-2">
                        <RequestHelpButton projectId={project.id} pdId={project.pdId} names={names} label={`Ask ${names[o.lenderPdId]?.split(" ")[0]} to lend them`} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}

/** For each skill the project needs: the team's best level, who has it, and help from outside. */
export function SkillCoveragePanel({ rows }: { rows: SkillCoverage }) {
  const gaps = rows.filter((r) => !r.covered).length;
  const thin = rows.filter((r) => r.covered && r.thin).length;
  return (
    <section className="card min-w-0 p-5">
      <h2 className="text-[15px] font-semibold text-ink">Skill coverage</h2>
      <p className="mt-0.5 mb-4 text-xs text-ink-2">
        {gaps ? `${gaps} skill gap${gaps > 1 ? "s" : ""}` : "All required skills covered"}
        {thin ? ` · ${thin} depend${thin > 1 ? "" : "s"} on one person` : ""}. Required level shown as the marker.
      </p>
      <ul className="space-y-4">
        {rows.map((r) => (
          <li key={r.skill}>
            <div className="flex items-center gap-2 text-sm">
              <span className="font-medium text-ink">{r.skill}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${!r.covered ? "bg-crit/10 text-crit-ink" : r.thin ? "bg-warn/15 text-warn-ink" : "bg-good/10 text-good-ink"}`}
              >
                {!r.covered ? "Gap" : r.thin ? "One person" : "Covered"}
              </span>
              <span className="tabular ml-auto text-xs text-ink-2">
                best {r.best} / needs {r.min}
              </span>
            </div>
            <div className="relative mt-1.5 grid h-2 grid-cols-5 gap-[2px]" aria-hidden="true">
              {[1, 2, 3, 4, 5].map((n) => (
                <span key={n} className="rounded-sm" style={{ background: n <= r.best ? `var(--lv${Math.min(5, r.best)})` : "var(--surface-2)" }} />
              ))}
              <span className="absolute -top-1 h-4 w-0.5 rounded bg-ink" style={{ left: `calc(${(r.min / 5) * 100}% - 1px)` }} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
              {r.inTeam.slice(0, 4).map((p) => (
                <Link key={p.id} href={`/people/${p.id}`} className="flex items-center gap-1 rounded-full border border-line py-0.5 pr-2 pl-0.5 hover:border-accent" title={`${p.name}: level ${p.level}, ${p.allocatedPct}% allocated`}>
                  <Avatar name={p.name} size={18} />
                  <span className="text-ink">{p.name.split(" ")[0]}</span>
                  <span className="tabular text-ink-2">L{p.level}</span>
                  {p.allocatedPct > 100 && <span className="text-crit-ink">▲{p.allocatedPct}%</span>}
                </Link>
              ))}
              {r.inTeam.length === 0 && <span className="text-ink-2">Nobody on the team</span>}
            </div>
            {r.outside.length > 0 && (
              <p className="mt-1.5 text-xs text-ink-2">
                Could help:{" "}
                {r.outside.map((o, i) => (
                  <span key={o.id}>
                    {i > 0 && ", "}
                    <Link href={`/people/${o.id}`} className="font-medium text-ink hover:text-accent-ink">
                      {o.name}
                    </Link>{" "}
                    (L{o.level}, {o.freePct}% free)
                  </span>
                ))}
              </p>
            )}
            {!r.covered && r.outside.length === 0 && <p className="mt-1.5 text-xs text-ink-2">Nobody with free time has this skill: hire, train, or ask another PD to lend someone.</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
