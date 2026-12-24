// Saldo de mensagens no banco: reserva antes do envio e acerta depois (`wa_usage`, escrita pelo dono do banco).
import "server-only";
import { and, eq, gte, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { billingMessagePacks, waUsage } from "@/db/schema";
import { loadAllowance, type WaAllowance } from "@/features/billing/wa-allowance";
import {
  computeBalance,
  WA_UNITS,
  waMonth,
  type PaidPack,
  type WaBalance,
  type WaKind,
} from "@/features/billing/wa-balance";
import { toInstant } from "@/lib/dates";
import type { Reservation, UsageMeter } from "./metered";

export type { Reservation };

type Db = ReturnType<typeof getDb>;

async function paidPacks(q: Db | Tx, tenantId: string): Promise<PaidPack[]> {
  const rows = await q
    .select({
      id: billingMessagePacks.id,
      messages: billingMessagePacks.messages,
      paidAt: billingMessagePacks.paidAt,
      validUntil: billingMessagePacks.validUntil,
    })
    .from(billingMessagePacks)
    .where(and(eq(billingMessagePacks.tenantId, tenantId), eq(billingMessagePacks.status, "approved")));
  return rows.flatMap((p) => (p.paidAt && p.validUntil ? [{ ...p, paidAt: p.paidAt, validUntil: p.validUntil }] : []));
}

/** Uso por mês de Brasília desde `since`; `franchise` é a da última linha do mês. */
async function monthlyUsage(q: Db | Tx, tenantId: string, since: Date) {
  const month = sql<string>`to_char(${waUsage.createdAt} at time zone 'America/Sao_Paulo', 'YYYY-MM')`;
  return q
    .select({
      month,
      used: sql<number>`coalesce(sum(${waUsage.units}) filter (where ${waUsage.status} <> 'released'), 0)::int`,
      franchise: sql<number>`(array_agg(${waUsage.franchise} order by ${waUsage.createdAt} desc))[1]`,
    })
    .from(waUsage)
    .where(and(eq(waUsage.tenantId, tenantId), gte(waUsage.createdAt, since)))
    .groupBy(sql`1`);
}

async function readBalance(q: Db | Tx, tenantId: string, now: Date, allowance: WaAllowance): Promise<WaBalance> {
  const packs = await paidPacks(q, tenantId);
  const month = waMonth(now);
  // Meses anteriores só interessam enquanto houver pacote que possa ter sido gasto neles
  const firstMonth = packs.map((p) => waMonth(p.paidAt)).reduce((a, b) => (a < b ? a : b), month);
  const months = await monthlyUsage(q, tenantId, toInstant(`${firstMonth}-01`, "00:00"));
  const used = months.find((m) => m.month === month)?.used ?? 0;
  // Sem direito não há saldo, nem de pacote
  if (!allowance.ok) {
    return { limit: 0, used, planLeft: 0, packLeft: 0, remaining: 0, packLimit: 0, packCount: 0, packUntil: null };
  }
  return computeBalance({
    current: { month, used, franchise: allowance.franchise },
    past: months.filter((m) => m.month < month),
    packs,
    now,
  });
}

export async function loadWaBalance(tenantId: string, now: Date): Promise<{ allowance: WaAllowance; balance: WaBalance }> {
  const allowance = await loadAllowance(tenantId, now);
  return { allowance, balance: await readBalance(getDb(), tenantId, now, allowance) };
}

export async function reserveUsage(tenantId: string, kind: WaKind, now: Date): Promise<Reservation> {
  // Lido antes da transação, para segurar a trava pelo menor tempo possível
  const allowance = await loadAllowance(tenantId, now);
  if (!allowance.ok) return { ok: false, reason: "paused" };
  const units = WA_UNITS[kind];

  return getDb().transaction(async (tx): Promise<Reservation> => {
    // Trava consultiva, nunca a linha de `tenants`: quem chama pode estar numa transação que a segura pela FK
    await tx.execute(sql`set local lock_timeout = '3s'`);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`wa-usage:${tenantId}`}))`);
    const { remaining } = await readBalance(tx, tenantId, now, allowance);
    if (remaining < units) return { ok: false, reason: "no_balance" };
    const [row] = await tx
      .insert(waUsage)
      .values({ tenantId, kind, units, franchise: allowance.franchise, status: "reserved", createdAt: now })
      .returning({ id: waUsage.id });
    return { ok: true, id: row.id };
  });
}

export const settleUsage: UsageMeter["settle"] = async (id, result) => {
  await getDb()
    .update(waUsage)
    .set(result.status === "sent" ? { status: "sent", externalId: result.externalId } : { status: "released" })
    // Só a reserva é acertada: um aviso de falha que já devolveu o saldo não é desfeito
    .where(and(eq(waUsage.id, id), eq(waUsage.status, "reserved")));
};

/** O WhatsApp avisou que a mensagem enviada falhou: devolve o saldo dela. */
export async function releaseFailed(tenantId: string, externalId: string): Promise<void> {
  await getDb()
    .update(waUsage)
    .set({ status: "released" })
    .where(and(eq(waUsage.tenantId, tenantId), eq(waUsage.externalId, externalId), eq(waUsage.status, "sent")));
}
