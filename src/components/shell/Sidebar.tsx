"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

export interface ShellData {
  pds: { id: string; name: string; projects: { id: string; name: string; status: "Green" | "Amber" | "Red" }[] }[];
  /** Tech leads: each has a team view for their project. */
  leads: { id: string; name: string; projectId: string; projectName: string; pdId: string; status: "Green" | "Amber" | "Red" }[];
  /** PMs and engineers: their view is their person page. */
  others: { id: string; name: string; role: string }[];
  dataSource: string;
  agentMode: string;
  live: boolean;
  lastSync?: string | null;
}

function ThemeToggle() {
  const [theme, setTheme] = useState<string>("system");
  useEffect(() => {
    try {
      setTheme(localStorage.getItem("pp_theme") ?? "system");
    } catch {}
  }, []);
  const set = (t: string) => {
    setTheme(t);
    try {
      if (t === "system") {
        localStorage.removeItem("pp_theme");
        delete document.documentElement.dataset.theme;
      } else {
        localStorage.setItem("pp_theme", t);
        document.documentElement.dataset.theme = t;
      }
    } catch {}
  };
  return (
    <div className="flex overflow-hidden rounded-lg border border-line text-[11px]" role="group" aria-label="Theme">
      {["system", "light", "dark"].map((t) => (
        <button key={t} onClick={() => set(t)} aria-pressed={theme === t} className={`flex-1 px-2 py-1 capitalize ${theme === t ? "bg-surface-2 font-medium text-ink" : "text-ink-2 hover:text-ink"}`}>
          {t}
        </button>
      ))}
    </div>
  );
}

