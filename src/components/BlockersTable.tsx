"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Blocker } from "@/lib/charts";

const KIND_ICON: Record<Blocker["kind"], string> = {
  "Overdue dependency": "⛔",
  "Critical bug": "✖",
  "Waiting for review": "⏳",
  Blocked: "⛔",
};

type Key = "age" | "kind" | "project" | "owner";

/** Sortable, filterable list of everything stopping work. Ids open the real Jira issue or PR. */
export function BlockersTable({ rows, names, projects }: { rows: Blocker[]; names: Record<string, string>; projects: Record<string, string> }) {
  const [sort, setSort] = useState<{ key: Key; desc: boolean }>({ key: "age", desc: true });
  const [kind, setKind] = useState<string>("All");
  const kinds = ["All", ...new Set(rows.map((r) => r.kind))];
  const shown = useMemo(() => {
    const f = rows.filter((r) => kind === "All" || r.kind === kind);
    const val = (r: Blocker) => (sort.key === "age" ? (r.ageDays ?? -1) : sort.key === "kind" ? r.kind : sort.key === "project" ? projects[r.projectId] : names[r.ownerId] ?? r.ownerId);
    return [...f].sort((a, b) => {
      const x = val(a), y = val(b);
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return sort.desc ? -c : c;
    });
  }, [rows, kind, sort, names, projects]);

  const head = (key: Key, label: string, align = "text-left") => (
    <th className={`py-1.5 font-medium ${align}`} aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : "none"}>
      <button onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key === "age" }))} className="hover:text-ink">
        {label} {sort.key === key ? (sort.desc ? "↓" : "↑") : ""}
      </button>
    </th>
  );

  if (!rows.length) return <p className="text-sm text-ink-2">Nothing is blocking work right now.</p>;
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label="Filter by type">
        {kinds.map((k) => (
          <button
            key={k}
            onClick={() => setKind(k)}
            aria-pressed={kind === k}
            className={`rounded-full border px-2.5 py-0.5 text-xs ${kind === k ? "border-accent bg-accent-wash text-accent-ink" : "border-line text-ink-2 hover:text-ink"}`}
          >
            {k} {k === "All" ? rows.length : rows.filter((r) => r.kind === k).length}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="condensed tabular w-full min-w-[560px] text-left text-sm [&_td]:pr-3 [&_td]:align-top [&_th]:pr-3">
          <thead className="text-xs text-ink-2">
            <tr className="border-b border-line">
              {head("kind", "Type")}
              <th className="py-1.5 font-medium">Item</th>
              {head("project", "Project")}
              {head("owner", "Owner")}
              {head("age", "Age", "text-right")}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className="border-b border-line last:border-0">
                <td className="py-2 whitespace-nowrap text-ink">
                  <span aria-hidden="true" className={r.kind === "Waiting for review" ? "text-warn-ink" : "text-crit-ink"}>
                    {KIND_ICON[r.kind]}
                  </span>{" "}
                  {r.kind}
                </td>
                <td className="max-w-[280px]">
                  {r.url ? (
                    <a href={r.url} title={r.url.includes("atlassian.net") ? "Opens the private demo Jira site (sign-in needed)" : undefined} target="_blank" rel="noreferrer" className="font-medium text-accent-ink underline-offset-2 hover:underline">
                      {r.id}
                    </a>
                  ) : (
                    <span className="font-medium text-ink">{r.id}</span>
                  )}{" "}
                  <span className="text-ink-2">{r.title}</span>
                </td>
                <td className="text-ink-2">{projects[r.projectId]}</td>
                <td>
                  <Link href={`/people/${r.ownerId}`} className="text-ink-2 hover:text-accent-ink">
                    {names[r.ownerId] ?? r.ownerId}
                  </Link>
                </td>
                <td className="text-right text-ink">{r.ageDays === null ? "open" : `${r.ageDays}d`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
