import { isServiceColor } from "@/features/services/catalog";

/** Bolinha com as iniciais na cor da profissional (prancha: "BI"). Usada na Equipe e na Gestão. */
export function Dot({ name, color, size = "md" }: { name: string; color: string | null; size?: "xs" | "sm" | "md" }) {
  const style = isServiceColor(color)
    ? { background: `var(--svc-${color}-soft)`, color: `var(--svc-${color}-ink)` }
    : undefined;
  return (
    <span
      aria-hidden="true"
      style={style}
      className={`grid shrink-0 place-items-center rounded-full bg-soft font-bold text-primary-text ${
        size === "xs" ? "size-5 text-[10px] ring-2 ring-white" : size === "sm" ? "size-8 text-xs" : "size-10 text-sm"
      }`}
    >
      {name.trim().slice(0, 2).toUpperCase() || "?"}
    </span>
  );
}
