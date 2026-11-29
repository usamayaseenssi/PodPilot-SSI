"use client";

// "Start here": a guided path through the demo for someone who has a few minutes. Each step opens the
// right page, highlights the part that matters and offers one action that clicks the real button
// (nothing is faked). Steps use saved runs and sample data, so nobody waits for a live model run
// unless they choose to. Progress is kept in the browser, so it survives page changes.
import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

/** clicks: real buttons, in order. waitFor: what appears once the action has really finished. */
type Action = { label: string; clicks: string[]; waitFor?: string; done: string } | { label: string; href: string };
interface Step {
  title: string;
  text: string;
  href: string;
  highlight: string;
  action?: Action;
}

export const GUIDE_STEPS: Step[] = [
  {
    title: "The morning brief",
    text: "At 08:00 the agents read Jira, GitHub, staffing, timesheets and client notes. Daniel's brief: Nova and Atlas will land late, why, and fixes already tested against the forecast. Every claim was checked by the Evidence Critic.",
    href: "/pd/pd-daniel",
    highlight: "brief",
  },
  {
    title: "A late project, as a range",
    text: "Atlas lands between the likely (P50) and the 85% date, from 10,000 simulations of the team's real pace: 8 days after its due date. The Red status comes from fixed rules you can check further down the page.",
    href: "/pd/pd-daniel/projects/atlas",
    highlight: "forecast",
  },
  {
    title: "Watch the agents work",
    text: "Replay this morning's run: six analysts in parallel, the Chaser interviewing owners of stuck work, and the Critic sending a claim back. Running live instead uses the model and may queue behind other visitors.",
    href: "/pd/pd-daniel/agents",
    highlight: "war-room",
    action: { label: "Replay this morning's run", clicks: ['[data-guide-action="replay"]'], done: "Replaying. Use Pause or 4× in the office to control it." },
  },
  {
    title: "A client asks for something new",
    text: "Ayesha pastes notes from a call with Kestrel. The agents type each request, quote the exact sentence and show what it does to the delivery date before anything is sent.",
    href: "/pd/pd-ayesha/meetings",
    highlight: "meeting-form",
    action: { label: "Paste a sample note and draft it", clicks: ['[data-guide-action="use-sample"]', '[data-guide-action="draft"]'], waitFor: '[data-guide="meeting-form"] li', done: "Drafted. Each request is now in the Phoenix lead's inbox." },
  },
  {
    title: "The team lead plans and approves",
    text: "Iqra, the Phoenix lead, accepts a request. The Planner breaks it into sub-tasks with hours per phase, and the Assignment agent suggests a person the code already vetted for load, leave and skill. Approve creates the Jira tickets.",
    href: "/lead/p-12#requests",
    highlight: "requests",
    action: { label: "Accept and plan the first request", clicks: ['[data-guide-action="accept"]'], waitFor: '[data-guide-action="approve-tickets"]', done: "Planned. Check the people and dates; where no one qualifies, pick someone yourself (approval waits for it). Then Approve creates the tickets." },
  },
  {
    title: "Borrow a QA from another PD",
    text: "Atlas could recover with Sana, who is 60% free on Omar's project. Only Omar can say yes. Approving creates the Jira task and applies the move to your session, so Atlas's forecast updates.",
    href: "/pd/pd-omar",
    highlight: "lending",
    action: { label: "Approve the loan as Omar", clicks: ['[data-guide-action="approve-loan"]'], waitFor: '[data-guide="lending"] [data-guide-result="approved"]', done: "Approved. Open Daniel's overview: Atlas is now forecast on time." },
  },
  {
    title: "Report the week to the client",
    text: "The client report is drafted from the same data for this week, last week or the month. Edit, approve, done. To see how accuracy is measured, open the Proof page; for how it is built, the Architecture page.",
    href: "/pd/pd-daniel/reports/atlas",
    highlight: "report",
    action: { label: "Open the Proof page", href: "/proof" },
  },
];

const KEY = "pp_guide_v1";
const read = (): number | null => {
  try {
    const v = localStorage.getItem(KEY);
    return v === null ? null : Math.max(0, Math.min(GUIDE_STEPS.length - 1, Number(v) || 0));
  } catch {
    return null;
  }
};
const write = (n: number | null) => {
  try {
    if (n === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(n));
  } catch {}
};

/** Start the guide from anywhere (the landing page button, the banner). */
export function startGuide(router: { push: (href: string) => void }) {
  write(0);
  try {
    localStorage.setItem("pp_tour_done_v2", "1");
  } catch {}
  window.dispatchEvent(new Event("podpilot:guide"));
  router.push(GUIDE_STEPS[0].href);
}

