const W = 320;
const H = 130;
const PAD = 12;

/** Atendimentos por mês (linha cheia na cor de quem atende) contra a média da equipe (tracejada). SVG nativo. */
export function TeamChart({
  values,
  average,
  color,
  labels,
}: {
  values: number[];
  average: number[];
  color: string;
  labels: string[];
}) {
  const max = Math.max(1, ...values, ...average);
  const x = (i: number) => PAD + (i * (W - 2 * PAD)) / Math.max(1, values.length - 1);
  const y = (v: number) => H - PAD / 2 - (v / max) * (H - 2 * PAD);
  const line = (series: number[]) =>
    series.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const summary = values.map((v, i) => `${labels[i]} ${v}`).join(", ");
  return (
    <svg viewBox={`0 0 ${W} ${H + 18}`} role="img" aria-label={`Atendimentos por mês: ${summary}`} className="mx-auto w-full max-w-md">
      <path d={line(average)} fill="none" stroke="var(--muted)" strokeWidth="2" strokeDasharray="5 5" opacity=".55" />
      <path d={line(values)} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      {values.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} r={i === values.length - 1 ? 4.5 : 3} fill={color}>
          <title>{`${labels[i]}: ${v}`}</title>
        </circle>
      ))}
      {labels.map((label, i) => (
        <text key={i} x={x(i)} y={H + 14} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--muted)">
          {label}
        </text>
      ))}
    </svg>
  );
}
