import type { IconName, Tint } from "@/components/ui/Icon";

/** Desenho e cor de cada categoria padrão de gasto (acordeão, seletor e despesas fixas). */
export const CATEGORY_UI: Record<string, { icon: IconName; tint: Tint }> = {
  produtos: { icon: "box", tint: "pink" },
  aluguel: { icon: "home", tint: "lavender" },
  contas: { icon: "bolt", tint: "orange" },
  equipe: { icon: "users", tint: "blue" },
  marketing: { icon: "megaphone", tint: "teal" },
  outros: { icon: "more", tint: "gray" },
};

/** As 6 categorias padrão (não renomeiam nem excluem). A ordem é a do seletor. */
export const BUILTIN_CATEGORIES = [
  ["produtos", "Produtos"],
  ["aluguel", "Aluguel"],
  ["contas", "Contas"],
  ["equipe", "Equipe"],
  ["marketing", "Marketing"],
  ["outros", "Outros"],
] as const;
export type BuiltinCategory = (typeof BUILTIN_CATEGORIES)[number][0];
export const isBuiltin = (id: string): id is BuiltinCategory => BUILTIN_CATEGORIES.some(([v]) => v === id);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Formato válido de categoria: padrão ou uuid (se a criada existe no salão, a ação confere). */
export const isCategoryId = (id: string) => isBuiltin(id) || UUID.test(id);

/** Cores que a dona escolhe para uma categoria nova (cinza fica só para "Outros"). */
export const CUSTOM_TINTS = ["blue", "pink", "lavender", "orange", "green", "teal", "red"] as const satisfies Tint[];
export type CustomTint = (typeof CUSTOM_TINTS)[number];
/** Desenhos que a dona escolhe para uma categoria nova (só os da biblioteca do app, Icon.tsx). */
export const CUSTOM_ICONS = [
  "sparkles",
  "scissors",
  "box",
  "home",
  "bolt",
  "users",
  "user",
  "megaphone",
  "wallet",
  "coins",
  "ticket",
  "percent",
  "phone",
  "message",
  "map",
  "compass",
  "calendar",
  "clock",
  "shield",
  "lock",
] as const satisfies IconName[];
export type CustomIcon = (typeof CUSTOM_ICONS)[number];
export const CUSTOM_ICON: CustomIcon = "sparkles";
export const MAX_CUSTOM = 20;
export const NAME_MAX = 24;

/** Categoria pronta para a tela: padrão ou criada pelo salão. */
export type ExpenseCat = { id: string; label: string; icon: IconName; tint: Tint; custom: boolean };
export type CustomCategoryRow = { id: string; name: string; tint: string; icon: string };

const tintOf = (t: string): Tint => ((CUSTOM_TINTS as readonly string[]).includes(t) ? (t as Tint) : "blue");
const iconOf = (i: string): CustomIcon =>
  (CUSTOM_ICONS as readonly string[]).includes(i) ? (i as CustomIcon) : CUSTOM_ICON;

/** Padrão (sem "Outros") + as do salão em ordem alfabética + "Outros" por último. */
export function catalog(custom: CustomCategoryRow[]): ExpenseCat[] {
  const builtin = (id: BuiltinCategory, label: string): ExpenseCat => ({
    id,
    label,
    ...CATEGORY_UI[id],
    custom: false,
  });
  return [
    ...BUILTIN_CATEGORIES.filter(([v]) => v !== "outros").map(([v, l]) => builtin(v, l)),
    ...[...custom]
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .map((c) => ({ id: c.id, label: c.name, icon: iconOf(c.icon), tint: tintOf(c.tint), custom: true })),
    builtin("outros", "Outros"),
  ];
}

/** Acha a categoria de um gasto; id desconhecido (ex.: excluída por outra aba) vira "Outros". */
export const findCat = (cats: ExpenseCat[], id: string): ExpenseCat =>
  cats.find((c) => c.id === id) ?? cats.find((c) => c.id === "outros") ?? catalog([]).at(-1)!;

/** Compat: desenho de uma categoria padrão. */
export const categoryUi = (c: string) => CATEGORY_UI[c] ?? CATEGORY_UI.outros;
