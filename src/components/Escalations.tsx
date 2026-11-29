"use client";

// Lending requests between PDs. The PD of a late project asks; the PD who owns the person's home
// project approves or declines in their own inbox. Stored per demo session through /api/escalations,
// so it survives reloads and never changes what other viewers see.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { LendRequest } from "@/lib/escalation";
import { nDays } from "@/lib/dates";

type Row = LendRequest & { demo?: boolean };

async function fetchRequests(): Promise<Row[]> {
  const r = await fetch("/api/escalations", { cache: "no-store" });
  return r.ok ? r.json() : [];
}

const days = (n: number) => (n > 0 ? `${nDays(n)} late` : "on time");

/** On a late project: ask another PD for help, then show the request's state. */
export function RequestHelpButton({ projectId, pdId, names, label }: { projectId: string; pdId: string; names: Record<string, string>; label?: string }) {
  const [row, setRow] = useState<Row | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchRequests().then((list) => setRow(list.find((e) => e.projectId === projectId && e.fromPdId === pdId && !e.demo) ?? null));
  }, [projectId, pdId]);

  async function send() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/escalations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId, pdId }) });
    setBusy(false);
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "Failed");
    setRow(await res.json());
  }

  if (row === undefined) return null;
  if (row) {
    const lender = names[row.toPdId] ?? "the other PD";
    if (row.status === "approved")
      return <span className="text-xs font-medium text-good-ink">✓ {lender} lent {names[row.personId] ?? "help"}</span>;
    if (row.status === "declined")
      return (
        <span className="text-xs font-medium text-warn-ink" title={row.outcome?.reason}>
          {lender} declined
        </span>
      );
    return (
      <Link href={`/pd/${row.toPdId}#requests`} className="text-xs font-medium text-accent-ink hover:underline" title="Open the lending PD's inbox">
        Waiting for {lender} · view
      </Link>
    );
  }
  return (
    <button
      onClick={send}
      disabled={busy}
      title={error || "Ask the PD who owns this person's project to lend their free time"}
      className="rounded-lg border border-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-wash disabled:opacity-60"
    >
      {busy ? "Sending…" : error ? "Failed, retry" : label ?? "Ask another PD for help"}
    </button>
  );
}

