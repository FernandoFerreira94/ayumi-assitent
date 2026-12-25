const W = 320;
const H = 96;
const TOP = 16;
const BAR = 26;

/** Atendimentos por mês: 6 barras na cor de quem atende, o mês atual cheio e com o número. SVG nativo. */
export function TeamChart({ values, color, labels }: { values: number[]; color: string; labels: string[] }) {
  const max = Math.max(1, ...values);
  const step = W / Math.max(1, values.length);
  const summary = values.map((v, i) => `${labels[i]} ${v}`).join(", ");
  return (
    <svg viewBox={`0 0 ${W} ${H + 18}`} role="img" aria-label={`Atendimentos por mês: ${summary}`} className="mx-auto w-full max-w-md">
      {values.map((v, i) => {
        const last = i === values.length - 1;
        const height = Math.max(3, (v / max) * (H - TOP));
        const x = step * i + (step - BAR) / 2;
        return (
          <g key={i}>
            <rect x={x} y={H - height} width={BAR} height={height} rx="6" fill={color} opacity={last ? 1 : 0.3}>
              <title>{`${labels[i]}: ${v}`}</title>
            </rect>
            {last ? (
              <text x={x + BAR / 2} y={H - height - 5} textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--fg)">
                {v}
              </text>
            ) : null}
            <text x={x + BAR / 2} y={H + 14} textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--muted)">
              {labels[i]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
