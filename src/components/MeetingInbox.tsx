"use client";

// Lead side of workflow 2: requests from the PD's client meetings land here. Accept runs the Planner
// and Assignment agents; the lead reviews sub-tasks, can reassign any of them, then approves, which
// creates the tickets. Nothing reaches Jira without this click.
import { useCallback, useEffect, useState } from "react";
import { fmtDate } from "@/components/ui";
import type { ChangeCard, SubTaskDraft } from "@/lib/types";

const TYPE_LABEL: Record<ChangeCard["type"], string> = { feature: "New feature", change: "Change", rework: "Rework", date: "Date change", decision: "Decision" };
const TYPE_TONE: Record<ChangeCard["type"], string> = {
  feature: "bg-accent-wash text-accent-ink",
  change: "bg-warn/15 text-warn-ink",
  rework: "bg-crit/10 text-crit-ink",
  date: "bg-serious/15 text-ink",
  decision: "bg-surface-2 text-ink-2",
};

async function post(path: string, body: unknown): Promise<{ ok: true; card: ChangeCard } | { ok: false; error: string }> {
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) return { ok: false, error: (await r.json().catch(() => ({}))).error ?? "Something went wrong" };
  return { ok: true, card: await r.json() };
}

function PhaseBar({ s }: { s: SubTaskDraft }) {
  const total = s.phases.reduce((a, p) => a + p.p50, 0) || 1;
  const tones = ["bg-accent", "bg-accent/80", "bg-accent/60", "bg-accent/45", "bg-accent/30", "bg-accent/20"];
  return (
    <div className="mt-1.5">
      <div className="flex h-2 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={s.phases.map((p) => `${p.label} ${p.p50}h`).join(", ")}>
        {s.phases.map((p, i) => (
          <span key={p.key} className={tones[i % tones.length]} style={{ width: `${(p.p50 / total) * 100}%` }} title={`${p.label}: ${p.p50}–${p.p85}h`} />
        ))}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-ink-2">
        {s.phases.map((p) => (
          <span key={p.key}>
            {p.label} {p.p50}h
          </span>
        ))}
      </div>
    </div>
  );
}

function SubTaskRow({ s, card, leadId, onChange }: { s: SubTaskDraft; card: ChangeCard; leadId: string; onChange: (c: ChangeCard) => void }) {
  const [err, setErr] = useState("");
  const editable = card.state === "accepted";
  async function reassign(personId: string) {
    const r = await post("/api/meetings/assign", { cardId: card.id, leadId, subtaskId: s.id, personId });
    if (r.ok) onChange(r.card);
    else setErr(r.error);
  }
  return (
    <li className="rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-ink">{s.title}</span>
        <span className="text-xs text-ink-2">
          {s.skill} · {s.hoursP50}–{s.hoursP85}h
        </span>
      </div>
      <PhaseBar s={s} />
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        {editable && s.candidates?.length ? (
          <select
            value={s.personId ?? ""}
            onChange={(e) => e.target.value && reassign(e.target.value)}
            aria-label={`Person for ${s.title}`}
            className={`rounded-md border px-2 py-1 text-xs ${s.personId ? "border-line bg-surface text-ink" : "border-crit bg-crit/5 text-crit-ink"}`}
          >
            {!s.personId && <option value="">Pick someone</option>}
            {s.candidates.map((c) => (
              <option key={c.personId} value={c.personId}>
                {c.name}
                {c.blocked ? ` (${c.blocked})` : ""}
              </option>
            ))}
          </select>
        ) : (
          <span className="font-medium text-ink">{s.candidates?.find((c) => c.personId === s.personId)?.name ?? (s.personId ? s.personId : "Unassigned")}</span>
        )}
        {s.finishP85 && (
          <span className="text-ink-2">
            {fmtDate(s.start!)} → {fmtDate(s.finishP50!)}, by {fmtDate(s.finishP85)} at worst
          </span>
        )}
        {s.jira &&
          (s.jira.url ? (
            <a href={s.jira.url} title="Opens the private demo Jira site (sign-in needed)" target="_blank" rel="noreferrer" className="ml-auto font-medium text-accent-ink underline">
              {s.jira.key}
            </a>
          ) : (
            <span className="ml-auto text-ink-2">{s.jira.key} (simulated)</span>
          ))}
      </div>
      {s.reason && <p className="mt-1 text-[11px] text-ink-2">{s.reason}</p>}
      {err && <p className="mt-1 text-[11px] text-crit-ink">{err}</p>}
    </li>
  );
}

