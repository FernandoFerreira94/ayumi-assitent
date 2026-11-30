import type { IconName, Tint } from "@/components/ui/Icon";

/** Desenho e cor de cada categoria de gasto (acordeão e despesas fixas). */
export const CATEGORY_UI: Record<string, { icon: IconName; tint: Tint }> = {
  produtos: { icon: "box", tint: "pink" },
  aluguel: { icon: "home", tint: "lavender" },
  contas: { icon: "bolt", tint: "orange" },
  equipe: { icon: "users", tint: "blue" },
  marketing: { icon: "megaphone", tint: "teal" },
  outros: { icon: "more", tint: "gray" },
};
export const categoryUi = (c: string) => CATEGORY_UI[c] ?? CATEGORY_UI.outros;