/** A PD's lending inbox: requests to approve (incoming) and requests they sent (outgoing). */
export function LendingInbox({ pdId, names }: { pdId: string; names: Record<string, string> }) {
  const router = useRouter();
  const [list, setList] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => fetchRequests().then(setList), []);
  useEffect(() => {
    load();
  }, [load]);

  async function answer(r: Row, decision: "approve" | "decline") {
    const reason = decision === "decline" ? window.prompt(`Why can't ${names[r.personId]} help? ${names[r.fromPdId]} will see this.`, "Needed on my own projects.") : undefined;
    if (decision === "decline" && reason === null) return;
    setBusy(r.id + decision);
    setError("");
    const res = await fetch("/api/escalations/approve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId: r.id, pdId, decision, reason }) });
    setBusy(null);
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "Failed");
    await load();
    router.refresh();
  }

  async function reset() {
    await fetch("/api/escalations", { method: "DELETE" });
    await load();
    router.refresh();
  }

  const incoming = list?.filter((r) => r.toPdId === pdId) ?? [];
  const outgoing = list?.filter((r) => r.fromPdId === pdId) ?? [];
  // Only shown to PDs who have a request to answer or are waiting on one.
  if (list && incoming.length === 0 && outgoing.length === 0) return null;

  return (
    <section id="requests" data-guide="lending" className="card scroll-mt-6 p-5">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold text-ink">Lending requests</h2>
          <p className="mt-0.5 text-xs text-ink-2">
            Other PDs asking for your people&apos;s free time, and help you asked for. Each request shows the forecast with and without the move.
          </p>
        </div>
        <button onClick={reset} className="text-xs text-ink-2 underline">
          Reset demo
        </button>
      </header>
      {error && <p className="mb-3 rounded-lg bg-crit/10 px-3 py-2 text-xs text-crit-ink">{error}</p>}
      {list === null && <div className="h-24 animate-pulse rounded-lg bg-surface-2" />}
      <div className="space-y-4">
        {incoming.map((r) => (
          <article key={r.id} className="rounded-lg border border-line p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-medium text-ink">
                <span className="mr-2 rounded bg-accent-wash px-1.5 py-0.5 text-[11px] font-semibold text-accent-ink">To you</span>
                {names[r.fromPdId]} asks: {r.request}
              </h3>
              <Link href={`/pd/${r.fromPdId}/projects/${r.projectId}`} className="text-xs text-accent-ink hover:underline">
                Open {names[r.projectId]}
              </Link>
            </div>
            <p className="mt-1 text-sm text-ink-2">{r.summary}</p>
            <Options r={r} names={names} />
            {r.status === "open" ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <button data-guide-action="approve-loan" onClick={() => answer(r, "approve")} disabled={busy !== null} className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60">
                  {busy === r.id + "approve" ? "Creating Jira ticket…" : `Approve: lend ${names[r.personId]?.split(" ")[0]}`}
                </button>
                <button onClick={() => answer(r, "decline")} disabled={busy !== null} className="rounded-md border border-line px-3 py-1.5 text-xs font-medium text-ink disabled:opacity-60">
                  Decline
                </button>
              </div>
            ) : (
              <Outcome r={r} names={names} />
            )}
          </article>
        ))}
        {outgoing.map((r) => (
          <article key={r.id} className="rounded-lg border border-line p-3">
            <h3 className="font-medium text-ink">
              <span className="mr-2 rounded bg-surface-2 px-1.5 py-0.5 text-[11px] font-semibold text-ink-2">You asked {names[r.toPdId]}</span>
              {r.request}
            </h3>
            {r.status === "open" ? <p className="mt-1 text-sm text-ink-2">Waiting for {names[r.toPdId]} to answer.</p> : <Outcome r={r} names={names} />}
          </article>
        ))}
      </div>
    </section>
  );
}

function Options({ r, names }: { r: Row; names: Record<string, string> }) {
  const o = r.options[0];
  if (!o) return null;
  return (
    <dl className="tabular mt-3 grid grid-cols-2 gap-2 rounded-lg bg-surface-2 p-3 text-xs sm:grid-cols-3">
      <div>
        <dt className="text-ink-2">{names[r.projectId]} today</dt>
        <dd className="font-semibold text-crit-ink">{days(o.target.before.slipDays)}</dd>
      </div>
      <div>
        <dt className="text-ink-2">With {names[o.person.id]?.split(" ")[0]}</dt>
        <dd className="font-semibold text-good-ink">{days(o.target.after.slipDays)}</dd>
      </div>
      <div>
        <dt className="text-ink-2">Your project</dt>
        <dd className="font-semibold text-ink">{o.home ? `${names[o.home.projectId]} stays ${o.home.status}` : "no change"}</dd>
      </div>
    </dl>
  );
}

function Outcome({ r, names }: { r: Row; names: Record<string, string> }) {
  if (r.status === "declined")
    return (
      <p className="mt-3 rounded-lg bg-warn/10 p-3 text-sm text-warn-ink">
        Declined by {names[r.toPdId]}
        {r.outcome?.reason ? `: ${r.outcome.reason}` : "."}
      </p>
    );
  return (
    <div data-guide-result="approved" className="mt-3 rounded-lg bg-good/10 p-3 text-sm">
      <p className="font-medium text-good-ink">
        ✓ Approved by {names[r.toPdId]}.{" "}
        {r.outcome?.ticketUrl ? (
          <a href={r.outcome.ticketUrl} target="_blank" rel="noreferrer" className="underline">
            Jira {r.outcome.ticketKey}
          </a>
        ) : (
          `Ticket ${r.outcome?.ticketKey}`
        )}{" "}
        {r.outcome?.real ? "created in Jira." : "(simulated: Jira not configured)."}
      </p>
      {r.outcome?.messages.map((m) => (
        <p key={m} className="mt-1 text-xs text-ink-2">
          {m}
        </p>
      ))}
    </div>
  );
}
