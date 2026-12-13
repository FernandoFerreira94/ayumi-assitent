import type { CSSProperties } from "react";
import { Icon, type IconName } from "./Icon";

export type SummaryTone = "ok" | "wait" | "primary" | "rose" | "blue";

/** Por tom: texto (--t), círculo do ícone (--ts) e fundo de quando está selecionado (--tb). */
const TONES: Record<SummaryTone, [text: string, solid: string, bg: string]> = {
  ok: ["var(--ok)", "#23a26d", "var(--ok-bg)"],
  wait: ["var(--wait)", "#e0a21a", "var(--wait-bg)"],
  primary: ["var(--primary-text)", "var(--primary)", "var(--soft)"],
  rose: ["var(--svc-rosa-ink)", "#d6457a", "var(--svc-rosa-soft)"],
  blue: ["var(--svc-azul-ink)", "#2f6fd6", "var(--svc-azul-soft)"],
};

/**
 * Cartão de resumo padrão: sem borda, sombra suave, ícone em círculo de cor cheia e número grande na cor do tom.
 * Com `onClick` é um botão de filtro (anel quando selecionado); sem ele, só leitura.
 */
export function SummaryCard({
  tone,
  icon,
  label,
  value,
  hint,
  count,
  zero = false,
  pressed = false,
  onClick,
  className = "",
}: {
  tone: SummaryTone;
  icon: IconName;
  label: string;
  value: string;
  hint?: string;
  count?: number;
  /** Valor zerado fica cinza, para o olho ir direto ao que importa. */
  zero?: boolean;
  pressed?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const [text, solid, bg] = TONES[tone];
  const Tag = onClick ? "button" : "div";
  const look = pressed
    ? "bg-[linear-gradient(180deg,var(--tb),var(--surface)_70%)] [box-shadow:0_0_0_2px_var(--ts),var(--card-shadow-hover)]"
    : `bg-surface [box-shadow:var(--card-shadow)] ${
        onClick ? "hover:[box-shadow:var(--card-shadow-hover)] motion-safe:hover:-translate-y-px" : ""
      }`;
  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick, "aria-pressed": pressed } : {})}
      style={{ "--t": text, "--ts": solid, "--tb": bg } as CSSProperties}
      className={`grid min-h-24 min-w-0 content-start gap-0.5 rounded-[22px] px-[13px] py-3 text-left outline-offset-2 transition-[box-shadow,transform] duration-200 md:min-h-[104px] md:px-4 md:py-3.5 ${look} ${className}`}
    >
      <span className="flex min-w-0 items-center gap-2 text-[13px] font-bold text-(--t)">
        <span aria-hidden="true" className="grid size-[26px] shrink-0 place-items-center rounded-full bg-(--ts) text-white">
          <Icon name={icon} size={15} className="[stroke-width:2.4]" />
        </span>
        {label}
        {count === undefined ? null : (
          <span className="ml-auto rounded-full bg-bg px-[9px] py-px text-xs text-muted tabular-nums">{count}</span>
        )}
      </span>
      <span
        data-zero={zero || undefined}
        className={`mt-1.5 truncate text-[21px] font-bold tracking-[-0.01em] tabular-nums md:text-[25px] ${
          zero ? "text-[#a9a4bd]" : "text-(--t)"
        }`}
      >
        {value}
      </span>
      {hint ? <span className="truncate text-xs font-semibold text-muted">{hint}</span> : null}
    </Tag>
  );
}
