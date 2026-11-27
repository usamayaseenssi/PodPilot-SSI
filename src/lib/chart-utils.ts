// Small pure helpers shared by server pages and client charts.

/** Average of the last three weeks, shown as the dashed reference line on velocity charts. */
export const threeWeekAvg = (rows: { points: number }[]) => {
  const last3 = rows.slice(-3);
  return Math.round((last3.reduce((s, r) => s + r.points, 0) / Math.max(1, last3.length)) * 10) / 10;
};