const pathOf = (href: string) => href.split("#")[0];

export function GuidedDemo() {
  const path = usePathname();
  const router = useRouter();
  const [step, setStep] = useState<number | null>(null);
  const [note, setNote] = useState<string>("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setStep(read());
    const sync = () => setStep(read());
    window.addEventListener("podpilot:guide", sync);
    return () => window.removeEventListener("podpilot:guide", sync);
  }, []);

  const s = step === null ? null : GUIDE_STEPS[step];
  const onPage = !!s && path === pathOf(s.href);

  // Highlight the step's element once it has rendered (some panels load their data after mount).
  useEffect(() => {
    if (!s || !onPage) return;
    let el: Element | null = null;
    let tries = 0;
    const find = () => {
      el = document.querySelector(`[data-guide="${s.highlight}"]`);
      if (el) {
        el.classList.add("guide-target");
        el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      } else if (tries++ < 48) timer = setTimeout(find, 250);
    };
    let timer = setTimeout(find, 150);
    return () => {
      clearTimeout(timer);
      (el as Element | null)?.classList.remove("guide-target");
    };
  }, [s, onPage]);

  const go = useCallback(
    (n: number | null) => {
      setNote("");
      write(n);
      setStep(n);
      if (n !== null && path !== pathOf(GUIDE_STEPS[n].href)) router.push(GUIDE_STEPS[n].href);
    },
    [path, router],
  );

  async function act(a: Action) {
    if ("href" in a) return router.push(a.href);
    setBusy(true);
    setNote("");
    for (const sel of a.clicks) {
      let el: HTMLElement | null = null;
      for (let t = 0; t < 20 && !el; t++) {
        el = document.querySelector<HTMLElement>(sel);
        if (!el || (el as HTMLButtonElement).disabled) {
          el = null;
          await new Promise((r) => setTimeout(r, 250));
        }
      }
      if (!el) {
        setBusy(false);
        return setNote("That button isn't on the page right now (already done, or the panel is still loading). You can continue with Next.");
      }
      el.click();
      await new Promise((r) => setTimeout(r, 400));
    }
    // Agents may still be working (a model call or two): report done only once the result shows.
    if (a.waitFor) {
      for (let t = 0; t < 240 && !document.querySelector(a.waitFor); t++) await new Promise((r) => setTimeout(r, 250));
      if (!document.querySelector(a.waitFor)) {
        setBusy(false);
        return setNote("Still working. The result will appear on the page; you can continue with Next.");
      }
    }
    setBusy(false);
    setNote(a.done);
  }

  if (!s || step === null) return null;
  return (
    <div role="dialog" aria-label="Guided demo" className="card fixed inset-x-3 bottom-3 z-50 p-4 shadow-xl sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[380px]">
      <div className="flex items-center justify-between text-[11px] text-ink-2">
        <span>
          Start here · step {step + 1} of {GUIDE_STEPS.length}
        </span>
        <button onClick={() => go(null)} className="underline">
          Exit guide
        </button>
      </div>
      <h2 className="mt-1 text-[15px] font-semibold text-ink">{s.title}</h2>
      <p className="mt-1 text-sm text-pretty text-ink-2">{s.text}</p>
      {onPage ? (
        s.action && (
          <button onClick={() => act(s.action!)} disabled={busy} className="mt-3 w-full rounded-lg border border-accent bg-accent-wash px-3 py-2 text-sm font-medium text-accent-ink disabled:opacity-60">
            {busy ? "Working…" : s.action.label}
          </button>
        )
      ) : (
        <button onClick={() => router.push(s.href)} className="mt-3 w-full rounded-lg border border-accent bg-accent-wash px-3 py-2 text-sm font-medium text-accent-ink">
          Go to this step
        </button>
      )}
      {note && (
        <p role="status" className="mt-2 text-xs text-ink">
          {note}
        </p>
      )}
      <div className="mt-3 flex gap-1" aria-hidden="true">
        {GUIDE_STEPS.map((_, n) => (
          <span key={n} className={`h-1 flex-1 rounded-full ${n <= step ? "bg-accent" : "bg-surface-2"}`} />
        ))}
      </div>
      <div className="mt-3 flex justify-between">
        <button onClick={() => go(Math.max(0, step - 1))} disabled={step === 0} className="rounded-lg border border-line px-3 py-1.5 text-sm text-ink disabled:opacity-40">
          Back
        </button>
        {step < GUIDE_STEPS.length - 1 ? (
          <button onClick={() => go(step + 1)} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white">
            Next
          </button>
        ) : (
          <button onClick={() => go(null)} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white">
            Finish
          </button>
        )}
      </div>
    </div>
  );
}
