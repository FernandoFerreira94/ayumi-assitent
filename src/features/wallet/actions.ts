"use server";

import { revalidatePath } from "next/cache";
import { withTenant } from "@/db/client";
import { fail, ok, type ActionResult, type ErrorCode } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import type { Tx } from "@/db/client";
import { inClientScope, scopeFor } from "@/features/clients/scope";
import { canAs } from "@/features/team/permissions";
import { z } from "zod";
import { lockTenant } from "@/features/blocks/core";
import { PAYMENT_METHODS } from "@/features/appointments/payment";
import { parseDiscount } from "@/features/appointments/pricing";
import { formatShortDate, todayStr } from "@/lib/dates";
import { getWalletSettings, refundCredit, saveWalletSettings } from "./core";
import {
  clientPackageList,
  createTemplate,
  deleteTemplate,
  listTemplates,
  sellPackage,
  setTemplatePaused,
  updateTemplate,
  type SellRefusal,
} from "./packages";
import { canEditOffer, offerActorOf, offerOwnership, resolveScope, type OfferActor } from "./offer-actor";
import { createPromotion, deletePromotion, listPromotions, setPromotionPaused, updatePromotion } from "./promotions";
import { parsePromotionDraft } from "./promotion-rules";
import { isDeleteWord, parseOfferEdit, parsePackageDraft, parsePolicy, type DeleteOutcome } from "./rules";
import type { PackageOnHand } from "./session-use";
import { professionalNames } from "./names";
import { hidePromotionPrices, hideTemplatePrices, promotionView, templateView, visibleTo, type PromotionView, type TemplateView } from "./views";

/** Quem pediu, se pode criar e mexer em ofertas (dona, ou profissional com a chave). Gerente nem vai ao banco. */
async function offerSession() {
  const me = await requireTenant();
  if (me.role === "admin") return null;
  const actor: OfferActor =
    me.role === "owner" ? { mode: "salon" } : await withTenant(me.tenantId, (tx) => offerActorOf(tx, me));
  return actor?.mode ? { ...me, actor } : null;
}

/** A oferta existe e quem pediu mexe nela. A dona não precisa olhar a linha: o update já diz se achou. */
async function mayEdit(tx: Tx, actor: NonNullable<OfferActor>, target: "promotion" | "package", id: string) {
  if (actor.mode === "salon") return true;
  const offer = await offerOwnership(tx, target, id);
  return !!offer && canEditOffer(actor, offer);
}

const createdBy = (actor: NonNullable<OfferActor>) => (actor.mode === "own" ? actor.professionalId : null);

