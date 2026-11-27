// Calendar helpers on ISO dates (YYYY-MM-DD, UTC). One place, used everywhere.
export const DAY_MS = 86_400_000;

export const addDays = (iso: string, days: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export const daysBetween = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);
