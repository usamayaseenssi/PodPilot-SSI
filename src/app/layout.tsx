import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Sans_Condensed } from "next/font/google";
import { Sidebar, type ShellData } from "@/components/shell/Sidebar";
import { Tour } from "@/components/Tour";
import { GuidedDemo } from "@/components/GuidedDemo";
import { ViewingBanner } from "@/components/ViewingBanner";
import { company } from "@/lib/data/seed";
import { ensureView } from "@/lib/view";
import { llmMode, llmProviderName } from "@/lib/llm";
import { projectHealth } from "@/lib/metrics";
import { teamLeads } from "@/lib/lead";
import { lastSync } from "@/lib/sync";
import "./globals.css";

export const metadata: Metadata = {
  title: "PodPilot",
  description: "Multi-agent AI chief of staff for delivery: a daily, evidence-checked view for Project Directors and team leads.",
};

export const dynamic = "force-dynamic";

// IBM Plex: an engineering-heritage UI family; the condensed width carries dense tables and chart labels.
const plex = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-plex", display: "swap" });
const plexCondensed = IBM_Plex_Sans_Condensed({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-condensed", display: "swap" });

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { data } = await ensureView();
  const live = llmMode() === "live";
  const shell: ShellData = {
    pds: company.people
      .filter((p) => p.role === "PD")
      .map((p) => ({
        id: p.id,
        name: p.name,
        projects: company.projects.filter((x) => x.pdId === p.id).map((x) => ({ id: x.id, name: x.name, status: projectHealth(x.id).computedStatus })),
      })),
    leads: teamLeads().map((l) => ({ id: l.lead.id, name: l.lead.name, projectId: l.project.id, projectName: l.project.name, pdId: l.project.pdId, status: projectHealth(l.project.id).computedStatus })),
    others: company.people
      .filter((p) => ["PM", "Principal Engineer"].includes(p.role) || ["eng-usman", "eng-hamza", "qa-sana"].includes(p.id))
      .map((p) => ({ id: p.id, name: p.name, role: p.role })),
    dataSource: data.source === "mongodb" ? "Data: MongoDB Atlas" : "Data: built-in sample",
    agentMode: live ? `Live agents · ${llmProviderName()}` : "Simulated agents",
    live,
    lastSync: (await lastSync())?.at ?? null,
  };
  return (
    <html lang="en" className={`${plex.variable} ${plexCondensed.variable}`} suppressHydrationWarning>
      <head>
        {/* Apply the saved theme before first paint (no flash). */}
        <script
          dangerouslySetInnerHTML={{
            __html: "try{var t=localStorage.getItem('pp_theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}",
          }}
        />
      </head>
      <body className="antialiased">
        <div className="lg:flex">
          <Sidebar data={shell} />
          <Tour />
          <GuidedDemo />
          <main className="min-w-0 flex-1">
            <ViewingBanner
              demoDate={new Date(`${company.today}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}
              pds={shell.pds.map(({ id, name }) => ({ id, name }))}
              leads={shell.leads.map(({ id, name, projectName }) => ({ id, name, projectName }))}
            />
            <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</div>
          </main>
        </div>
      </body>
    </html>
  );
}
