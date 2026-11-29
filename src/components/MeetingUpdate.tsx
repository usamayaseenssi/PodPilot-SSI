"use client";

// PD side of workflow 2: paste client meeting notes, see each request typed and its impact before
// it is sent, then follow it to the lead's inbox and into Jira.
import { useCallback, useEffect, useState } from "react";
import { fmtDate } from "@/components/ui";
import { DateCheck } from "@/components/MeetingInbox";
import type { ChangeCard } from "@/lib/types";

const TYPE_LABEL: Record<ChangeCard["type"], string> = { feature: "New feature", change: "Change", rework: "Rework", date: "Date change", decision: "Decision" };
const TYPE_TONE: Record<ChangeCard["type"], string> = {
  feature: "bg-accent-wash text-accent-ink",
  change: "bg-warn/15 text-warn-ink",
  rework: "bg-crit/10 text-crit-ink",
  date: "bg-serious/15 text-ink",
  decision: "bg-surface-2 text-ink-2",
};
const STATE_LABEL: Record<ChangeCard["state"], string> = { sent: "Waiting for the lead", accepted: "Lead is planning it", in_jira: "In Jira", logged: "Logged", dismissed: "Dismissed" };

const SAMPLE =
  "Kestrel asked for a store locator page on Storefront v2 before 12 Dec. They also want the order export to include store codes. Agreed that SSO for store staff moves to January.";

async function fetchCards(pdId: string): Promise<ChangeCard[]> {
  const r = await fetch(`/api/meetings?pdId=${pdId}`, { cache: "no-store" });
  return r.ok ? r.json() : [];
}

export function MeetingUpdate({ pdId, projects }: { pdId: string; projects: { id: string; name: string }[] }) {
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cards, setCards] = useState<ChangeCard[] | null>(null);
  const [justSent, setJustSent] = useState<string[]>([]);

  const load = useCallback(() => fetchCards(pdId).then(setCards), [pdId]);
  useEffect(() => {
    load();
  }, [load]);

  async function submit() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/meetings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pdId, projectId, text }) });
    setBusy(false);
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "Could not read that update");
    const created = (await res.json()) as ChangeCard[];
    setJustSent(created.map((c) => c.id));
    setText("");
    await load();
  }

  const byProject = new Map<string, ChangeCard[]>();
  for (const c of cards ?? []) byProject.set(c.projectId, [...(byProject.get(c.projectId) ?? []), c]);

  return (
    <section data-guide="meeting-form" className="card p-5">
      <header className="mb-3">
        <h2 className="text-[15px] font-semibold text-ink">Client meeting update</h2>
        <p className="mt-0.5 text-xs text-ink-2">
          Paste a few sentences from a client call. Each request is typed and its impact shown before it goes to the project&apos;s lead -- nothing is sent to Jira until they approve it.
        </p>
      </header>

      <div className="grid gap-2 sm:grid-cols-[180px_1fr]">
        <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink">
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={4000}
          rows={3}
          placeholder="e.g. Kestrel asked for a store locator page before 12 Dec. They also want the order export to include store codes."
          className="min-w-0 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button data-guide-action="draft" onClick={submit} disabled={busy || text.trim().length < 15} className="rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-white shadow-sm disabled:opacity-60">
          {busy ? "Reading the notes…" : "Draft the update"}
        </button>
        <button data-guide-action="use-sample" onClick={() => setText(SAMPLE)} className="text-xs text-ink-2 underline">
          Use a sample
        </button>
        {error && <span className="text-xs text-crit-ink">{error}</span>}
      </div>

      {cards === null ? (
        <div className="mt-4 h-16 animate-pulse rounded-lg bg-surface-2" />
      ) : cards.length === 0 ? (
        <p className="mt-4 text-sm text-ink-2">No updates yet this session.</p>
      ) : (
        <div className="mt-4 space-y-4">
          {[...byProject.entries()].map(([pid, list]) => (
            <div key={pid}>
              <h3 className="mb-1.5 text-xs font-semibold text-ink-2">{projects.find((p) => p.id === pid)?.name ?? pid}</h3>
              <ul className="space-y-2">
                {list.map((c) => (
                  <li key={c.id} className={`rounded-lg border p-3 ${justSent.includes(c.id) ? "border-accent" : "border-line"}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${TYPE_TONE[c.type]}`}>{TYPE_LABEL[c.type]}</span>
                      <span className="text-sm font-medium text-ink">{c.summary}</span>
                      <span className="ml-auto text-xs text-ink-2">{STATE_LABEL[c.state]}</span>
                    </div>
                    {c.impact && (
                      <p className="mt-1 text-xs text-ink-2">
                        +{c.impact.pointsAdded} pts · lands {fmtDate(c.impact.before.p50)}–{fmtDate(c.impact.before.p85)} → {fmtDate(c.impact.after.p50)}–{fmtDate(c.impact.after.p85)}
                        {c.impact.peopleAffected.length ? ` · affects ${c.impact.peopleAffected.slice(0, 3).join(", ")}${c.impact.peopleAffected.length > 3 ? "…" : ""}` : ""}
                      </p>
                    )}
                    {c.newDate && <DateCheck card={c} />}
                    {c.state === "in_jira" && c.subtasks && (
                      <p className="mt-1 flex flex-wrap gap-2 text-xs">
                        {c.subtasks.map((s) =>
                          s.jira?.url ? (
                            <a key={s.id} href={s.jira.url} target="_blank" rel="noreferrer" className="text-accent-ink underline">
                              {s.jira.key}
                            </a>
                          ) : (
                            <span key={s.id} className="text-ink-2">
                              {s.jira?.key}
                            </span>
                          ),
                        )}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
