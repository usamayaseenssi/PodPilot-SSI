"use client";

// Interactive architecture diagrams (built with Archify from the repository, every box linked to the
// code behind it). Each is a standalone page in /public/architecture, shown here one at a time.
import { useState } from "react";

export interface Diagram {
  id: string;
  label: string;
  file: string;
  caption: string;
}

export function DiagramViewer({ diagrams }: { diagrams: Diagram[] }) {
  const [active, setActive] = useState(diagrams[0].id);
  const d = diagrams.find((x) => x.id === active) ?? diagrams[0];
  return (
    <section className="card min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div role="tablist" aria-label="Diagram" className="-mx-1 flex gap-1 overflow-x-auto">
          {diagrams.map((x) => (
            <button
              key={x.id}
              role="tab"
              aria-selected={x.id === active}
              aria-controls="diagram-frame"
              onClick={() => setActive(x.id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-sm ${x.id === active ? "bg-accent-wash font-medium text-accent-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink"}`}
            >
              {x.label}
            </button>
          ))}
        </div>
        <a href={d.file} target="_blank" rel="noreferrer" className="shrink-0 text-sm font-medium text-accent-ink hover:underline">
          Open full screen
        </a>
      </div>
      <p className="px-4 pt-3 text-xs text-pretty text-ink-2">{d.caption}</p>
      <iframe
        id="diagram-frame"
        key={d.id}
        src={d.file}
        title={d.label}
        loading="lazy"
        className="mt-2 block h-[78vh] min-h-[560px] w-full border-0 bg-surface"
      />
    </section>
  );
}
