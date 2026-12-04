import { SERVICE_COLORS, type ServiceColor } from "@/features/services/catalog";

/** Cor da profissional é uma chave de `SERVICE_COLORS` (token `--svc-*`), nunca hex. */
export const isColor = (c: string | null): c is ServiceColor => c != null && c in SERVICE_COLORS;

/** Bolinha com as iniciais na cor da profissional (prancha: "BI"). Usada na Equipe e na Gestão. */
export function Dot({ name, color, size = "md" }: { name: string; color: string | null; size?: "sm" | "md" }) {
  const style = isColor(color)
    ? { background: `var(--svc-${color}-soft)`, color: `var(--svc-${color}-ink)` }
    : undefined;
  return (
    <span
      aria-hidden="true"
      style={style}
      className={`grid shrink-0 place-items-center rounded-full bg-soft font-bold text-primary-text ${
        size === "sm" ? "size-8 text-xs" : "size-10 text-sm"
      }`}
    >
      {name.trim().slice(0, 2).toUpperCase() || "?"}
    </span>
  );
}
