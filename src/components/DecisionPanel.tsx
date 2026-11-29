"use client";

// Approve / Edit / Dismiss for one recommended fix. Approve creates a real Jira task (when Jira is
// configured); every decision is stored for this demo session.
import { useState } from "react";
import type { Decision } from "@/lib/workflow";

export function DecisionPanel({ issueKey, projectId, title, fix, existing }: { issueKey: string; projectId: string; title: string; fix: string; existing?: Decision | null }) {
  const [decision, setDecision] = useState<Decision | null>(existing ?? null);
  const [mode, setMode] = useState<"view" | "edit" | "dismiss">("view");
  const [text, setText] = useState(fix);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(action: "approve" | "dismiss") {
    setBusy(true);
    setError("");
    const res = await fetch("/api/decisions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: issueKey, projectId, action, title, text, reason }),
    });
    setBusy(false);
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "Failed");
    setDecision(await res.json());
    setMode("view");
  }

  if (decision)
    return (
      <div className={`rounded-xl p-4 ${decision.status === "approved" ? "bg-good/10" : "bg-surface-2"}`}>
        <p className={`text-sm font-semibold ${decision.status === "approved" ? "text-good-ink" : "text-ink-2"}`}>
          {decision.status === "approved" ? "✓ Approved" : "Dismissed"} · {new Date(decision.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" })}
        </p>
        <p className="mt-1 text-sm text-ink">{decision.text}</p>
        {decision.reason && <p className="mt-1 text-xs text-ink-2">Reason: {decision.reason}</p>}
        {decision.ticket && (
          <p className="mt-2 text-sm">
            {decision.ticket.url ? (
              <a href={decision.ticket.url} title="Opens the private demo Jira site (sign-in needed)" target="_blank" rel="noreferrer" className="font-medium text-accent-ink underline">
                Jira {decision.ticket.key}
              </a>
            ) : (
              <span className="font-medium">Ticket {decision.ticket.key}</span>
            )}{" "}
            <span className="text-xs text-ink-2">{decision.ticket.real ? "created in Jira" : "(simulated: Jira not configured)"}</span>
          </p>
        )}
        <button onClick={() => setDecision(null)} className="mt-3 text-xs text-ink-2 underline">
          Change decision
        </button>
      </div>
    );

  return (
    <div className="rounded-xl border border-line p-4">
      <h3 className="text-sm font-semibold text-ink">Your decision</h3>
      {mode === "edit" ? (
        <label className="mt-2 block text-xs text-ink-2">
          Action to create in Jira
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-line bg-surface p-2 text-sm text-ink" />
        </label>
      ) : mode === "dismiss" ? (
        <label className="mt-2 block text-xs text-ink-2">
          Why dismiss? (kept for the audit trail)
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. already handled with the client" className="mt-1 w-full rounded-lg border border-line bg-surface p-2 text-sm text-ink" />
        </label>
      ) : (
        <p className="mt-1 text-sm text-ink-2">{text}</p>
      )}
      {error && <p className="mt-2 rounded-lg bg-crit/10 px-3 py-2 text-xs text-crit-ink">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {mode === "dismiss" ? (
          <>
            <button disabled={busy} onClick={() => send("dismiss")} className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-ink hover:bg-surface-2 disabled:opacity-60">
              {busy ? "Saving…" : "Confirm dismiss"}
            </button>
            <button onClick={() => setMode("view")} className="px-2 text-sm text-ink-2">
              Cancel
            </button>
          </>
        ) : (
          <>
            <button disabled={busy || !text.trim()} onClick={() => send("approve")} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white shadow-sm disabled:opacity-60">
              {busy ? "Creating Jira task…" : mode === "edit" ? "Approve edited action" : "Approve"}
            </button>
            {mode !== "edit" && (
              <button onClick={() => setMode("edit")} className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-ink hover:bg-surface-2">
                Edit
              </button>
            )}
            <button onClick={() => setMode("dismiss")} className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-ink-2 hover:bg-surface-2">
              Dismiss
            </button>
          </>
        )}
      </div>
      <p className="mt-2 text-[11px] text-ink-2">Approve creates a task in this project&apos;s Jira board, labelled podpilot-action.</p>
    </div>
  );
}
