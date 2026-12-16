"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb, withTenant, type Tx } from "@/db/client";
import { professionals, services, tenants } from "@/db/schema";
import { lockTenant } from "@/features/blocks/core";
import { loadWaTenant, messagingForTenant } from "@/features/messaging/provider";
import { buildNotice } from "@/features/messaging/notice";
import { sendNoticeDirect } from "@/features/messaging/send";
import { recordMessage } from "@/features/messaging/store";
import { firstName } from "@/lib/names";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { canAs, type Actor } from "@/features/team/permissions";
import { writableOrReadOnly } from "@/lib/writable";
import { mayEditService } from "./by-professional";
import { nameTaken } from "./catalog";
import {
  AssignError,
  duplicateService as copyService,
  insertService,
  listServices,
  reorderServices as saveOrder,
  setServiceActive as setActive,
  setServiceProfessionals,
  updateService,
} from "./core";
import { applyReprice, repricePreview, repriceText, repriceVars } from "./reprice";
import { assignField, serviceInput } from "./schema";

// Toda tela que lista serviços
const revalidate = () => {
  for (const p of ["/servicos", "/meus-servicos", "/agenda", "/calendario", "/vagas", "/planos"]) revalidatePath(p);
};

const uuid = z.string().uuid();

const parse = (formData: FormData) =>
  serviceInput.safeParse({
    name: formData.get("name") ?? "",
    durationMin: formData.get("durationMin") ?? "",
    price: formData.get("price") ?? "",
    priceFrom: formData.get("priceFrom"),
    bufferMin: formData.get("bufferMin") ?? "0",
    color: formData.get("color") ?? "lav",
    notes: formData.get("notes"),
    bookable: formData.get("bookable"),
    showInSlots: formData.get("showInSlots"),
    returnDays: formData.get("returnDays"),
  });

// Vínculo e dono do serviço são sempre lidos no banco, nunca do que a tela mandou.
async function bondOf(tx: Tx, professionalId: string | null) {
  if (!professionalId) return null;
  const [p] = await tx.select({ bond: professionals.bond }).from(professionals).where(eq(professionals.id, professionalId));
  return p?.bond ?? null;
}

async function findService(tx: Tx, id: string) {
  const [s] = await tx
    .select({ name: services.name, priceCents: services.priceCents, ownerProfessionalId: services.ownerProfessionalId })
    .from(services)
    .where(eq(services.id, id));
  return s;
}

/** null = pode mexer; senão o erro a devolver. */
async function refusal(tx: Tx, me: Actor, id: string) {
  const service = await findService(tx, id);
  if (!service) return "NOT_ALLOWED" as const;
  return mayEditService(me, await bondOf(tx, me.professionalId), service) ? null : ("FORBIDDEN" as const);
}

export type RepriceInfo = { eligible: { id: string; clientName: string; startsAt: string }[]; kept: number };

/**
 * Cria (sem `id`) ou edita (com `id`). Nome repetido na mesma categoria volta como erro do campo.
 * Editando e mudando o preço, devolve `reprice`: os horários já marcados que podem ganhar o valor novo.
 */
export async function saveService(
  _prev: ActionResult<{ reprice: RepriceInfo }> | null,
  formData: FormData,
): Promise<ActionResult<{ reprice: RepriceInfo }>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  const rawId = formData.get("id");
  const id = rawId ? uuid.safeParse(rawId) : null;
  if (id && !id.success) return fail("NOT_ALLOWED");
  const parsed = parse(formData);
  if (!parsed.success) return fail("VALIDATION", String(parsed.error.issues[0]?.path[0] ?? ""));
  const input = parsed.data;
  const assign = assignField.safeParse(formData.get("assign"));
  if (!assign.success) return fail("VALIDATION", "assign");
  try {
    const res = await withTenant(tenantId, async (tx) => {
      const before = id ? await findService(tx, id.data) : null;
      if (id && !before) return "missing" as const;
      const owner = before ? before.ownerProfessionalId : me.role === "professional" ? me.professionalId : null;
      if (!mayEditService(me, await bondOf(tx, me.professionalId), { ownerProfessionalId: owner })) return "forbidden" as const;
      const sameOwner = (await listServices(tx)).filter((s) => s.ownerProfessionalId === owner);
      if (nameTaken(sameOwner, input.name, id?.data)) return "taken" as const;
      let serviceId = id?.data;
      if (!serviceId) serviceId = (await insertService(tx, tenantId, input, owner)).id;
      else if (!(await updateService(tx, serviceId, input))) return "missing" as const;
      // Sem o campo na tela, quem faz fica como está; serviço próprio não tem escolha.
      if (!owner && formData.has("assign")) await setServiceProfessionals(tx, tenantId, serviceId, assign.data);
      if (!before || before.priceCents === input.price) return "ok" as const;
      return await repricePreview(tx, serviceId, new Date());
    });
    if (res === "forbidden") return fail("FORBIDDEN");
    if (res === "taken") return fail("NAME_TAKEN", "name");
    if (res === "missing") return fail("NOT_ALLOWED");
    revalidate();
    const reprice: RepriceInfo =
      typeof res === "string"
        ? { eligible: [], kept: 0 }
        : { eligible: res.eligible.map((e) => ({ ...e, startsAt: e.startsAt.toISOString() })), kept: res.kept };
    return ok({ reprice });
  } catch (e) {
    if (e instanceof AssignError) return fail(e.code, e.code === "VALIDATION" ? "assign" : undefined);
    return fail("UNKNOWN");
  }
}