/** Ajustes > Pagamentos: sinal sugerido, política de cancelamento/falta, validade de pacote e chave Pix. */
export async function saveWalletSettingsAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const me = await requireTenant();
  // Dinheiro do salão: só quem mexe no Financeiro (dona e gerente)
  if (!canAs(me, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const get = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v : undefined;
  };
  const parsed = parsePolicy({
    depositPct: get("depositPct"),
    cancelNoticeHours: get("cancelNoticeHours"),
    packageValidDays: get("packageValidDays"),
    pixKey: get("pixKey"),
    lateCancelKeepsDeposit: get("lateCancelKeepsDeposit"),
    noShowKeepsDeposit: get("noShowKeepsDeposit"),
    noShowUsesSession: get("noShowUsesSession"),
  });
  if (!parsed.ok) return fail("VALIDATION", parsed.field);
  try {
    await withTenant(tenantId, (tx) => saveWalletSettings(tx, tenantId, { ...parsed.policy, pixKey: parsed.pixKey }));
    revalidatePath("/ajustes", "layout");
    revalidatePath("/planos");
    revalidatePath("/pagamentos");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Devolve à cliente parte ou todo o crédito dela (estorno manual: Pix, dinheiro ou cartão). */
export async function refundCreditAction(input: {
  clientId: string;
  amount: string;
  method: string | null;
}): Promise<ActionResult> {
  const me = await requireTenant();
  // Dinheiro do salão: só quem mexe no Financeiro (dona e gerente)
  if (!canAs(me, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId, userId } = me;
  const p = z
    .object({ clientId: z.string().uuid(), method: z.enum(PAYMENT_METHODS).nullable() })
    .safeParse({ clientId: input.clientId, method: input.method });
  const amount = parseDiscount("brl", input.amount);
  if (!p.success) return fail("VALIDATION");
  if (!amount || amount === "invalid") return fail("VALIDATION", "amount");
  try {
    const res = await withTenant(tenantId, async (tx) => {
      // dois aparelhos devolvendo o mesmo crédito: um espera o outro
      await lockTenant(tx, tenantId);
      return refundCredit(tx, {
        tenantId,
        clientId: p.data.clientId,
        amountCents: amount.value,
        method: p.data.method,
        createdBy: userId,
      });
    });
    if (res === "too_much") return fail("VALIDATION", "amount");
    revalidatePath("/financeiro");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Modelos de pacote do salão, com preço de hoje, a frase pronta e a situação da promoção. */
export async function loadPackageTemplates(): Promise<ActionResult<{ templates: TemplateView[]; validDays: number }>> {
  const me = await requireTenant();
  const { tenantId } = me;
  try {
    return await withTenant(tenantId, async (tx) => {
      // Gerente segue como antes; a profissional só recebe o que o contrato dela deixa ver
      const actor = me.role === "professional" ? await offerActorOf(tx, me) : ({ mode: "salon" } as const);
      if (!actor) return fail("FORBIDDEN");
      const days = (await getWalletSettings(tx)).packageValidDays;
      const today = todayStr();
      const names = await professionalNames(tx);
      const templates = visibleTo(actor, await listTemplates(tx)).map((t) => {
        const view = templateView(t, days, today, names, canEditOffer(actor, t));
        return view.editable ? view : hideTemplatePrices(view);
      });
      return ok({ templates, validDays: days });
    });
  } catch {
    return fail("UNKNOWN");
  }
}

/** Cria um modelo: "Pague X, leve Y" ou "Pacote de sessões", com 1 ou mais serviços e promoção opcional. */
export async function createPackageTemplateAction(input: {
  kind: string;
  name: string;
  serviceIds: string[];
  sessionsPaid: string;
  sessionsTotal: string;
  price: string;
  /** como o preço foi digitado: preço final (padrão) ou desconto em % / R$ sobre o valor cheio */
  priceMode?: "final" | "pct" | "brl";
  startsOn?: string;
  endsOn?: string;
  maxClients?: string;
  /** profissionais do escopo; vazio = salão todo (no modo próprio é ignorado) */
  professionalIds?: string[];
}): Promise<ActionResult> {
  const me = await offerSession();
  if (!me) return fail("FORBIDDEN");
  const { tenantId, actor } = me;
  const byDiscount = input.kind === "sessions" && (input.priceMode === "pct" || input.priceMode === "brl");
  const price = parseDiscount(byDiscount ? input.priceMode : "brl", input.price);
  if (byDiscount && (!price || price === "invalid")) return fail("VALIDATION", "priceCents");
  const parsed = parsePackageDraft({
    ...input,
    serviceIds: Array.isArray(input.serviceIds) ? input.serviceIds.map(String) : [],
    priceCents: input.kind === "sessions" && !byDiscount ? (price && price !== "invalid" ? price.value : null) : 0,
    discount: byDiscount && price && price !== "invalid" ? price : null,
  });
  if (!parsed.ok) return fail("VALIDATION", parsed.field);
  try {
    const res = await withTenant(tenantId, async (tx) => {
      const scope = await resolveScope(tx, actor, input.professionalIds);
      if (!scope.ok) return scope;
      const owner = { professionalIds: scope.data, createdByProfessionalId: createdBy(actor) };
      const id = await createTemplate(tx, tenantId, parsed.draft, owner);
      return id ? ok() : fail("VALIDATION", "serviceIds");
    });
    if (!res.ok) return res;
    revalidatePath("/ajustes", "layout");
    revalidatePath("/planos");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Edita nome, período e limite do pacote à venda (ex.: um vencido ganha um período novo). */
export async function updatePackageTemplateAction(input: {
  id: string;
  name: string;
  startsOn?: string;
  endsOn?: string;
  maxClients?: string;
  /** undefined = escopo como está */
  professionalIds?: string[];
}): Promise<ActionResult> {
  const me = await offerSession();
  if (!me) return fail("FORBIDDEN");
  const { tenantId, actor } = me;
  if (!z.string().uuid().safeParse(input.id).success) return fail("VALIDATION");
  const parsed = parseOfferEdit(input);
  if (!parsed.ok) return fail("VALIDATION", parsed.field);
  try {
    const res = await withTenant(tenantId, async (tx) => {
      if (!(await mayEdit(tx, actor, "package", input.id))) return fail("FORBIDDEN");
      const scope = input.professionalIds === undefined ? null : await resolveScope(tx, actor, input.professionalIds);
      if (scope && !scope.ok) return scope;
      return (await updateTemplate(tx, input.id, parsed.edit, scope?.data)) ? ok() : fail("NOT_FOUND");
    });
    if (!res.ok) return res;
    revalidatePath("/planos");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * Excluir pacote ou promoção. Só com a palavra digitada (conferida aqui também). Nunca usado = apaga de vez;
 * já vendido/usado = sai da lista e para de valer, e o histórico das clientes fica.
 */
export async function deleteOfferAction(input: {
  target: "promotion" | "package";
  id: string;
  confirm: string;
}): Promise<ActionResult<{ outcome: DeleteOutcome }>> {
  const me = await offerSession();
  if (!me) return fail("FORBIDDEN");
  const { tenantId, actor } = me;
  const p = z
    .object({ target: z.enum(["promotion", "package"]), id: z.string().uuid(), confirm: z.string().max(40) })
    .safeParse(input);
  if (!p.success || !isDeleteWord(p.data.confirm)) return fail("VALIDATION", "confirm");
  try {
    const outcome = await withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      if (!(await mayEdit(tx, actor, p.data.target, p.data.id))) return "forbidden";
      return p.data.target === "package" ? deleteTemplate(tx, p.data.id) : deletePromotion(tx, p.data.id);
    });
    if (outcome === "forbidden") return fail("FORBIDDEN");
    if (!outcome) return fail("NOT_FOUND");
    revalidatePath("/ajustes", "layout");
    revalidatePath("/planos");
    return ok({ outcome });
  } catch {
    return fail("UNKNOWN");
  }
}

/** Edita a promoção de desconto. Quem já usou guarda o desconto do próprio agendamento. */
export async function updatePromotionAction(input: {
  id: string;
  name?: string;
  discountKind: string;
  discountValue: string;
  serviceIds: string[];
  startsOn?: string;
  endsOn?: string;
  maxClients?: string;
  /** undefined = escopo como está */
  professionalIds?: string[];
}): Promise<ActionResult> {
  const me = await offerSession();
  if (!me) return fail("FORBIDDEN");
  const { tenantId, actor } = me;
  if (!z.string().uuid().safeParse(input.id).success) return fail("VALIDATION");
  const parsed = parsePromotionDraft({
    ...input,
    discount: parseDiscount(input.discountKind, input.discountValue),
    serviceIds: Array.isArray(input.serviceIds) ? input.serviceIds.map(String) : [],
  });
  if (!parsed.ok) return fail("VALIDATION", parsed.field);
  try {
    const res = await withTenant(tenantId, async (tx) => {
      if (!(await mayEdit(tx, actor, "promotion", input.id))) return fail("FORBIDDEN");
      const scope = input.professionalIds === undefined ? null : await resolveScope(tx, actor, input.professionalIds);
      if (scope && !scope.ok) return scope;
      const done = await updatePromotion(tx, input.id, parsed.draft, scope?.data);
      if (done === false) return fail("VALIDATION", "serviceIds");
      return done === null ? fail("NOT_FOUND") : ok();
    });
    if (!res.ok) return res;
    revalidatePath("/ajustes", "layout");
    revalidatePath("/planos");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Vende um pacote para a cliente (pago na hora; entra no caixa do dia). */
export async function sellPackageAction(input: {
  clientId: string;
  templateId: string;
  method: string | null;
}): Promise<ActionResult<{ name: string; sessions: number; expiresOn: string }>> {
  const me = await offerSession();
  if (!me) return fail("FORBIDDEN");
  const { tenantId, userId, actor } = me;
  const p = z
    .object({
      clientId: z.string().uuid(),
      templateId: z.string().uuid(),
      method: z.enum(PAYMENT_METHODS).nullable(),
    })
    .safeParse(input);
  if (!p.success) return fail("VALIDATION");
  try {
    const sold = await withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      // A profissional vende só o que é dela, e só para cliente que ela enxerga
      if (!(await mayEdit(tx, actor, "package", p.data.templateId))) return "forbidden";
      if (actor.mode === "own" && !(await inClientScope(tx, p.data.clientId, await scopeFor(tx, me))))
        return "forbidden";
      return sellPackage(tx, { tenantId, ...p.data, today: todayStr(), createdBy: userId });
    });
    if (sold === "forbidden") return fail("FORBIDDEN");
    if (!sold.ok) return fail(REFUSAL[sold.reason]);
    revalidatePath("/financeiro");
    revalidatePath("/clientes");
    revalidatePath("/planos");
    return ok({ name: sold.name, sessions: sold.sessions, expiresOn: formatShortDate(sold.expiresOn) });
  } catch {
    return fail("UNKNOWN");
  }
}

const REFUSAL: Record<SellRefusal, ErrorCode> = {
  not_found: "NOT_FOUND",
  scheduled: "PROMO_NOT_STARTED",
  ended: "PROMO_ENDED",
  sold_out: "PROMO_SOLD_OUT",
  already_bought: "PROMO_ALREADY_BOUGHT",
  paused: "PROMO_PAUSED",
};

/** Promoções de desconto (com situação, usos e o texto para divulgar). */
export async function loadPromotions(): Promise<ActionResult<PromotionView[]>> {
  const me = await requireTenant();
  const { tenantId } = me;
  try {
    const today = todayStr();
    return await withTenant(tenantId, async (tx) => {
      const actor = me.role === "professional" ? await offerActorOf(tx, me) : ({ mode: "salon" } as const);
      if (!actor) return fail("FORBIDDEN");
      const names = await professionalNames(tx);
      return ok(
        visibleTo(actor, await listPromotions(tx)).map((p) => {
          const view = promotionView(p, today, names, canEditOffer(actor, p));
          return view.editable ? view : hidePromotionPrices(view);
        }),
      );
    });
  } catch {
    return fail("UNKNOWN");
  }
}

/** Cria a promoção de desconto no agendamento ("as 30 primeiras que agendarem ganham 20%"). */
export async function createPromotionAction(input: {
  name?: string;
  discountKind: string;
  discountValue: string;
  serviceIds: string[];
  startsOn?: string;
  endsOn?: string;
  maxClients?: string;
  professionalIds?: string[];
}): Promise<ActionResult> {
  const me = await offerSession();
  if (!me) return fail("FORBIDDEN");
  const { tenantId, actor } = me;
  const parsed = parsePromotionDraft({
    ...input,
    discount: parseDiscount(input.discountKind, input.discountValue),
    serviceIds: Array.isArray(input.serviceIds) ? input.serviceIds.map(String) : [],
  });
  if (!parsed.ok) return fail("VALIDATION", parsed.field);
  try {
    const res = await withTenant(tenantId, async (tx) => {
      const scope = await resolveScope(tx, actor, input.professionalIds);
      if (!scope.ok) return scope;
      const owner = { professionalIds: scope.data, createdByProfessionalId: createdBy(actor) };
      const id = await createPromotion(tx, tenantId, parsed.draft, owner);
      return id ? ok() : fail("VALIDATION", "serviceIds");
    });
    if (!res.ok) return res;
    revalidatePath("/ajustes", "layout");
    revalidatePath("/planos");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Desativar ou reativar uma promoção de desconto ou a venda de um pacote (nunca exclui). */
export async function promotionControlAction(input: {
  target: "promotion" | "package";
  id: string;
  action: "pause" | "resume";
}): Promise<ActionResult> {
  const me = await offerSession();
  if (!me) return fail("FORBIDDEN");
  const { tenantId, actor } = me;
  const p = z
    .object({
      target: z.enum(["promotion", "package"]),
      id: z.string().uuid(),
      action: z.enum(["pause", "resume"]),
    })
    .safeParse(input);
  if (!p.success) return fail("VALIDATION");
  const { target, id, action } = p.data;
  try {
    const done = await withTenant(tenantId, async (tx) => {
      if (!(await mayEdit(tx, actor, target, id))) return "forbidden";
      return target === "package"
        ? setTemplatePaused(tx, id, action === "pause")
        : setPromotionPaused(tx, id, action === "pause");
    });
    if (done === "forbidden") return fail("FORBIDDEN");
    if (!done) return fail("NOT_FOUND");
    revalidatePath("/ajustes", "layout");
    revalidatePath("/planos");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

export type RunningPromotion = Pick<
  PromotionView,
  "id" | "name" | "discount" | "serviceIds" | "label" | "left" | "maxClients" | "professionalIds"
>;

/** Promoções valendo hoje, para a folha de agendar mostrar e aplicar (a vaga de verdade é contada ao salvar). */
export async function loadRunningPromotions(): Promise<ActionResult<RunningPromotion[]>> {
  const { tenantId } = await requireTenant();
  try {
    const today = todayStr();
    const rows = await withTenant(tenantId, (tx) => listPromotions(tx));
    return ok(
      rows
        .map((p) => promotionView(p, today))
        .filter((p) => p.status === "running")
        .map(({ id, name, discount, serviceIds, label, left, maxClients, professionalIds }) => ({
          id,
          name,
          discount,
          serviceIds,
          label,
          left,
          maxClients,
          professionalIds,
        })),
    );
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * Pacotes da cliente com sessão sobrando (folha de agendar): a tela mostra antes de salvar "Sessão 3 de 6" e o
 * total certo, com a mesma regra que o servidor usa ao gravar (`session-use.chooseSession`).
 */
export async function loadClientPackages(clientId: string): Promise<ActionResult<PackageOnHand[]>> {
  const { tenantId } = await requireTenant();
  if (!z.string().uuid().safeParse(clientId).success) return fail("VALIDATION", "clientId");
  try {
    const { rows, names } = await withTenant(tenantId, async (tx) => ({
      rows: await clientPackageList(tx, clientId, todayStr()),
      names: await professionalNames(tx),
    }));
    return ok(
      rows
        .filter((p) => p.left > 0)
        .map(({ id, name, serviceIds, sessionsTotal, priceCents, expiresOn, left, professionalIds }) => ({
          professionalIds,
          professionalNames: professionalIds?.map((p) => names[p] ?? "profissional"),
          id,
          name,
          serviceIds,
          sessionsTotal,
          priceCents,
          expiresOn,
          left,
        })),
    );
  } catch {
    return fail("UNKNOWN");
  }
}
