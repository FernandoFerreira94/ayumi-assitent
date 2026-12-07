import { and, asc, eq, inArray, isNull, ne, notExists, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb, type Tx } from "@/db/client";
import { appointmentProducts, appointments, clients, products, serviceProducts, services, stockMoves } from "@/db/schema";
import { lockTenant } from "@/features/blocks/core";
import { addStockMove } from "@/features/products/core";
import { splitByKind, type UsedItem } from "./rules";

export type ConfirmInput = {
  tenantId: string;
  appointmentId: string;
  items: UsedItem[];
  createdBy: string;
};

/**
 * Grava o que foi usado no horário. Salão baixa o estoque na hora ("uso interno"); Cliente fica pendente
 * até a conta existir (Parte 2). Rodar de novo com os mesmos itens não baixa duas vezes: a trava do
 * estúdio serializa as chamadas e o banco barra a baixa duplicada como segunda defesa.
 */
export async function confirmConsumption(tx: Tx, input: ConfirmInput): Promise<{ debited: number; pendingClient: number }> {
  await lockTenant(tx, input.tenantId);
  const { client, salon } = splitByKind(input.items);
  const label = await appointmentLabel(tx, input.appointmentId);

  const active = await tx
    .select({ productId: appointmentProducts.productId, kind: appointmentProducts.kind })
    .from(appointmentProducts)
    .where(and(eq(appointmentProducts.appointmentId, input.appointmentId), ne(appointmentProducts.state, "cancelled")));
  const has = new Set(active.map((a) => `${a.productId}:${a.kind}`));
  const fresh = (i: UsedItem) => !has.has(`${i.productId}:${i.kind}`);

  let debited = 0;
  for (const item of salon.filter(fresh)) {
    await insertLine(tx, input, item, "debited");
    await addStockMove(tx, {
      tenantId: input.tenantId,
      productId: item.productId,
      kind: "internal_use",
      qty: item.qty,
      reason: label,
      createdBy: input.createdBy,
      appointmentId: input.appointmentId,
    });
    debited++;
  }

  let pendingClient = 0;
  for (const item of client.filter(fresh)) {
    await insertLine(tx, input, item, "pending");
    pendingClient++;
  }
  return { debited, pendingClient };
}

/**
 * Desfaz o consumo do horário (reabrir/cancelar): anula cada baixa com uma linha de estorno e marca os
 * lançamentos como cancelados. Devolve quantas baixas foram estornadas; chamar de novo devolve 0.
 */
export async function undoConsumption(tx: Tx, tenantId: string, appointmentId: string, createdBy: string | null): Promise<number> {
  await lockTenant(tx, tenantId);
  const reversal = alias(stockMoves, "reversal");
  const toReverse = await tx
    .select({ id: stockMoves.id, productId: stockMoves.productId, qty: stockMoves.qty, reason: stockMoves.reason })
    .from(stockMoves)
    .where(
      and(
        eq(stockMoves.appointmentId, appointmentId),
        eq(stockMoves.kind, "internal_use"),
        isNull(stockMoves.reversesId),
        notExists(tx.select({ one: sql`1` }).from(reversal).where(eq(reversal.reversesId, stockMoves.id))),
      ),
    );
  for (const m of toReverse) {
    await tx.insert(stockMoves).values({
      tenantId,
      productId: m.productId,
      kind: "internal_use",
      qty: -m.qty,
      reason: m.reason ? `Desfeito: ${m.reason}` : "Atendimento reaberto",
      createdBy,
      appointmentId,
      reversesId: m.id,
    });
  }
  await tx
    .update(appointmentProducts)
    .set({ state: "cancelled" })
    .where(
      and(
        eq(appointmentProducts.appointmentId, appointmentId),
        inArray(appointmentProducts.state, ["pending", "debited"]),
      ),
    );
  return toReverse.length;
}

async function insertLine(tx: Tx, input: ConfirmInput, item: UsedItem, state: "pending" | "debited") {
  await tx.insert(appointmentProducts).values({
    tenantId: input.tenantId,
    appointmentId: input.appointmentId,
    productId: item.productId,
    qty: item.qty,
    kind: item.kind,
    origin: item.origin,
    state,
    createdBy: input.createdBy,
  });
}

/** "Atendimento Ana Souza · Corte": aparece no extrato do produto. */
async function appointmentLabel(tx: Tx, appointmentId: string): Promise<string> {
  const [row] = await tx
    .select({ client: clients.name, service: services.name })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(eq(appointments.id, appointmentId));
  if (!row) throw new Error(`Horário ${appointmentId} não encontrado neste estúdio`);
  return `Atendimento ${row.client} · ${row.service}`;
}

export type RecipeLine = { productId: string; name: string; qty: number; kind: "client" | "salon" };

/** Receita do serviço (produtos que ele costuma usar), para pré-marcar a folha de concluir. */
export async function getRecipe(tx: Tx, serviceId: string): Promise<RecipeLine[]> {
  return tx
    .select({ productId: serviceProducts.productId, name: products.name, qty: serviceProducts.qty, kind: serviceProducts.kind })
    .from(serviceProducts)
    .innerJoin(products, eq(products.id, serviceProducts.productId))
    .where(eq(serviceProducts.serviceId, serviceId))
    .orderBy(asc(products.name));
}

/** Troca a receita do serviço pela lista enviada. Produto repetido vale uma vez (a última quantidade vence). */
export async function saveRecipe(
  tx: Tx,
  tenantId: string,
  serviceId: string,
  rows: { productId: string; qty: number; kind: "client" | "salon" }[],
): Promise<void> {
  const unique = [...new Map(rows.map((r) => [r.productId, r])).values()];
  await tx.delete(serviceProducts).where(eq(serviceProducts.serviceId, serviceId));
  if (unique.length === 0) return;
  await tx.insert(serviceProducts).values(unique.map((r) => ({ tenantId, serviceId, ...r })));
}

/** Só dono edita a receita; quem atende (staff) só usa. Sem vínculo com o estúdio também não. */
export async function canEditRecipe(userId: string, tenantId: string): Promise<boolean> {
  const rows = await getDb().execute<{ role: string }>(
    sql`select role from memberships where user_id = ${userId} and tenant_id = ${tenantId}`,
  );
  return rows[0]?.role === "owner";
}
