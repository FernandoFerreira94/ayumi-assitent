import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { professionals, services, tenants } from "@/db/schema";
import { asksDeposit, payAmount, payOptions, type PayWay, type PublicPay } from "./pay-rules";
import { loadAnySlots, loadPublicTeam, prosFor, type ProOffer } from "./offers";
import { salonPayWay, servicePayWay } from "./pay-way";
import { getHours, getHoursOfEach } from "@/features/hours/core";
import { loadFreeSlots } from "@/features/hours/free";
import { waConnectedSql } from "@/features/messaging/provider";
import { addDays, isDateStr, todayStr } from "@/lib/dates";
import { hoursLines, mergeWeeks, today, type SalonInfo } from "./salon-info";
import { normalizeSlug, slugProblem } from "./slug";

export type PublicService = {
  id: string;
  name: string;
  durationMin: number;
  priceCents: number;
  /** Pede sinal: pela marca do serviço ou pelo sinal geral */
  needsDeposit: boolean;
  /** Por onde o link receberia este serviço; null = não há como cobrar */
  way: PayWay | null;
  /** Entra na lista de espera pelo link (o serviço não tem a marca de sinal) */
  waitlist: boolean;
  /** Como a cliente pode pagar; vazio = pede sinal e não há pagamento online (só "Chame no WhatsApp"). */
  payOptions: PublicPay[];
  /** Sinal em centavos (preço × % do estabelecimento) */
  depositCents: number;
  /** Quem faz o serviço, com o preço, o tempo e o sinal de cada um; vazio = estabelecimento de uma pessoa só. */
  pros: (ProOffer & { depositCents: number })[];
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
      // Só o sim ou não: esta consulta alimenta uma página pública
      whatsappConnected: sql<boolean>`${waConnectedSql}`,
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
    })
    .from(tenants)
    .where(and(eq(tenants.publicSlug, slug), eq(tenants.publicBookingOn, true), isNull(tenants.readOnlySince), isNull(tenants.closedAt)));
  return t ?? null;
}

/** Expediente somado das profissionais ativas; sem nenhuma, o padrão de `getHours`. */
export async function salonWeek(tx: Tx) {
  const active = await tx.select({ id: professionals.id }).from(professionals).where(eq(professionals.active, true));
  if (!active.length) return getHours(tx);
  return mergeWeeks(await getHoursOfEach(tx, active.map((p) => p.id)));
}

/** Página pública `/s/<nome>`: nome do estabelecimento, serviços visíveis e "Sobre o salão". Link desligado ou inexistente → null. */
export async function loadPublicPage(slug: string, now: Date): Promise<PublicPage | null> {
  const t = await tenantBySlug(slug);
  if (!t) return null;
  const { list, week } = await withTenant(t.id, async (tx) => {
    const salonWay = await salonPayWay(tx, t.id);
    const [{ pct, deposit }] = await tx
      .select({ pct: tenants.depositPct, deposit: tenants.publicDeposit })
      .from(tenants)
      .where(eq(tenants.id, t.id));
    const rows = await tx
      .select({
        id: services.id,
        name: services.name,
        durationMin: services.durationMin,
        priceCents: services.priceCents,
        depositRequired: services.depositRequired,
        assignAll: services.assignAll,
        ownerProfessionalId: services.ownerProfessionalId,
      })
      .from(services)
      .where(and(eq(services.active, true), eq(services.bookable, true), eq(services.publicVisible, true)))
      .orderBy(services.position, services.name);
    const team = await loadPublicTeam(tx);
    const list: PublicService[] = [];
    for (const { assignAll, ownerProfessionalId, depositRequired, ...s } of rows) {
      const pros = team ? prosFor({ ...s, assignAll, ownerProfessionalId }, team) : [];
      if (team && !pros.length) continue; // ninguém da equipe faz
      const way = team ? await servicePayWay(tx, { ownerProfessionalId }, salonWay) : salonWay;
      const needsDeposit = asksDeposit({ depositRequired, priceCents: s.priceCents }, { deposit, pct, way });
      list.push({
        ...s,
        needsDeposit,
        way,
        waitlist: !depositRequired,
        payOptions: payOptions({ depositRequired: needsDeposit }, { needsOk: t.needsOk, payFull: t.payFull, way }),
        depositCents: payAmount("deposit", s.priceCents, pct),
        pros: pros.map((p) => ({ ...p, depositCents: payAmount("deposit", p.priceCents, pct) })),
      });
    }
    return { list, week: await salonWeek(tx) };
  });
  const info: SalonInfo = {
    ...today(week, now),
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
 * Com equipe: os horários de `professionalId` (null se ele não faz o serviço) ou, sem ele, os de todos, e `who` diz quem fica com cada um.
 */
export async function loadPublicSlots(
  slug: string,
  serviceId: string,
  from: string,
  now: Date,
  professionalId?: string,
): Promise<{ date: string; times: string[]; who?: Record<string, string> }[] | null> {
  if (!isDateStr(from)) return null;
  const t = await tenantBySlug(slug);
  if (!t) return null;
  return withTenant(t.id, async (tx) => {
    const [svc] = await tx
      .select({
        id: services.id,
        priceCents: services.priceCents,
        durationMin: services.durationMin,
        bufferMin: services.bufferMin,
        deposit: services.depositRequired,
        assignAll: services.assignAll,
        ownerProfessionalId: services.ownerProfessionalId,
      })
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
    const team = await loadPublicTeam(tx);
    const pros = team ? prosFor(svc, team) : [];
    const pro = pros.find((p) => p.id === professionalId);
    if (team ? !pros.length || (professionalId && !pro) : professionalId) return null;
    // Serviço com sinal só agenda quando o link consegue cobrar (senão: "Chame no WhatsApp")
    if (svc.deposit) {
      const salonWay = await salonPayWay(tx, t.id);
      const way = team ? await servicePayWay(tx, svc, salonWay) : salonWay;
      if (!payOptions({ depositRequired: true }, { needsOk: t.needsOk, payFull: t.payFull, way }).length) return null;
    }
    // Nunca antes de hoje, nunca além da janela do estabelecimento
    const today = todayStr(now);
    const start = from < today ? today : from;
    const limit = addDays(today, t.windowDays - 1);
    if (start > limit) return [];
    const days = Math.min(t.windowDays, 1 + daysBetween(start, limit));
    if (team && !pro) return loadAnySlots(tx, { from: start, days, bufferMin: svc.bufferMin, now, pros });
    const durationMin = (pro ?? svc).durationMin + svc.bufferMin;
    const slots = await loadFreeSlots(tx, { from: start, days, durationMin, now, professionalId: pro?.id });
    return slots.map((d) => ({ date: d.date, times: d.times }));
  });
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}
