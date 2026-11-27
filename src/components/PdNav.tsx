import { company } from "@/lib/data/seed";

/** Fixed categorical order per PD: their projects take colour slots s1, s2, s3… in portfolio order. */
export function projectColors(pdId: string) {
  return company.projects.filter((p) => p.pdId === pdId).map((p, i) => ({ id: p.id, name: p.name, color: `var(--s${i + 1})` }));
}
