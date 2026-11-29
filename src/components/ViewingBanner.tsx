"use client";

// A slim line on every page: who you are viewing as, the fixed demo date, and the three things a
// visitor needs at any moment: start the guided demo, change role, or reset their own changes.
import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { startGuide } from "@/components/GuidedDemo";

export function ViewingBanner({ demoDate, pds, leads }: { demoDate: string; pds: { id: string; name: string }[]; leads: { id: string; name: string; projectName: string }[] }) {
  const path = usePathname();
  const router = useRouter();
  const [state, setState] = useState<"" | "busy" | "done">("");
  const [, kind, id] = path.split("/");
  const pd = kind === "pd" ? pds.find((p) => p.id === id) : undefined;
  const lead = kind === "lead" ? leads.find((l) => l.id === id) : undefined;
  const who = pd ? `${pd.name} (PD)` : lead ? `${lead.name} (${lead.projectName} lead)` : null;

  async function reset() {
    setState("busy");
    await fetch("/api/session", { method: "DELETE" }).catch(() => {});
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith("podpilot.run.")) localStorage.removeItem(k);
    } catch {}
    setState("done");
    router.refresh();
    setTimeout(() => setState(""), 2500);
  }

  return (
    <div className="border-b border-line bg-surface/80 text-xs text-ink-2">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5 sm:px-6 lg:px-8">
        <span>
          {who ? (
            <>
              Viewing as <strong className="font-medium text-ink">{who}</strong>
            </>
          ) : (
            "Fictional demo company"
          )}{" "}
          · demo date {demoDate}
          <span className="hidden md:inline"> · Jira links open a private demo site (sign-in needed); ticket details are shown here</span>
        </span>
        <span className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1">
          <button onClick={() => startGuide(router)} className="font-medium text-accent-ink hover:underline">
            Start here
          </button>
          <Link href="/#dashboards" className="hover:text-ink hover:underline">
            Change role
          </Link>
          <button onClick={reset} disabled={state === "busy"} title="Clears only the changes you made in this browser" className="hover:text-ink hover:underline disabled:opacity-60">
            {state === "busy" ? "Resetting…" : state === "done" ? "Reset done" : "Reset my demo"}
          </button>
        </span>
      </div>
    </div>
  );
}