export async function duplicateService(id: string): Promise<ActionResult<{ id: string }>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  if (!uuid.safeParse(id).success) return fail("NOT_ALLOWED");
  try {
    const res = await withTenant(tenantId, async (tx) => {
      const no = await refusal(tx, me, id);
      return no ? { no } : { row: await copyService(tx, tenantId, id) };
    });
    if (res.no) return fail(res.no);
    if (!res.row) return fail("NOT_ALLOWED");
    revalidate();
    return ok({ id: res.row.id });
  } catch {
    return fail("UNKNOWN");
  }
}

/** `false` exclui (arquiva), `true` desfaz. */
export async function setServiceActive(id: string, active: boolean): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  if (!uuid.safeParse(id).success) return fail("NOT_ALLOWED");
  try {
    const no = await withTenant(tenantId, async (tx) => {
      const refused = await refusal(tx, me, id);
      if (refused) return refused;
      return (await setActive(tx, id, active)) ? null : ("NOT_ALLOWED" as const);
    });
    if (no) return fail(no);
    revalidate();
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Só a dona: o serviço próprio de quem deixou o aluguel vira do estabelecimento, feito por ela. */
export async function transferToSalon(serviceId: string): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "team.terms")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (!uuid.safeParse(serviceId).success) return fail("NOT_ALLOWED");
  try {
    const no = await withTenant(tenantId, async (tx) => {
      const service = await findService(tx, serviceId);
      if (!service) return "NOT_ALLOWED" as const;
      const owner = service.ownerProfessionalId;
      if (!owner || (await bondOf(tx, owner)) === "rent") return "FORBIDDEN" as const;
      const salon = (await listServices(tx)).filter((s) => !s.ownerProfessionalId);
      if (nameTaken(salon, service.name)) return "NAME_TAKEN" as const;
      await tx.update(services).set({ ownerProfessionalId: null }).where(eq(services.id, serviceId));
      await setServiceProfessionals(tx, tenantId, serviceId, {
        all: false,
        pros: [{ id: owner, priceCents: null, durationMin: null }],
      });
      return null;
    });
    if (no) return fail(no);
    revalidate();
    return ok();
  } catch (e) {
    if (e instanceof AssignError) return fail(e.code);
    return fail("UNKNOWN");
  }
}

export async function reorderServices(ids: string[]): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  const parsed = z.array(uuid).max(500).safeParse(ids);
  if (!parsed.success) return fail("VALIDATION");
  try {
    // Cada um reordena o que pode editar; o resto da lista fica onde está.
    const allowed = await withTenant(tenantId, async (tx) => {
      const bond = await bondOf(tx, me.professionalId);
      const mine = new Set((await listServices(tx)).filter((s) => mayEditService(me, bond, s)).map((s) => s.id));
      const order = parsed.data.filter((id) => mine.has(id));
      await saveOrder(tx, order);
      return order.length;
    });
    if (parsed.data.length && !allowed) return fail("FORBIDDEN");
    revalidate();
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * "Também nos marcados": põe o preço atual do serviço nos horários escolhidos que ainda passam na regra (conferida
 * de novo dentro do bloqueio do estúdio, então um horário que ganhou sinal nesse meio-tempo não muda).
 * Com `notify`, avisa pelo WhatsApp quem tem telefone e não pediu SAIR. Não mexe no Google.
 */
export async function applyServicePrice(
  serviceId: string,
  ids: string[],
  notify: boolean,
): Promise<ActionResult<{ changed: number; kept: number; notified: number }>> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = writable;
  const p = z.object({ serviceId: uuid, ids: z.array(uuid).max(500), notify: z.boolean() }).safeParse({ serviceId, ids, notify });
  if (!p.success) return fail("VALIDATION");
  try {
    const now = new Date();
    const res = await withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      const no = await refusal(tx, writable, p.data.serviceId);
      return no ? { no } : { done: await applyReprice(tx, p.data.serviceId, p.data.ids, now) };
    });
    if (res.no) return fail(res.no);
    const { done } = res;
    if (!done) return fail("NOT_ALLOWED");
    let notified = 0;
    if (p.data.notify && done.changed.length) {
      const wa = await loadWaTenant(getDb(), tenantId);
      const port = wa ? await messagingForTenant(wa) : null;
      for (const r of done.changed) {
        if (!r.phone || r.optedOut || !port) continue;
        const info = {
          firstName: firstName(r.clientName),
          service: done.service.name,
          startsAt: r.startsAt,
          priceCents: done.service.priceCents,
        };
        const text = repriceText(info);
        const res = await sendNoticeDirect(port, r.phone, buildNotice("preco_alterado", text, repriceVars(info)));
        if (!res.ok) continue;
        await withTenant(tenantId, (tx) =>
          recordMessage(tx, tenantId, {
            clientId: r.clientId,
            direction: "out",
            kind: "reminder",
            body: text,
            externalId: res.data.id,
            createdAt: new Date(),
          }),
        );
        notified++;
      }
    }
    revalidate();
    return ok({ changed: done.changed.length, kept: done.kept, notified });
  } catch {
    return fail("UNKNOWN");
  }
}
