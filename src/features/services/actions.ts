"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb, withTenant } from "@/db/client";
import { services, tenants } from "@/db/schema";
import { lockTenant } from "@/features/blocks/core";
import { messagingForInstance } from "@/features/messaging/evolution";
import { sendDirect } from "@/features/messaging/send";
import { recordMessage } from "@/features/messaging/store";
import { firstName } from "@/lib/names";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { canAs } from "@/features/team/permissions";
import { writableOrReadOnly } from "@/lib/writable";
import { nameTaken, normalizeName } from "./catalog";
import {
  duplicateService as copyService,
  insertService,
  listServices,
  reorderServices as saveOrder,
  setServiceActive as setActive,
  updateService,
} from "./core";
import { applyReprice, repricePreview, repriceText } from "./reprice";
import { serviceInput } from "./schema";

// Toda tela que lista serviços
const revalidate = () => {
  for (const p of ["/servicos", "/agenda", "/calendario", "/vagas", "/planos"]) revalidatePath(p);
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
  if (!canAs(me, "services.manage")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const rawId = formData.get("id");
  const id = rawId ? uuid.safeParse(rawId) : null;
  if (id && !id.success) return fail("NOT_ALLOWED");
  const parsed = parse(formData);
  if (!parsed.success) return fail("VALIDATION", String(parsed.error.issues[0]?.path[0] ?? ""));
  const input = parsed.data;
  try {
    const res = await withTenant(tenantId, async (tx) => {
      if (nameTaken(await listServices(tx), input.name, id?.data)) return "taken" as const;
      if (!id) return (await insertService(tx, tenantId, input)) ? "ok" : "missing";
      const [before] = await tx.select({ p: services.priceCents }).from(services).where(eq(services.id, id.data));
      if (!(await updateService(tx, id.data, input))) return "missing";
      if (!before || before.p === input.price) return "ok";
      return await repricePreview(tx, id.data, new Date());
    });
    if (res === "taken") return fail("NAME_TAKEN", "name");
    if (res === "missing") return fail("NOT_ALLOWED");
    revalidate();
    const reprice: RepriceInfo =
      typeof res === "string"
        ? { eligible: [], kept: 0 }
        : { eligible: res.eligible.map((e) => ({ ...e, startsAt: e.startsAt.toISOString() })), kept: res.kept };
    return ok({ reprice });
  } catch {
    return fail("UNKNOWN");
  }
}

export async function duplicateService(id: string): Promise<ActionResult<{ id: string }>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "services.manage")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (!uuid.safeParse(id).success) return fail("NOT_ALLOWED");
  try {
    const row = await withTenant(tenantId, (tx) => copyService(tx, tenantId, id));
    if (!row) return fail("NOT_ALLOWED");
    revalidate();
    return ok({ id: row.id });
  } catch {
    return fail("UNKNOWN");
  }
}

/** `false` exclui (arquiva), `true` desfaz. */
export async function setServiceActive(id: string, active: boolean): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "services.manage")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (!uuid.safeParse(id).success) return fail("NOT_ALLOWED");
  try {
    const found = await withTenant(tenantId, (tx) => setActive(tx, id, active));
    if (!found) return fail("NOT_ALLOWED");
    revalidate();
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

export async function reorderServices(ids: string[]): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "services.manage")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const parsed = z.array(uuid).max(500).safeParse(ids);
  if (!parsed.success) return fail("VALIDATION");
  try {
    await withTenant(tenantId, (tx) => saveOrder(tx, parsed.data));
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
    const done = await withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      return applyReprice(tx, p.data.serviceId, p.data.ids, now);
    });
    if (!done) return fail("NOT_ALLOWED");
    let notified = 0;
    if (p.data.notify && done.changed.length) {
      const [t] = await getDb().select({ instance: tenants.whatsappInstance }).from(tenants).where(eq(tenants.id, tenantId));
      const port = t?.instance ? messagingForInstance(t.instance) : null;
      for (const r of done.changed) {
        if (!r.phone || r.optedOut || !port) continue;
        const text = repriceText({
          firstName: firstName(r.clientName),
          service: done.service.name,
          startsAt: r.startsAt,
          priceCents: done.service.priceCents,
        });
        const res = await sendDirect(port, r.phone, text);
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
