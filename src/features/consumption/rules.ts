import { z } from "zod";

/** Regras puras do consumo de produtos no atendimento: sem banco, usadas pelas ações e pela folha de concluir. */

/** Cobrar produto do cliente depende da conta (Parte 2). Enquanto isso só o uso do salão é lançado. */
export const CLIENT_CHARGE_ENABLED = false;

export type ConsumptionKind = "client" | "salon";

export type UsedItem = {
  productId: string;
  qty: number;
  /** client = cobrado do cliente; salon = só baixa de estoque */
  kind: ConsumptionKind;
  origin: "manual" | "recipe";
  priceCents: number | null;
};

export type RecipeRow = { productId: string; qty: number; kind: ConsumptionKind };
export type ProductInfo = { active: boolean; archived: boolean; priceCents: number | null };

/**
 * Receita vira sugestão para pré-marcar a folha. Produto inativo, arquivado ou apagado some da sugestão,
 * e item Cliente sem preço não tem o que cobrar: também sai (nunca vira Salão sozinho).
 */
export function recipeToItems(recipe: RecipeRow[], products: Map<string, ProductInfo>): UsedItem[] {
  const items: UsedItem[] = [];
  for (const row of recipe) {
    const p = products.get(row.productId);
    if (!p || !p.active || p.archived) continue;
    if (row.kind === "client" && p.priceCents == null) continue;
    items.push({ productId: row.productId, qty: row.qty, kind: row.kind, origin: "recipe", priceCents: p.priceCents });
  }
  return items;
}

/** Total cobrado do cliente, em centavos: só itens `client`. */
export function chargedTotal(items: UsedItem[]): number {
  return items.reduce((sum, i) => (i.kind === "client" ? sum + i.qty * (i.priceCents ?? 0) : sum), 0);
}

export function splitByKind(items: UsedItem[]): { client: UsedItem[]; salon: UsedItem[] } {
  return { client: items.filter((i) => i.kind === "client"), salon: items.filter((i) => i.kind === "salon") };
}

export const QTY_MESSAGE = "Quantidade de 1 a 99";

/** O que a folha de concluir envia. Preço não vem do cliente: o servidor lê do produto. */
export const usedItemsDraft = z
  .array(
    z.object({
      productId: z.string().min(1),
      qty: z.number().int(QTY_MESSAGE).min(1, QTY_MESSAGE).max(99, QTY_MESSAGE),
      kind: z.enum(["client", "salon"]),
      origin: z.enum(["manual", "recipe"]),
    }),
  )
  .max(50)
  .refine((rows) => new Set(rows.map((r) => `${r.productId}:${r.kind}`)).size === rows.length, {
    message: "Produto repetido",
  });
