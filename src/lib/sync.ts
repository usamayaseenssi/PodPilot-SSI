// Jira → MongoDB sync. Pulls each seeded issue's live status and title from Jira and updates the
// stored record. Dates stay authoritative in MongoDB, except that an issue newly moved to Done in
// Jira is stamped as resolved today (so real changes show up in velocity and forecasts).
import { company } from "./data/seed";
import { getDb, mongoConfigured, invalidateCompany } from "./data/store";
import { jiraConfigured, searchLive } from "./jira";
import type { Issue, IssueStatus } from "./types";

export interface SyncReport {
  at: string;
  checked: number;
  changed: { id: string; key: string; field: string; from: string; to: string }[];
  errors: string[];
}

const toStatus = (jiraStatus: string, labels: string[]): IssueStatus => {
  const s = jiraStatus.toLowerCase();
  if (s === "done") return "Done";
  if (labels.includes("blocked")) return "Blocked";
  return s.includes("progress") ? "In Progress" : "To Do";
};

export async function syncFromJira(): Promise<SyncReport> {
  const report: SyncReport = { at: new Date().toISOString(), checked: 0, changed: [], errors: [] };
  if (!jiraConfigured() || !mongoConfigured()) {
    report.errors.push("Jira or MongoDB is not configured");
    return report;
  }
  const db = await getDb();
  const updates: { id: string; set: Partial<Issue> }[] = [];
  for (const p of company.projects.filter((x) => x.jira)) {
    try {
      const live = await searchLive(`project = ${p.jira!.key} AND labels = podpilot-seed`, 300);
      for (const li of live) {
        const id = li.labels.find((l) => l.startsWith("seed-"))?.slice(5);
        const issue = id && company.issues.find((i) => i.id === id);
        if (!issue) continue;
        report.checked++;
        const set: Partial<Issue> = {};
        const status = toStatus(li.status, li.labels);
        if (status !== issue.status && !(issue.status === "Blocked" && status === "To Do")) {
          set.status = status;
          if (status === "Done" && !issue.resolvedAt) set.resolvedAt = company.today;
          if (status === "In Progress" && !issue.startedAt) set.startedAt = company.today;
          report.changed.push({ id: issue.id, key: li.key, field: "status", from: issue.status, to: status });
        }
        if (li.summary !== issue.title) {
          set.title = li.summary;
          report.changed.push({ id: issue.id, key: li.key, field: "title", from: issue.title, to: li.summary });
        }
        if (Object.keys(set).length) updates.push({ id: issue.id, set });
      }
    } catch (e) {
      report.errors.push(`${p.name}: ${(e as Error).message.slice(0, 120)}`);
    }
  }
  if (updates.length) await db.collection<Issue>("issues").bulkWrite(updates.map((u) => ({ updateOne: { filter: { id: u.id }, update: { $set: u.set } } })));
  await db.collection("meta").updateOne({ _id: "sync" as never }, { $set: { ...report } }, { upsert: true });
  invalidateCompany();
  return report;
}

export async function lastSync(): Promise<SyncReport | null> {
  if (!mongoConfigured()) return null;
  try {
    return (await (await getDb()).collection("meta").findOne({ _id: "sync" as never }, { projection: { _id: 0 } })) as SyncReport | null;
  } catch {
    return null;
  }
}