function SyncButton({ lastSync }: { lastSync?: string | null }) {
  const router = useRouter();
  const [state, setState] = useState<{ busy?: boolean; note?: string }>({});
  async function sync() {
    setState({ busy: true });
    const r = await fetch("/api/sync", { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setState({ note: r.ok ? `${j.changed?.length ?? 0} change(s) from Jira` : j.error ?? "Sync failed" });
    router.refresh();
  }
  return (
    <div className="mt-1.5 flex items-center justify-between gap-2">
      <span>{state.note ?? (lastSync ? `Jira synced ${new Date(lastSync).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" })}` : "Jira not synced yet")}</span>
      <button onClick={sync} disabled={state.busy} className="rounded border border-line px-1.5 py-0.5 text-[10px] font-medium text-ink hover:bg-surface disabled:opacity-60">
        {state.busy ? "Syncing…" : "Sync now"}
      </button>
    </div>
  );
}

const STATUS_DOT = { Green: "bg-good", Amber: "bg-warn", Red: "bg-crit" } as const;

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const ICONS = {
  overview: "M3 12l9-8 9 8M5 10v10h14V10",
  projects: "M3 7h18M3 12h18M3 17h12",
  people: "M16 19v-1a4 4 0 00-4-4H8a4 4 0 00-4 4v1M10 10a3 3 0 100-6 3 3 0 000 6zM20 19v-1a3 3 0 00-2-2.8M16 4.2a3 3 0 010 5.6",
  blockers: "M12 9v4M12 17h.01M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z",
  agents: "M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1M12 8a4 4 0 100 8 4 4 0 000-8z",
  portfolio: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  help: "M12 18h.01M9.1 9a3 3 0 015.8 1c0 2-3 2.5-3 4.5M12 22a10 10 0 100-20 10 10 0 000 20z",
  whatif: "M4 4h6v6H4zM14 14h6v6h-6zM10 7h4a3 3 0 013 3v4M7 10v4a3 3 0 003 3h4",
  report: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  proof: "M9 12l2 2 4-4M12 22a10 10 0 100-20 10 10 0 000 20z",
  meetings: "M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2zM8 9h8M8 13h5",
  architecture: "M4 4h6v5H4zM14 4h6v5h-6zM9 15h6v5H9zM7 9v3h10V9M12 12v3",
};

function NavItem({ href, label, icon, active, badge }: { href: string; label: string; icon: string; active: boolean; badge?: ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
        active ? "bg-accent-wash font-medium text-accent-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
      }`}
    >
      <Icon d={icon} />
      <span className="flex-1 truncate">{label}</span>
      {badge}
    </Link>
  );
}

export function Sidebar({ data }: { data: ShellData }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Desktop only: collapse the sidebar to a slim rail. Remembered per browser.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("pp_sidebar_collapsed") === "1");
    } catch {}
  }, []);
  const toggleSidebar = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem("pp_sidebar_collapsed", c ? "0" : "1");
      } catch {}
      return !c;
    });

  const pdMatch = /^\/pd\/([^/]+)/.exec(path);
  const lead = data.leads.find((l) => l.id === /^\/lead\/([^/]+)/.exec(path)?.[1]);
  const pd = data.pds.find((p) => p.id === (pdMatch?.[1] ?? lead?.pdId)) ?? data.pds[0];
  const personMatch = /^\/people\/([^/]+)/.exec(path);
  const viewing = lead ? `lead:${lead.id}` : personMatch && data.others.some((o) => o.id === personMatch[1]) ? `person:${personMatch[1]}` : `pd:${pd.id}`;
  const base = `/pd/${pd.id}`;
  const leadBase = lead ? `/lead/${lead.id}` : "";

  const nav = (
    <div className="flex h-full flex-col">
      <Link href="/" className="flex items-center gap-2.5 px-3 pt-1 pb-5" onClick={() => setOpen(false)}>
        <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-sm font-bold text-white shadow-sm">P</span>
        <span>
          <span className="block text-[15px] leading-tight font-semibold text-ink">PodPilot</span>
          <span className="block text-[11px] leading-tight text-ink-2">Aurora Tech Partners</span>
        </span>
      </Link>

      <label className="mb-4 block px-1">
        <span className="mb-1 block px-2 text-[11px] font-medium text-ink-2">Viewing as</span>
        <select
          value={viewing}
          onChange={(e) => {
            const [role, id] = e.target.value.split(":");
            setOpen(false);
            router.push(role === "lead" ? `/lead/${id}` : role === "person" ? `/people/${id}` : `/pd/${id}`);
          }}
          className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink shadow-xs focus:border-accent"
        >
          <optgroup label="Project Directors">
            {data.pds.map((p) => (
              <option key={p.id} value={`pd:${p.id}`}>
                {p.name} · PD
              </option>
            ))}
          </optgroup>
          <optgroup label="Team leads">
            {data.leads.map((l) => (
              <option key={l.id} value={`lead:${l.id}`}>
                {l.name} · {l.projectName} lead
              </option>
            ))}
          </optgroup>
          <optgroup label="PMs & engineers">
            {data.others.map((o) => (
              <option key={o.id} value={`person:${o.id}`}>
                {o.name} · {o.role}
              </option>
            ))}
          </optgroup>
        </select>
      </label>

      <nav className="space-y-0.5" aria-label="Main" onClick={() => setOpen(false)}>
        {lead ? (
          <>
            <NavItem href={leadBase} label="My team today" icon={ICONS.overview} active={path === leadBase} />
            <NavItem href={`${leadBase}#requests`} label="Client requests" icon={ICONS.meetings} active={false} />
            <NavItem href={`${leadBase}#stuck`} label="Stuck work" icon={ICONS.blockers} active={false} />
            <NavItem href={`${leadBase}#reviews`} label="Review queue" icon={ICONS.report} active={false} />
            <NavItem href={`${leadBase}#team`} label="Team load & leave" icon={ICONS.people} active={false} />
            <NavItem
              href={`/pd/${lead.pdId}/projects/${lead.projectId}`}
              label={`${lead.projectName} project`}
              icon={ICONS.projects}
              active={false}
              badge={<span className={`size-2 rounded-full ${STATUS_DOT[lead.status]}`} aria-hidden="true" />}
            />
          </>
        ) : (
          <>
            <NavItem href={base} label="Overview" icon={ICONS.overview} active={path === base} />
            <NavItem href={`${base}/projects`} label="Projects" icon={ICONS.projects} active={path.startsWith(`${base}/projects`)} />
            <NavItem href={`${base}/people`} label="People & skills" icon={ICONS.people} active={path === `${base}/people`} />
            <NavItem href={`${base}/blockers`} label="Blockers" icon={ICONS.blockers} active={path === `${base}/blockers`} />
            <NavItem href={`${base}/agents`} label="Agent team" icon={ICONS.agents} active={path === `${base}/agents`} />
            <NavItem href={`${base}/meetings`} label="Client meetings" icon={ICONS.meetings} active={path === `${base}/meetings`} />
            <NavItem href={`${base}/what-if`} label="What-If" icon={ICONS.whatif} active={path === `${base}/what-if`} />
            <NavItem href={`${base}/reports`} label="Status reports" icon={ICONS.report} active={path.startsWith(`${base}/reports`)} />
          </>
        )}
      </nav>

      {!lead && (
        <div className="mt-6">
          <div className="px-3 pb-1.5 text-[11px] font-medium text-ink-2">Projects</div>
          <div className="space-y-0.5" onClick={() => setOpen(false)}>
            {pd.projects.map((p) => {
              const href = `${base}/projects/${p.id}`;
              return (
                <Link
                  key={p.id}
                  href={href}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm ${path === href ? "bg-surface-2 font-medium text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink"}`}
                >
                  <span className={`size-2 rounded-full ${STATUS_DOT[p.status]}`} aria-hidden="true" />
                  <span className="flex-1">{p.name}</span>
                  <span className="text-[11px] text-ink-2">{p.status}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-auto space-y-2 pt-6">
        <NavItem href="/architecture" label="Architecture" icon={ICONS.architecture} active={path === "/architecture"} />
        <NavItem href="/proof" label="Proof & accuracy" icon={ICONS.proof} active={path === "/proof"} />
        <button onClick={() => window.dispatchEvent(new Event("podpilot:tour"))} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink">
          <Icon d={ICONS.help} />
          Take the tour
        </button>
        <ThemeToggle />
        <div className="rounded-lg border border-line bg-surface-2 p-3 text-[11px] leading-relaxed text-ink-2">
          <div className="flex items-center gap-1.5">
            <span className={`size-1.5 rounded-full ${data.live ? "bg-good" : "bg-warn"}`} aria-hidden="true" />
            <span className="font-medium text-ink">{data.agentMode}</span>
          </div>
          <div>{data.dataSource}</div>
          <div>Fictional demo data</div>
          <SyncButton lastSync={data.lastSync} />
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface/90 px-4 py-2.5 backdrop-blur lg:hidden">
        <Link href="/" className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-lg bg-accent text-xs font-bold text-white">P</span>
          <span className="font-semibold text-ink">PodPilot</span>
        </Link>
        <button onClick={() => setOpen(true)} className="rounded-lg border border-line px-3 py-1.5 text-sm text-ink" aria-label="Open menu" aria-expanded={open}>
          Menu
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-ink/30" onClick={() => setOpen(false)} aria-label="Close menu" />
          <aside className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-surface p-4 shadow-xl">{nav}</aside>
        </div>
      )}
      {/* Desktop sidebar, collapsible to a slim rail */}
      {collapsed ? (
        <aside className="sticky top-0 hidden h-dvh w-14 shrink-0 flex-col items-center gap-3 border-r border-line bg-surface py-4 lg:flex">
          <button
            onClick={toggleSidebar}
            className="rounded-lg border border-line p-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink"
            aria-label="Open sidebar"
            aria-expanded={false}
            title="Open sidebar"
          >
            <Icon d="M9 6l6 6-6 6" />
          </button>
          <Link href="/" className="flex size-8 items-center justify-center rounded-lg bg-accent text-sm font-bold text-white shadow-sm" aria-label="PodPilot home">
            P
          </Link>
        </aside>
      ) : (
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 overflow-y-auto border-r border-line bg-surface p-4 lg:block">
          <button
            onClick={toggleSidebar}
            className="absolute top-4 right-3 rounded-lg border border-line p-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink"
            aria-label="Close sidebar"
            aria-expanded={true}
            title="Close sidebar"
          >
            <Icon d="M15 6l-6 6 6 6" />
          </button>
          {nav}
        </aside>
      )}
    </>
  );
}
