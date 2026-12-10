import { z } from "zod";
import type { Segment } from "@/features/salon/schema";

/** Regras puras de produtos e estoque: sem banco, usadas pelas ações e pelas telas. */

export type StockKind = "purchase" | "sale" | "internal_use" | "loss" | "count" | "return";
export type UseKind = "sale" | "internal" | "both";
export type StockState = "ok" | "low" | "out" | "negative";

/** Não existe coluna de saldo: o estoque é sempre a soma do extrato. */
export function stockLevel(moves: { qty: number }[]): number {
  return moves.reduce((sum, m) => sum + m.qty, 0);
}

/** Sem mínimo cadastrado o produto nunca fica "baixo", só zerado ou negativo. */
export function stockState(level: number, min: number | null): StockState {
  if (level < 0) return "negative";
  if (level === 0) return "out";
  if (min != null && level <= min) return "low";
  return "ok";
}

/** Margem sobre o preço de venda (não markup sobre o custo), em % inteiro. */
export function marginPct(priceCents: number | null, costCents: number | null): number | null {
  if (priceCents == null || costCents == null || priceCents === 0) return null;
  return Math.round(((priceCents - costCents) / priceCents) * 100);
}

/** Quanto custou o que está na prateleira: estoque zerado/negativo não vale nada e sem custo não dá para somar. */
export function valueInStock(rows: { stock: number; costCents: number | null }[]): number {
  return rows.reduce((sum, r) => (r.stock > 0 && r.costCents != null ? sum + r.stock * r.costCents : sum), 0);
}

/** Teto do gasto no Financeiro (CHECK de expenses.amount_cents, 0014): o total precisa ficar abaixo disso. */
export const EXPENSE_LIMIT_CENTS = 10_000_000;

/** Compra que viraria despesa grande demais. Conta em JS: no banco qty × custo pode estourar o int4. */
export function expenseTooBig(qty: number, unitCostCents: number): boolean {
  return Math.abs(qty) * unitCostCents >= EXPENSE_LIMIT_CENTS;
}

/** Contagem acima do sistema dentro de "Tirar do estoque": quem tem mais usa "Chegou mercadoria". */
export class CountAboveStockError extends Error {
  constructor() {
    super("Contagem acima do estoque em Tirar do estoque");
  }
}

/**
 * "Contei 7" com 9 no sistema vira −2; contagem igual não gera linha (o banco recusa qty 0).
 * `lowerOnly` (folha "Tirar do estoque"): contar mais do que o sistema tem lança `CountAboveStockError`.
 */
export function countToMove(current: number, counted: number, opts?: { lowerOnly?: boolean }): number | null {
  const diff = counted - current;
  if (opts?.lowerOnly && diff > 0) throw new CountAboveStockError();
  return diff === 0 ? null : diff;
}

/** Folha de estoque: "in" = Chegou mercadoria (só soma), "out" = Tirar do estoque (só tira). */
export type StockSheetMode = "in" | "out";

/** Tipos que cada folha oferece. Nenhum tipo de "out" soma, e "in" não tira. */
export function stockSheetKinds(mode: StockSheetMode): ("purchase" | "internal_use" | "loss" | "count")[] {
  return mode === "in" ? ["purchase"] : ["internal_use", "loss", "count"];
}

/** A pessoa digita quantidade positiva; o sinal vem do tipo. Contagem já chega com sinal (countToMove). */
export function moveSign(kind: StockKind, qty: number): number {
  switch (kind) {
    case "purchase":
    case "return":
      return Math.abs(qty);
    case "sale":
    case "internal_use":
    case "loss":
      return -Math.abs(qty);
    case "count":
      return qty;
  }
}

// Vazio no formulário = não informado
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);

/** Valores em reais chegam como texto ("45,00") e são convertidos depois com a máscara de dinheiro. */
export const productDraft = z
  .object({
    name: z.string().trim().min(1, "Dê um nome ao produto").max(60),
    category: optionalText(24),
    useKind: z.enum(["sale", "internal", "both"]),
    price: optionalText(20),
    cost: optionalText(20),
    minStock: z.number().int().min(0).max(9999).optional(),
  })
  // O banco também confere; aqui é para a mensagem chegar no campo certo
  .refine((p) => p.useKind === "internal" || p.price !== undefined, {
    message: "Produto de revenda precisa de preço",
    path: ["price"],
  });
export type ProductDraft = z.output<typeof productDraft>;

export const moveDraft = z.object({
  qty: z.number().int().min(1, "Quantidade mínima é 1").max(9999),
  unitCost: optionalText(20),
  asExpense: z.boolean(),
});
export type MoveDraft = z.output<typeof moveDraft>;

export type Suggestion = { name: string; category: string; useKind: UseKind };

const BARBER: Suggestion[] = [
  { name: "Pomada modeladora", category: "Cabelo", useKind: "both" },
  { name: "Óleo para barba", category: "Barba", useKind: "both" },
  { name: "Balm para barba", category: "Barba", useKind: "both" },
  { name: "Creme de barbear", category: "Barba", useKind: "internal" },
  { name: "Pós-barba", category: "Barba", useKind: "both" },
  { name: "Shampoo", category: "Cabelo", useKind: "both" },
  { name: "Spray texturizador", category: "Cabelo", useKind: "both" },
  { name: "Colônia", category: "Perfumaria", useKind: "sale" },
  { name: "Água", category: "Bebidas", useKind: "sale" },
  { name: "Refrigerante", category: "Bebidas", useKind: "sale" },
  { name: "Café", category: "Bebidas", useKind: "sale" },
];

const NAILS: Suggestion[] = [
  { name: "Esmalte", category: "Unhas", useKind: "both" },
  { name: "Top coat", category: "Unhas", useKind: "both" },
  { name: "Base fortalecedora", category: "Unhas", useKind: "both" },
  { name: "Óleo de cutícula", category: "Unhas", useKind: "both" },
  { name: "Removedor", category: "Unhas", useKind: "internal" },
];

const HAIR: Suggestion[] = [
  { name: "Shampoo", category: "Cabelo", useKind: "both" },
  { name: "Condicionador", category: "Cabelo", useKind: "both" },
  { name: "Máscara de hidratação", category: "Cabelo", useKind: "both" },
  { name: "Óleo capilar", category: "Cabelo", useKind: "both" },
  { name: "Finalizador", category: "Cabelo", useKind: "both" },
  { name: "Leave-in", category: "Cabelo", useKind: "both" },
];

const DEFAULT: Suggestion[] = [
  { name: "Kit presente", category: "Presentes", useKind: "sale" },
  { name: "Hidratante", category: "Cuidados", useKind: "sale" },
  { name: "Água", category: "Bebidas", useKind: "sale" },
];

const BY_SEGMENT: Partial<Record<Segment, Suggestion[]>> = {
  barbeiro: BARBER,
  nail_designer: NAILS,
  cabeleireiro: HAIR,
  colorista: HAIR,
  trancista: HAIR,
};

/** Lista inicial para o salão marcar; com vários segmentos junta as listas sem repetir nome. */
export function suggestionsFor(segments: readonly string[]): Suggestion[] {
  const lists = segments.length ? segments.map((s) => BY_SEGMENT[s as Segment] ?? DEFAULT) : [DEFAULT];
  const seen = new Set<string>();
  return lists.flat().filter((s) => !seen.has(s.name) && seen.add(s.name));
}
