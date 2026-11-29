"use client";

// Landing-page showcase: this morning's saved run for Daniel, replayed in the agent office on a loop.
// It only reads the saved run (no model call) and plays only while it is on screen.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AgentOffice } from "@/components/AgentOffice";
import type { AgentEvent } from "@/lib/types";

export function AgentShowcase({ pdId, pdName }: { pdId: string; pdName: string }) {
  const [events, setEvents] = useState<AgentEvent[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(false);
  const [still, setStill] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch(`/api/runs/latest?role=PD&id=${pdId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((run: { events?: AgentEvent[] } | null) => (run?.events?.length ? setEvents(run.events) : setFailed(true)))
      .catch(() => setFailed(true));
  }, [pdId]);

  useEffect(() => {
    try {
      setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch {}
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return setVisible(true);
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={box} className="card overflow-hidden p-4 sm:p-5">
      {events ? (
        <AgentOffice events={events} live={false} running={false} pdName={pdName} showcase active={visible} still={still} />
      ) : failed ? (
        <div className="flex aspect-[672/404] items-center justify-center text-center text-sm text-ink-2">
          <p>
            No saved run to replay yet.{" "}
            <Link href={`/pd/${pdId}/agents`} className="font-medium text-accent-ink hover:underline">
              Run the agents in the War Room
            </Link>
          </p>
        </div>
      ) : (
        <div className="aspect-[672/404] animate-pulse rounded-xl bg-surface-2/60" aria-label="Loading the agent office" />
      )}
    </div>
  );
}
