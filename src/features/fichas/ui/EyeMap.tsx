"use client";

/** Posição de cada parte no desenho (viewBox 340×170): pílula do número e ponta do cílio. */
const ZONES = [
  { x: 40, y: 60, lash: "M58 104 L44 76", pillW: 44 },
  { x: 102, y: 36, lash: "M114 82 L104 52", pillW: 44 },
  { x: 170, y: 24, lash: "M170 75 L170 42", pillW: 44 },
  { x: 240, y: 36, lash: "M226 82 L238 52", pillW: 48 },
  { x: 302, y: 60, lash: "M282 104 L298 76", pillW: 48 },
] as const;

const PILL_H = 32;
/** Área de toque invisível atrás de cada pílula: 48 px, acima do mínimo de 44 px. */
const HIT = 48;

/** 8 → "8", 8.5 → "8,5": vírgula na tela. */
const fmt = (mm: number) => String(mm).replace(".", ",");

/**
 * Olho com as 5 partes do mapa de cílios, do canto interno ao externo.
 * Cada parte é um botão (área de toque invisível de 48 px) com o comprimento em mm.
 */
export function EyeMap({
  lengths,
  selected,
  onSelect,
}: {
  lengths: number[];
  selected: number;
  onSelect(zone: number): void;
}) {
  return (
    <div className="glass rounded-2xl px-1 pb-2 pt-1.5">
      <svg viewBox="0 0 340 170" className="block h-auto w-full" role="group" aria-label="Mapa do olho">
        <path d="M30 120 Q170 30 310 120 Q170 175 30 120Z" fill="var(--surface)" stroke="var(--line)" strokeWidth="3" />
        <circle cx="170" cy="112" r="22" fill="var(--soft)" />
        <g stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" fill="none">
          {ZONES.map((z) => (
            <path key={z.lash} d={z.lash} />
          ))}
        </g>
        {ZONES.map((zone, i) => {
          const on = i === selected;
          const mm = lengths[i];
          const x = zone.x - zone.pillW / 2;
          const y = zone.y - PILL_H / 2;
          return (
            <g
              key={i}
              role="button"
              tabIndex={0}
              aria-label={`Parte ${i + 1}, ${fmt(mm)} mm`}
              aria-pressed={on}
              className="cursor-pointer outline-none [&:focus-visible>rect.pill]:stroke-primary-text [&:focus-visible>rect.pill]:stroke-[3]"
              onClick={() => onSelect(i)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(i);
                }
              }}
            >
              <rect
                x={zone.x - Math.max(HIT, zone.pillW + 8) / 2}
                y={zone.y - HIT / 2}
                width={Math.max(HIT, zone.pillW + 8)}
                height={HIT}
                fill="transparent"
                aria-hidden
              />
              <rect
                className="pill"
                x={x}
                y={y}
                width={zone.pillW}
                height={PILL_H}
                rx={PILL_H / 2}
                fill={on ? "var(--primary)" : "var(--surface)"}
                stroke={on ? "var(--primary)" : "var(--line)"}
              />
              <text
                x={zone.x}
                y={zone.y + 5}
                textAnchor="middle"
                fontSize="16"
                fontWeight="700"
                fill={on ? "var(--on-primary)" : "var(--fg)"}
              >
                {fmt(mm)}
              </text>
            </g>
          );
        })}
        <text x="170" y="164" textAnchor="middle" fontSize="14" fontWeight="600" fill="var(--muted)">
          toque na parte do olho para ajustar
        </text>
      </svg>
    </div>
  );
}
