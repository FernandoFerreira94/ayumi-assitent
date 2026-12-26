import { isServiceColor } from "@/features/services/catalog";

/** Bolinha com as iniciais na cor da profissional (prancha: "BI"). Usada na Equipe e na Gestão. */
export function Dot({
  name,
  color,
  size = "md",
  photoUrl,
}: {
  name: string;
  color: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl" | "2xl";
  photoUrl?: string | null;
}) {
  const box =
    size === "xs" ? "size-5 text-[10px] ring-2 ring-white" : size === "sm" ? "size-8 text-xs" : size === "lg" ? "size-15 text-lg" : size === "xl" ? "size-20 text-2xl" : size === "2xl" ? "size-28 text-4xl" : "size-10 text-sm";
  if (photoUrl)
    // eslint-disable-next-line @next/next/no-img-element -- rota autenticada: o otimizador não manda o cookie
    return <img src={photoUrl} alt="" className={`shrink-0 rounded-full object-cover ${box}`} />;
  const style = isServiceColor(color)
    ? { background: `var(--svc-${color}-soft)`, color: `var(--svc-${color}-ink)` }
    : undefined;
  return (
    <span
      aria-hidden="true"
      style={style}
      className={`grid shrink-0 place-items-center rounded-full bg-soft font-bold text-primary-text ${box}`}
    >
      {name.trim().slice(0, 2).toUpperCase() || "?"}
    </span>
  );
}
