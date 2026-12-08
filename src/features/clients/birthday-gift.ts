import { and, asc, eq, gte, isNull } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, birthdayGifts, clients, tenants } from "@/db/schema";
import { giftValidUntil, type Gift } from "./birthday-gift-rules";

export * from "./birthday-gift-rules";

/**
 * Presente de aniversário (0111): desconto no próximo serviço, autorizado pela dona ao mandar o parabéns.
 * Sempre dentro de `withTenant` (RLS). Aplicar no agendamento só dentro do `lockTenant` de quem chama.
 */

/**
 * Cria (ou devolve) o presente do ano da cliente, se a oferta estiver ligada. O % e a validade ficam gravados na
 * criação: mudar a oferta depois não mexe no que já foi autorizado. Chamado pelo Parabéns manual (e pelo job, Task 5).
 * null = oferta desligada, cliente que não existe neste estabelecimento ou anonimizada.
 */
export async function ensureGift(tx: Tx, tenantId: string, clientId: string, today: string): Promise<Gift | null> {
  const [offer] = await tx
    .select({ pct: tenants.birthdayOfferPct, days: tenants.birthdayOfferDays })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  if (!offer?.pct) return null;
  const [cli] = await tx
    .select({ id: clients.id })
    .from(clients)
    .where(and(eq(clients.id, clientId), isNull(clients.anonymizedAt)));
  if (!cli) return null;
  const year = Number(today.slice(0, 4));
  // Duas chamadas ao mesmo tempo (dois toques, dois workers) acabam com uma linha só (UNIQUE)
  await tx
    .insert(birthdayGifts)
    .values({ tenantId, clientId, year, pct: offer.pct, validUntil: giftValidUntil(today, offer.days) })
    .onConflictDoNothing({ target: [birthdayGifts.tenantId, birthdayGifts.clientId, birthdayGifts.year] });
  const [g] = await tx
    .select({ pct: birthdayGifts.pct, validUntil: birthdayGifts.validUntil })
    .from(birthdayGifts)
    .where(and(eq(birthdayGifts.clientId, clientId), eq(birthdayGifts.year, year)));
  return g ?? null;
}

export type PickedGift = { id: string; pct: number; validUntil: string };

/**
 * Presente livre da cliente que ainda vale no dia do atendimento (`valid_until >= day`, sem horário ligado).
 * Com `lock`, trava a linha (`FOR UPDATE`): quem pega em seguida ({@link claimGift}) não disputa com um "desfazer"
 * ao mesmo tempo. O agendamento usa `lock`; só olhar (a folha de agendar) não precisa.
 */
export async function pickBirthdayGift(tx: Tx, clientId: string, day: string, lock = false): Promise<PickedGift | null> {
  const query = tx
    .select({ id: birthdayGifts.id, pct: birthdayGifts.pct, validUntil: birthdayGifts.validUntil })
    .from(birthdayGifts)
    .where(
      and(eq(birthdayGifts.clientId, clientId), gte(birthdayGifts.validUntil, day), isNull(birthdayGifts.appointmentId)),
    )
    .orderBy(asc(birthdayGifts.validUntil))
    .limit(1);
  const [g] = lock ? await query.for("update") : await query;
  return g ?? null;
}

/** Liga o presente ao horário. false = já era de outro horário (nada muda). */
export async function claimGift(tx: Tx, giftId: string, appointmentId: string): Promise<boolean> {
  const r = await tx
    .update(birthdayGifts)
    .set({ appointmentId })
    .where(and(eq(birthdayGifts.id, giftId), isNull(birthdayGifts.appointmentId)))
    .returning({ id: birthdayGifts.id });
  return r.length > 0;
}

/**
 * Acompanha o status do horário: cancelar ou faltar devolve o presente; voltar (Desfazer) pega de volta só se ele
 * ainda estiver livre. Se já foi para outro horário, nada é tirado de lá (o horário antigo fica com o desconto gravado).
 */
export async function syncGiftWithStatus(tx: Tx, appointmentId: string, status: string): Promise<void> {
  if (status === "cancelled" || status === "no_show") {
    await tx.update(birthdayGifts).set({ appointmentId: null }).where(eq(birthdayGifts.appointmentId, appointmentId));
    return;
  }
  const [a] = await tx
    .select({ giftId: appointments.birthdayGiftId })
    .from(appointments)
    .where(eq(appointments.id, appointmentId));
  if (a?.giftId) await claimGift(tx, a.giftId, appointmentId);
}

/**
 * Presente que o texto do parabéns deve citar, por cliente: o do ano se ainda está livre e valendo; sem presente
 * ainda, a oferta de hoje (ele nasce quando a dona abre o Parabéns, `ensureGift`); usado, vencido ou oferta
 * desligada = nada. Uma consulta só para a lista inteira.
 */
export async function giftTextResolver(tx: Tx, tenantId: string, today: string): Promise<(clientId: string) => Gift | null> {
  const [offer] = await tx
    .select({ pct: tenants.birthdayOfferPct, days: tenants.birthdayOfferDays })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  const rows = await tx
    .select({
      clientId: birthdayGifts.clientId,
      pct: birthdayGifts.pct,
      validUntil: birthdayGifts.validUntil,
      appointmentId: birthdayGifts.appointmentId,
    })
    .from(birthdayGifts)
    .where(eq(birthdayGifts.year, Number(today.slice(0, 4))));
  const byClient = new Map(rows.map((r) => [r.clientId, r]));
  return (clientId) => {
    const g = byClient.get(clientId);
    if (g) return g.appointmentId || g.validUntil < today ? null : { pct: g.pct, validUntil: g.validUntil };
    return offer?.pct ? { pct: offer.pct, validUntil: giftValidUntil(today, offer.days) } : null;
  };
}
