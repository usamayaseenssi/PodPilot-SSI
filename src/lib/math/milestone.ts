import { company } from "../data/seed";
import type { Milestone } from "../types";

/** The milestone a project is working towards now (the next one due, or the last one). */
export function activeMilestone(projectId: string): Milestone {
  const ms = company.milestones.filter((m) => m.projectId === projectId).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return ms.find((m) => m.dueDate >= company.today) ?? ms[ms.length - 1];
}
