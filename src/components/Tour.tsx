"use client";

// 60-second guided tour that follows the role being viewed (PD or team lead). Shown on the first visit;
// restart from the sidebar ("Take the tour"). Each step can open the page it talks about.
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

type Step = { title: string; text: string; href: string };

function stepsFor(path: string): Step[] {
  const pd = /^\/pd\/([^/#]+)/.exec(path)?.[1];
  if (pd)
    return [
      { title: "Today's brief", text: "The agent team runs every morning at 08:00 and on demand. Top risks, next steps and what the agents did, all from Jira, GitHub, people, effort hours and client comms.", href: `/pd/${pd}` },
      { title: "Needs your attention", text: "Every issue with WHY (from the data) and a FIX. Click one to see the evidence chain and Approve, Edit or Dismiss; Approve creates a real Jira task.", href: `/pd/${pd}` },
      { title: "How status is calculated", text: "Red, Amber and Green come from 8 fixed rules on the records. Each project shows which rules fired, so you can check any status by hand.", href: `/pd/${pd}#status-rules` },
      { title: "Why it's late", text: "Each project shows the measured causes of a slip and recovery options checked with the forecast, plus skill coverage and who could help.", href: `/pd/${pd}/projects` },
      { title: "Borrow help from another PD", text: "When the best fix is someone with free time on another PD's project, send a request. That PD approves in their own inbox, and your forecast and staffing update.", href: `/pd/${pd}/projects` },
      { title: "Watch the agents", text: "13 agents: analysts in parallel, interviews with the team, an Evidence Critic that rejects unsupported claims. Throw a curveball and watch them re-plan.", href: `/pd/${pd}/agents` },
    ];
  const lead = /^\/lead\/([^/#]+)/.exec(path)?.[1];
  if (lead)
    return [
      { title: "Your team today", text: "What needs you on your project: each item has the reason from the data and a suggested fix. The same facts your PD sees.", href: `/lead/${lead}` },
      { title: "Stuck work", text: "Blocked items, overdue client dependencies, and anything in progress for more than 5 days, oldest first, with Jira links.", href: `/lead/${lead}#stuck` },
      { title: "Review queue, load and leave", text: "Pull requests waiting longest, who reviews most, who is booked over 100%, and leave coming up.", href: `/lead/${lead}#reviews` },
    ];
  return [
    { title: "Welcome to PodPilot", text: "An AI chief of staff for delivery. This page explains the problem and how PodPilot solves it; then open a PD or team lead dashboard.", href: "/" },
    { title: "Start with a PD", text: "Daniel has two late projects and a status report that hides risk: a good first stop.", href: "/pd/pd-daniel" },
  ];
}

export function Tour() {
  const path = usePathname();
  const router = useRouter();
  const steps = useMemo(() => stepsFor(path), [path]);
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);

  useEffect(() => {
    try {
      // Not on the landing page: there "Start here" is the one first step.
      if (window.location.pathname !== "/" && !localStorage.getItem("pp_tour_done_v2")) setOpen(true);
    } catch {}
    const start = () => {
      setI(0);
      setOpen(true);
    };
    // The "Start here" guide replaces the tour while it runs.
    const stop = () => setOpen(false);
    window.addEventListener("podpilot:tour", start);
    window.addEventListener("podpilot:guide", stop);
    return () => {
      window.removeEventListener("podpilot:tour", start);
      window.removeEventListener("podpilot:guide", stop);
    };
  }, []);

  const close = () => {
    setOpen(false);
    try {
      localStorage.setItem("pp_tour_done_v2", "1");
    } catch {}
  };

  if (!open) return null;
  const s = steps[Math.min(i, steps.length - 1)];
  const go = (n: number) => {
    setI(n);
    if (steps[n] && steps[n].href.split("#")[0] !== path) router.push(steps[n].href);
  };

  return (
    <div role="dialog" aria-label="Guided tour" className="card fixed right-4 bottom-4 z-50 w-[min(360px,calc(100vw-2rem))] p-4 shadow-xl">
      <div className="flex items-center justify-between text-[11px] text-ink-2">
        <span>
          Tour · step {i + 1} of {steps.length}
        </span>
        <button onClick={close} className="underline">
          Skip
        </button>
      </div>
      <h2 className="mt-1 text-[15px] font-semibold text-ink">{s.title}</h2>
      <p className="mt-1 text-sm text-ink-2">{s.text}</p>
      <div className="mt-3 flex gap-1" aria-hidden="true">
        {steps.map((_, n) => (
          <span key={n} className={`h-1 flex-1 rounded-full ${n <= i ? "bg-accent" : "bg-surface-2"}`} />
        ))}
      </div>
      <div className="mt-3 flex justify-between">
        <button onClick={() => go(Math.max(0, i - 1))} disabled={i === 0} className="rounded-lg border border-line px-3 py-1.5 text-sm text-ink disabled:opacity-40">
          Back
        </button>
        {i < steps.length - 1 ? (
          <button onClick={() => go(i + 1)} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white">
            Next
          </button>
        ) : (
          <button onClick={close} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white">
            Done
          </button>
        )}
      </div>
    </div>
  );
}
