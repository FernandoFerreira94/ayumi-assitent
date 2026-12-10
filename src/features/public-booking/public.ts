import { and, eq, isNull } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { services, tenants } from "@/db/schema";
import { loadFreeSlots } from "@/features/hours/free";
import { addDays, isDateStr, todayStr } from "@/lib/dates";
import { normalizeSlug, slugProblem } from "./slug";

export type PublicService = { id: string; name: string; durationMin: number; priceCents: number; needsDeposit: boolean };
/** `contactPhone`: telefone do estabelecimento (E.164) só para o link "Chamar no WhatsApp"; null se não cadastrou. */
export type PublicPage = { tenantId: string; name: string; contactPhone: string | null; services: PublicService[] };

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
    })
    .from(tenants)
    .where(and(eq(tenants.publicSlug, slug), eq(tenants.publicBookingOn, true), isNull(tenants.readOnlySince), isNull(tenants.closedAt)));
  return t ?? null;
}

/** Página pública `/s/<nome>`: nome do estabelecimento e serviços visíveis. Link desligado ou inexistente → null. */
// `now` faz parte do contrato (as Tasks 7 e 8 passam o mesmo relógio); a leitura de hoje não depende dele.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function loadPublicPage(slug: string, now: Date): Promise<PublicPage | null> {
  const t = await tenantBySlug(slug);
  if (!t) return null;
  const list = await withTenant(t.id, (tx) =>
    tx
      .select({
        id: services.id,
        name: services.name,
        durationMin: services.durationMin,
        priceCents: services.priceCents,
        needsDeposit: services.depositRequired,
      })
      .from(services)
      .where(and(eq(services.active, true), eq(services.bookable, true), eq(services.publicVisible, true)))
      .orderBy(services.position, services.name),
  );
  return { tenantId: t.id, name: t.name, contactPhone: t.businessPhone, services: list };
}

/**
 * Horários livres dos próximos dias da janela do estabelecimento (7, 14 ou 30) para um serviço. A resposta é só `{ date, times }`: nenhum nome,
 * serviço ou id de agendamento ocupado sai daqui (Review Focus 4). Serviço escondido ou que exige sinal → null.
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
      .select({ durationMin: services.durationMin, bufferMin: services.bufferMin })
      .from(services)
      .where(
        and(
          eq(services.id, serviceId),
          eq(services.active, true),
          eq(services.bookable, true),
          eq(services.publicVisible, true),
          eq(services.depositRequired, false),
        ),
      );
    if (!svc) return null;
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
