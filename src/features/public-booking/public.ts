import { and, eq, isNull } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { professionals, services, tenants } from "@/db/schema";
import { payAmount, payOptions, type PublicPay } from "./pay-rules";
import { payOnlineFor } from "./settings";
import { getHours } from "@/features/hours/core";
import { loadFreeSlots } from "@/features/hours/free";
import { addDays, isDateStr, todayStr } from "@/lib/dates";
import { hoursLines, mergeWeeks, todayText, type SalonInfo } from "./salon-info";
import { normalizeSlug, slugProblem } from "./slug";

export type PublicService = {
  id: string;
  name: string;
  durationMin: number;
  priceCents: number;
  needsDeposit: boolean;
  /** Como a cliente pode pagar; vazio = pede sinal e não há pagamento online (só "Chame no WhatsApp"). */
  payOptions: PublicPay[];
  /** Sinal em centavos (preço × % do estabelecimento) */
  depositCents: number;
};
/** `contactPhone`: telefone do estabelecimento (E.164) só para o link "Chamar no WhatsApp"; null se não cadastrou. */
export type PublicPage = {
  tenantId: string;
  name: string;
  contactPhone: string | null;
  /** Dias de agenda aberta (7, 14 ou 30) e se a fila de espera está ligada: a página usa nos textos e no cartão da fila. */
  windowDays: number;
  waitlistOn: boolean;
  services: PublicService[];
  /** "Sobre o salão". Aqui qualquer visitante lê: só bairro e cidade, porque muita profissional atende em casa. */
  info: SalonInfo;
};

/**
 * Estabelecimento com o link ligado; sem RLS de propósito (a página é pública e ainda não sabe de quem é).
 * Conta em "só consulta" (`read_only_since`) ou encerrada (`closed_at`) é link desligado: não aceita agendamento novo.
 */
export async function tenantBySlug(slug: string) {
  if (normalizeSlug(slug) !== slug || slugProblem(slug)) return null;
  const [t] = await getDb()
    .select({
      id: tenants.id,
      name: tenants.name,
      whatsappInstance: tenants.whatsappInstance,
      businessPhone: tenants.businessPhone,
      windowDays: tenants.publicWindowDays,
      payFull: tenants.publicPayFull,
      waitlistOn: tenants.publicWaitlistOn,
      needsOk: tenants.publicNeedsOk,
      address: tenants.address,
      district: tenants.addressDistrict,
      city: tenants.addressCity,
      instagram: tenants.instagram,
      noticeHours: tenants.cancelNoticeHours,
      keepsDeposit: tenants.lateCancelKeepsDeposit,
    })
    .from(tenants)
    .where(and(eq(tenants.publicSlug, slug), eq(tenants.publicBookingOn, true), isNull(tenants.readOnlySince), isNull(tenants.closedAt)));
  return t ?? null;
}

/** Expediente somado das profissionais ativas; sem nenhuma, o padrão de `getHours`. */
async function salonWeek(tx: Tx) {
  const active = await tx.select({ id: professionals.id }).from(professionals).where(eq(professionals.active, true));
  if (!active.length) return getHours(tx);
  const weeks = [];
  // uma de cada vez: a transação usa uma conexão só
  for (const p of active) weeks.push(await getHours(tx, p.id));
  return mergeWeeks(weeks);
}

/** Página pública `/s/<nome>`: nome do estabelecimento, serviços visíveis e "Sobre o salão". Link desligado ou inexistente → null. */
export async function loadPublicPage(slug: string, now: Date): Promise<PublicPage | null> {
  const t = await tenantBySlug(slug);
  if (!t) return null;
  const { list, week } = await withTenant(t.id, async (tx) => {
    const payOnline = await payOnlineFor(tx, t.id);
    const [{ pct }] = await tx.select({ pct: tenants.depositPct }).from(tenants).where(eq(tenants.id, t.id));
    const rows = await tx
      .select({
        id: services.id,
        name: services.name,
        durationMin: services.durationMin,
        priceCents: services.priceCents,
        needsDeposit: services.depositRequired,
      })
      .from(services)
      .where(and(eq(services.active, true), eq(services.bookable, true), eq(services.publicVisible, true)))
      .orderBy(services.position, services.name);
    const list = rows.map((s) => ({
      ...s,
      payOptions: payOptions(
        { depositRequired: s.needsDeposit },
        { needsOk: t.needsOk, payFull: t.payFull, payOnline },
      ),
      depositCents: payAmount("deposit", s.priceCents, pct),
    }));
    return { list, week: await salonWeek(tx) };
  });
  const info: SalonInfo = {
    todayText: todayText(week, now),
    hours: hoursLines(week),
    area: [t.district, t.city].filter(Boolean).join(", ") || null,
    instagram: t.instagram?.replace(/^@/, "") || null,
    noticeHours: t.noticeHours,
  };
  return {
    tenantId: t.id,
    name: t.name,
    contactPhone: t.businessPhone,
    windowDays: t.windowDays,
    waitlistOn: t.waitlistOn,
    services: list,
    info,
  };
}

/**
 * Horários livres dos próximos dias da janela do estabelecimento (7, 14 ou 30) para um serviço. A resposta é só `{ date, times }`: nenhum nome,
 * serviço ou id de agendamento ocupado sai daqui (Review Focus 4). Serviço escondido, ou com sinal sem pagamento online → null.
 */
export async function loadPublicSlots(
  slug: string,
  serviceId: string,
  from: string,
  now: Date,
): Promise<{ date: string; times: string[] }[] | null> {
  if (!isDateStr(from)) return null;
  const t = await tenantBySlug(slug);
  if (!t) return null;
  return withTenant(t.id, async (tx) => {
    const [svc] = await tx
      .select({ durationMin: services.durationMin, bufferMin: services.bufferMin, deposit: services.depositRequired })
      .from(services)
      .where(
        and(
          eq(services.id, serviceId),
          eq(services.active, true),
          eq(services.bookable, true),
          eq(services.publicVisible, true),
        ),
      );
    if (!svc) return null;
    // Serviço com sinal só agenda quando o link consegue cobrar (senão: "Chame no WhatsApp")
    if (svc.deposit && !payOptions({ depositRequired: true }, { needsOk: t.needsOk, payFull: t.payFull, payOnline: await payOnlineFor(tx, t.id) }).length)
      return null;
    // Nunca antes de hoje, nunca além da janela do estabelecimento
    const today = todayStr(now);
    const start = from < today ? today : from;
    const limit = addDays(today, t.windowDays - 1);
    if (start > limit) return [];
    const days = Math.min(t.windowDays, 1 + daysBetween(start, limit));
    const slots = await loadFreeSlots(tx, { from: start, days, durationMin: svc.durationMin + svc.bufferMin, now });
    return slots.map((d) => ({ date: d.date, times: d.times }));
  });
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}
