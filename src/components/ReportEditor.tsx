"use client";

import { useState } from "react";

export function ReportEditor({ projectId, period, draft, computedStatus, saved }: { projectId: string; period: string; draft: string; computedStatus: string; saved?: { status: string; text: string; at: string } | null }) {
  const [text, setText] = useState(saved?.text ?? draft);
  const [status, setStatus] = useState(saved?.status ?? computedStatus);
  const [state, setState] = useState<{ savedAt?: string; note?: string; busy?: "save" | "polish" }>({ savedAt: saved?.at });

  async function post(body: object, kind: "save" | "polish") {
    setState((s) => ({ ...s, busy: kind, note: undefined }));
    const r = await fetch("/api/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId, period, ...body }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setState({ note: j.error ?? "Failed" });
    if (kind === "polish") {
      setText(j.text);
      setState((s) => ({ ...s, busy: undefined, note: j.note }));
    } else setState({ savedAt: j.at, note: "Approved and saved for this period." });
  }

  const reportedBetter = { Green: 0, Amber: 1, Red: 2 }[status as "Green"] < { Green: 0, Amber: 1, Red: 2 }[computedStatus as "Green"];

  return (
    <section className="card min-w-0 p-5">
      <h2 className="mb-3 text-[15px] font-semibold text-ink">Report text</h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-ink">
          Overall status
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm">
            {["Green", "Amber", "Red"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <span className="text-xs text-ink-2">The data says {computedStatus}.</span>
      </div>
      {reportedBetter && (
        <p className="mt-3 rounded-lg bg-crit/10 px-3 py-2 text-xs text-crit-ink">
          You are reporting {status} but the data says {computedStatus}. The Status Auditor will flag this next week (a “reported green, actually red” project).
        </p>
      )}
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={22} className="mt-3 w-full rounded-lg border border-line bg-surface p-3 font-mono text-[13px] leading-relaxed text-ink" aria-label="Report text" />
      {state.note && <p className="mt-2 text-xs text-ink-2">{state.note}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button onClick={() => post({ status, text }, "save")} disabled={!!state.busy} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white shadow-sm disabled:opacity-60">
          {state.busy === "save" ? "Saving…" : "Approve & save"}
        </button>
        <button onClick={() => post({ text, polish: true }, "polish")} disabled={!!state.busy} className="rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink hover:bg-surface-2 disabled:opacity-60">
          {state.busy === "polish" ? "Polishing…" : "Polish wording"}
        </button>
        <button onClick={() => navigator.clipboard?.writeText(text)} className="rounded-lg border border-line px-4 py-2 text-sm text-ink-2 hover:bg-surface-2">
          Copy
        </button>
        <button onClick={() => setText(draft)} className="text-xs text-ink-2 underline">
          Reset to draft
        </button>
        {state.savedAt && <span className="ml-auto text-xs font-medium text-good-ink">✓ Approved {new Date(state.savedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" })}</span>}
      </div>
    </section>
  );
}
