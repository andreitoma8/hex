/** One quiet ring: the share of in-scope nSLOC that is cleared (or, small, any share). */
export function ProgressRing({
  pct,
  size = 120,
  stroke = 8,
  label = true,
  color = 'var(--success)',
}: {
  pct: number;
  size?: number;
  stroke?: number;
  /** The percentage in the middle; off for small inline rings. */
  label?: boolean;
  color?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label ? `${clamped}% cleared` : `${clamped}%`}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--surface-3)"
        strokeWidth={stroke}
      />
      {clamped > 0 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(clamped / 100) * c} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dasharray 600ms var(--ease-out)' }}
        />
      )}
      {label && (
        <text
          x="50%"
          y="50%"
          dominantBaseline="central"
          textAnchor="middle"
          fill="var(--text-primary)"
          style={{ fontSize: size * 0.24, fontWeight: 600, fontFamily: 'var(--font-sans)' }}
        >
          {clamped}%
        </text>
      )}
    </svg>
  );
}
