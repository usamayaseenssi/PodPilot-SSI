// Radial gauge (270° arc). Server-safe SVG; the value is always shown as text next to the arc.
export function Gauge({ value, max = 100, size = 96, label, unit = "%", danger = 100, warn = 85 }: { value: number; max?: number; size?: number; label: string; unit?: string; danger?: number; warn?: number }) {
  const r = 38;
  const c = 2 * Math.PI * r;
  const arc = c * 0.75;
  const shown = Math.max(0, Math.min(value, max)) / max;
  const color = value > danger ? "var(--crit)" : value > warn ? "var(--warn)" : "var(--accent)";
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`${label}: ${value}${unit}`}>
      <g transform="rotate(135 50 50)">
        <circle cx={50} cy={50} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={9} strokeDasharray={`${arc} ${c}`} strokeLinecap="round" />
        <circle cx={50} cy={50} r={r} fill="none" stroke={color} strokeWidth={9} strokeDasharray={`${arc * shown} ${c}`} strokeLinecap="round" />
      </g>
      <text x={50} y={52} textAnchor="middle" fontSize={19} fontWeight={600} fill="var(--ink)">
        {value}
        <tspan fontSize={11} fill="var(--ink-2)">
          {unit}
        </tspan>
      </text>
      <text x={50} y={70} textAnchor="middle" fontSize={9} fill="var(--ink-2)">
        {label}
      </text>
    </svg>
  );
}