const VERDICT = {
  fits: { label: "Fits the forecast", tone: "text-good-ink", note: "at or after the 85% date" },
  tight: { label: "Tight", tone: "text-warn-ink", note: "between the likely and the 85% date" },
  at_risk: { label: "At risk", tone: "text-crit-ink", note: "before the likely date" },
} as const;

/** A new agreed date next to the Monte Carlo landing range, so the lead sees if it's realistic. */
export function DateCheck({ card }: { card: ChangeCard }) {
  const c = card.dateCheck;
  if (!card.newDate) return null;
  if (!c) return <p className="mt-2 text-sm text-ink">New date agreed: {fmtDate(card.newDate)}</p>;
  const v = VERDICT[c.verdict];
  return (
    <p className="mt-2 text-sm text-ink">
      {c.milestoneName}: due {fmtDate(c.currentDue)} → <strong className="font-semibold">{fmtDate(card.newDate)}</strong>.{" "}
      <span className={`font-medium ${v.tone}`}>{v.label}</span>
      <span className="text-xs text-ink-2">
        {" "}
        ({v.note}; forecast {fmtDate(c.p50)}–{fmtDate(c.p85)})
      </span>
    </p>
  );
}

function Card({ card, leadId, onChange }: { card: ChangeCard; leadId: string; onChange: (c: ChangeCard) => void }) {
  const [busy, setBusy] = useState<"" | "accept" | "approve" | "dismiss">("");
  const [err, setErr] = useState("");
  const unassigned = card.subtasks?.filter((s) => !s.personId).length ?? 0;

  async function act(kind: "accept" | "approve" | "dismiss") {
    setBusy(kind);
    setErr("");
    const r = await post(`/api/meetings/${kind}`, { cardId: card.id, leadId });
    setBusy("");
    if (r.ok) onChange(r.card);
    else setErr(r.error);
  }

  return (
    <li className="rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${TYPE_TONE[card.type]}`}>{TYPE_LABEL[card.type]}</span>
        <span className="text-sm font-semibold text-ink">{card.summary}</span>
      </div>
      {card.quote !== card.summary && <p className="mt-1 text-xs italic text-ink-2">&ldquo;{card.quote}&rdquo;</p>}

      {card.impact && (
        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-surface-2 p-2">
            <div className="text-[11px] text-ink-2">Scope</div>
            <div className="text-sm font-semibold text-ink">+{card.impact.pointsAdded} pts</div>
          </div>
          <div className="rounded-lg bg-surface-2 p-2">
            <div className="text-[11px] text-ink-2">Likely date</div>
            <div className="text-sm font-semibold text-ink">
              {fmtDate(card.impact.before.p50)} → {fmtDate(card.impact.after.p50)}
            </div>
          </div>
          <div className="rounded-lg bg-surface-2 p-2">
            <div className="text-[11px] text-ink-2">Worst case</div>
            <div className="text-sm font-semibold text-ink">
              {fmtDate(card.impact.before.p85)} → {fmtDate(card.impact.after.p85)}
            </div>
          </div>
        </div>
      )}
      {card.newDate && <DateCheck card={card} />}

      {card.subtasks && (
        <ul className="mt-3 space-y-2">
          {card.subtasks.map((s) => (
            <SubTaskRow key={s.id} s={s} card={card} leadId={leadId} onChange={onChange} />
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {card.state === "sent" && (
          <button data-guide-action="accept" onClick={() => act("accept")} disabled={!!busy} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white shadow-sm disabled:opacity-60">
            {busy === "accept" ? "Planning…" : card.type === "decision" || card.type === "date" ? "Log it" : "Accept and plan"}
          </button>
        )}
        {card.state === "accepted" && (
          <button
            data-guide-action="approve-tickets"
            onClick={() => act("approve")}
            disabled={!!busy || unassigned > 0}
            title={unassigned ? "Pick a person for every sub-task first" : undefined}
            className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white shadow-sm disabled:opacity-60"
          >
            {busy === "approve" ? "Creating tickets…" : `Approve and create ${card.subtasks?.length ?? 0} ticket${card.subtasks?.length === 1 ? "" : "s"}`}
          </button>
        )}
        {card.state === "accepted" && unassigned > 0 && <span className="text-xs text-crit-ink">{unassigned} sub-task needs a person</span>}
        {(card.state === "sent" || card.state === "accepted") && (
          <button onClick={() => act("dismiss")} disabled={!!busy} className="rounded-lg px-2.5 py-1.5 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink disabled:opacity-60">
            {busy === "dismiss" ? "Dismissing…" : "Dismiss"}
          </button>
        )}
        {card.state === "in_jira" && <span className="text-xs font-medium text-good-ink">In Jira</span>}
        {card.state === "logged" && <span className="text-xs text-ink-2">Logged</span>}
        {card.state === "dismissed" && <span className="text-xs text-ink-2">Dismissed{card.dismissReason ? `: ${card.dismissReason}` : ""}</span>}
        {err && <span className="text-xs text-crit-ink">{err}</span>}
      </div>
    </li>
  );
}

export function MeetingInbox({ leadId }: { leadId: string }) {
  const [cards, setCards] = useState<ChangeCard[] | null>(null);
  const [title, setTitle] = useState("");
  const [hours, setHours] = useState(16);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const r = await fetch(`/api/meetings?leadId=${leadId}`, { cache: "no-store" });
    setCards(r.ok ? await r.json() : []);
  }, [leadId]);
  useEffect(() => {
    load();
  }, [load]);

  const replace = (c: ChangeCard) => setCards((list) => (list ?? []).map((x) => (x.id === c.id ? c : x)));

  async function addStory() {
    setBusy(true);
    setErr("");
    const r = await post("/api/meetings/story", { leadId, title, hours });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    setTitle("");
    setCards((list) => [r.card, ...(list ?? [])]);
  }

  const open = (cards ?? []).filter((c) => c.state === "sent" || c.state === "accepted");
  const done = (cards ?? []).filter((c) => c.state === "in_jira" || c.state === "logged" || c.state === "dismissed");

  return (
    <section id="requests" data-guide="requests" className="card scroll-mt-6 p-5">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold text-ink">Requests from client meetings</h2>
          <p className="mt-0.5 text-xs text-ink-2">Sent by your PD after a client call. Accept to get a breakdown, estimate and a suggested person; approve to create the tickets.</p>
        </div>
      </header>

      {cards === null ? (
        <div className="h-20 animate-pulse rounded-lg bg-surface-2" />
      ) : open.length === 0 ? (
        <p className="text-sm text-ink-2">Nothing waiting. When your PD drafts a client meeting update, the requests land here.</p>
      ) : (
        <ul className="space-y-3">
          {open.map((c) => (
            <Card key={c.id} card={c} leadId={leadId} onChange={replace} />
          ))}
        </ul>
      )}

      <div className="mt-4 rounded-lg border border-dashed border-line p-3">
        <h3 className="text-xs font-semibold text-ink">Add a story yourself</h3>
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Add a loyalty points banner to checkout"
            maxLength={200}
            className="w-full min-w-0 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink sm:w-auto sm:flex-1"
          />
          <label className="flex items-center gap-1 text-xs text-ink-2">
            Most likely
            <input type="number" min={1} max={120} value={hours} onChange={(e) => setHours(Number(e.target.value))} className="w-16 rounded-lg border border-line bg-surface px-2 py-1.5 text-sm text-ink" />h
          </label>
          <button onClick={addStory} disabled={busy || title.trim().length < 5} className="rounded-lg border border-line bg-surface px-3 py-1.5 text-sm font-medium text-ink shadow-xs hover:bg-surface-2 disabled:opacity-60">
            {busy ? "Planning…" : "Plan it"}
          </button>
        </div>
        {err && <p className="mt-1 text-xs text-crit-ink">{err}</p>}
      </div>

      {done.length > 0 && (
        <details className="mt-4" open>
          <summary className="cursor-pointer text-xs font-medium text-ink-2">Done this session ({done.length})</summary>
          <ul className="mt-2 space-y-3">
            {done.map((c) => (
              <Card key={c.id} card={c} leadId={leadId} onChange={replace} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
