"use server";

import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { withTenant, type Tx } from "@/db/client";
import { clientPackages, clients } from "@/db/schema";
import { relinkOnRenew } from "@/features/fixed-slots/core";
import { getHours } from "@/features/hours/core";
import { sendPackageBalanceLinkNow, sendPackageLinkNow, type PackageLinkOutcome } from "@/features/payments/package-link";
import {
  checkPackageLinkAt,
  firstBookedDate,
  packageLinkShortcuts,
  type LinkShortcut,
} from "@/features/payments/package-link-schedule";
import { fail, ok, type ActionResult, type ErrorCode } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { canAs, type Actor } from "@/features/team/permissions";
import { canSeeMoney } from "@/features/team/access";
import { inClientScope, scopeFor } from "@/features/clients/scope";
import { writableOrReadOnly } from "@/lib/writable";
import { z } from "zod";
import { lockTenant } from "@/features/blocks/core";
import { PAYMENT_METHODS, type PaymentMethod } from "@/features/appointments/payment";
import { parseDiscount } from "@/features/appointments/pricing";
import { formatShortDate, todayStr } from "@/lib/dates";
import { clientBalance, getWalletSettings, refundCredit, saveWalletSettings } from "./core";
import {
  cancelPendingPackage,
  clientPackageList,
  createTemplate,
  deleteTemplate,
  listTemplates,
  receivePackageBalance,
  sellPackage,
  setTemplatePaused,
  updateTemplate,
} from "./packages";
import {
  canEditOffer,
  maySeeSale,
  maySellPackage,
  offerActorOf,
  offerOwnership,
  resolveScope,
  type OfferActor,
} from "./offer-actor";
import { inScope } from "./offer-scope";
import {
  createPromotion,
  deletePromotion,
  listPromotions,
  promotionIdsUsedBy,
  setPromotionPaused,
  updatePromotion,
} from "./promotions";
import { parsePromotionDraft } from "./promotion-rules";
import { isDeleteWord, parseOfferEdit, parsePackageDraft, parsePolicy, type DeleteOutcome } from "./rules";
import type { PackageOnHand } from "./session-use";
import { CHECK_FAILURE, linkSaleBlocker, REFUSAL } from "./sale-guards";
import { professionalNames } from "./names";
import { promotionView, promotionViews, templateView, type PromotionView, type TemplateView } from "./views";

/** Quem pediu, se pode criar e mexer em ofertas (dona, ou profissional com a chave). Gerente nem vai ao banco. */
async function offerSession() {
  const me = await writableOrReadOnly();
  if (!me.ok) return { ok: false as const, refused: "ACCOUNT_READ_ONLY" as const };
  if (me.role === "admin") return { ok: false as const, refused: "FORBIDDEN" as const };
  const actor: OfferActor =
    me.role === "owner" ? { mode: "salon" } : await withTenant(me.tenantId, (tx) => offerActorOf(tx, me));
  return actor ? { ...me, actor } : { ok: false as const, refused: "FORBIDDEN" as const };
}

/** A oferta existe e quem pediu mexe nela. A dona não precisa olhar a linha: o update já diz se achou. */
async function mayEdit(tx: Tx, actor: NonNullable<OfferActor>, target: "promotion" | "package", id: string) {
  if (actor.mode === "salon") return true;
  const offer = await offerOwnership(tx, target, id);
  return !!offer && canEditOffer(actor, offer);
}

const createdBy = (actor: NonNullable<OfferActor>) => (actor.mode === "own" ? actor.professionalId : null);

/** Ajustes > Pagamentos: sinal sugerido, política de cancelamento/falta, validade de pacote, chave Pix e taxa do cartão. */
export async function saveWalletSettingsAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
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
    cardFeePct: get("cardFeePct"),
    lateCancelKeepsDeposit: get("lateCancelKeepsDeposit"),
    noShowKeepsDeposit: get("noShowKeepsDeposit"),
    noShowUsesSession: get("noShowUsesSession"),
  });
  if (!parsed.ok) return fail("VALIDATION", parsed.field);
  try {
    await withTenant(tenantId, (tx) =>
      saveWalletSettings(tx, tenantId, { ...parsed.policy, pixKey: parsed.pixKey, cardFeeBps: parsed.cardFeeBps }),
    );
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
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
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
      const days = (await getWalletSettings(tx)).packageValidDays;
      const today = todayStr();
      const names = await professionalNames(tx);
      // Lista de venda: a profissional (com ou sem a chave) recebe os do salão todo e os que a incluem
      const sellable = (await listTemplates(tx)).filter((t) => maySeeSale(me, t.professionalIds));
      return ok({ templates: sellable.map((t) => templateView(t, days, today, names)), validDays: days });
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
  if (!me.ok) return fail(me.refused);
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
  if (!me.ok) return fail(me.refused);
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
  if (!me.ok) return fail(me.refused);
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
  if (!me.ok) return fail(me.refused);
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

/** O que aconteceu com o link de uma venda: agendado, ou o resultado do envio na hora. */
type SaleLink = "scheduled" | PackageLinkOutcome;

/** Resultado do envio do link como código do catálogo (`sent` não é erro). */
const LINK_FAILURE: Record<Exclude<PackageLinkOutcome, "sent">, ErrorCode> = {
  not_pending: "PACKAGE_NOT_PENDING",
  no_phone: "NO_PHONE",
  no_mercadopago: "PAY_LINK_OFF",
  whatsapp_unavailable: "WHATSAPP_UNAVAILABLE",
  messages_exhausted: "MESSAGES_EXHAUSTED",
  messages_paused: "MESSAGES_PAUSED",
  send_failed: "PACKAGE_LINK_NOT_SENT",
};

type SaleTx = { refused: ErrorCode; field?: string } | { sold: Awaited<ReturnType<typeof sellPackage>> };


const revalidatePackages = () => {
  revalidatePath("/financeiro");
  revalidatePath("/clientes");
  revalidatePath("/planos");
};

/**
 * Vende um pacote para a cliente. Pix/dinheiro/cartão: pago na hora (entra no caixa do dia). "link": venda pendente
 * de `chargeCents` (valor editável); sem `linkDate` manda o link já (depois do commit), com data agenda dentro do
 * expediente. O pacote só ativa quando o link é pago. Falha no envio na hora não desfaz a venda: `link` traz o motivo
 * e a carteira oferece "Reenviar link".
 */
export async function sellPackageAction(input: {
  clientId: string;
  templateId: string;
  method: string | null;
  chargeCents?: number;
  linkDate?: string;
  linkTime?: string;
}): Promise<
  ActionResult<{ name: string; sessions: number; expiresOn: string; clientPackageId: string; link: SaleLink | null }>
> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  // Vender pacote é de dona, gerente e profissional (esta, só para cliente do recorte dela)
  const { tenantId, userId } = me;
  const p = z
    .object({
      clientId: z.string().uuid(),
      templateId: z.string().uuid(),
      method: z.enum([...PAYMENT_METHODS, "link"]).nullable(),
      chargeCents: z.number().int().positive().optional(),
      linkDate: z.string().optional(),
      linkTime: z.string().optional(),
    })
    .safeParse(input);
  if (!p.success) return fail("VALIDATION");
  const { chargeCents, linkDate, linkTime, ...rest } = p.data;
  const isLink = rest.method === "link";
  if (isLink && chargeCents === undefined) return fail("VALIDATION", "chargeCents");
  const scheduled = isLink && Boolean(linkDate || linkTime);
  try {
    const result = await withTenant(tenantId, async (tx): Promise<SaleTx> => {
      await lockTenant(tx, tenantId);
      // A profissional vende o do salão todo ou o que a inclui, e só para cliente do recorte dela
      if (!(await inClientScope(tx, rest.clientId, await scopeFor(tx, me)))) return { refused: "FORBIDDEN" as const };
      if (!(await maySellPackage(tx, me, rest.templateId))) return { refused: "FORBIDDEN" as const };
      let linkAt: Date | null = null;
      if (isLink) {
        const blocked = await linkSaleBlocker(tx, tenantId, rest.clientId);
        if (blocked) return { refused: blocked };
        if (scheduled) {
          const at = checkPackageLinkAt(await getHours(tx), linkDate ?? "", linkTime ?? "", Date.now());
          if (!(at instanceof Date)) return { refused: CHECK_FAILURE[at], field: "linkDate" };
          linkAt = at;
        }
      }
      const sold = await sellPackage(tx, {
        tenantId,
        ...rest,
        today: todayStr(),
        createdBy: userId,
        ...(isLink ? { link: { chargeCents: chargeCents!, linkAt } } : {}),
      });
      // Renovou: o horário fixo que ficou sem sessão passa para o pacote novo, na mesma transação da venda
      if (sold.ok) await relinkOnRenew(tx, tenantId, rest.clientId, sold.clientPackageId);
      return { sold };
    });
    if ("refused" in result) return fail(result.refused, result.field);
    if (!result.sold.ok) return fail(REFUSAL[result.sold.reason]);
    const sold = result.sold;
    revalidatePackages();
    // Fora da transação da venda: o envio abre a própria e nunca lança
    const link: SaleLink | null = !isLink ? null : scheduled ? "scheduled" : await sendPackageLinkNow(tenantId, sold.clientPackageId);
    if (link === "sent") revalidatePackages();
    return ok({
      name: sold.name,
      sessions: sold.sessions,
      expiresOn: formatShortDate(sold.expiresOn),
      clientPackageId: sold.clientPackageId,
      link,
    });
  } catch {
    return fail("UNKNOWN");
  }
}

const UUID = /^[0-9a-f-]{36}$/i;

/** Enviar o link segue a regra de vender: cliente do recorte e pacote do salão todo ou que inclui a profissional. */
async function maySendSaleLink(me: Actor & { tenantId: string }, clientPackageId: string) {
  if (me.role !== "professional") return true;
  return withTenant(me.tenantId, async (tx) => {
    const [sale] = await tx
      .select({ clientId: clientPackages.clientId, professionalIds: clientPackages.professionalIds })
      .from(clientPackages)
      .where(eq(clientPackages.id, clientPackageId));
    if (!sale) return true; // não existe: quem envia responde NOT_FOUND
    if (!me.professionalId || !inScope(sale.professionalIds, me.professionalId)) return false;
    return inClientScope(tx, sale.clientId, await scopeFor(tx, me));
  });
}

/** Restante e cancelar venda: a dona, e a profissional com a chave só no que vale só com ela. */
async function mayTouchSale(me: Actor & { tenantId: string }, clientPackageId: string) {
  if (me.role === "owner") return true;
  if (me.role !== "professional") return false;
  return withTenant(me.tenantId, async (tx) => {
    const actor = await offerActorOf(tx, me);
    if (actor?.mode !== "own") return false;
    const [sale] = await tx
      .select({ professionalIds: clientPackages.professionalIds })
      .from(clientPackages)
      .where(eq(clientPackages.id, clientPackageId));
    return sale?.professionalIds?.length === 1 && sale.professionalIds[0] === actor.professionalId;
  });
}

/** Manda (ou reenvia) o link do pacote agora. Mesma trava do varredor: não sai em dobro. */
async function sendPackageLink(clientPackageId: unknown): Promise<ActionResult> {
  if (typeof clientPackageId !== "string" || !UUID.test(clientPackageId)) return fail("VALIDATION");
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!(await maySendSaleLink(writable, clientPackageId))) return fail("FORBIDDEN");
  const outcome = await sendPackageLinkNow(writable.tenantId, clientPackageId);
  if (outcome !== "sent") return fail(LINK_FAILURE[outcome]);
  revalidatePackages();
  return ok();
}

/**
 * Restante do pacote: "send" manda (ou reenvia) o link agora; "received" marca como recebido fora do link (dinheiro,
 * Pix ou cartão) e fecha o link aberto. Mesma trava do varredor: o link não sai em dobro.
 */
export async function packageBalanceAction(
  input: { id: string; op: "send" } | { id: string; op: "received"; method: PaymentMethod },
): Promise<ActionResult> {
  const p = z
    .discriminatedUnion("op", [
      z.object({ op: z.literal("send"), id: z.string().regex(UUID) }),
      z.object({ op: z.literal("received"), id: z.string().regex(UUID), method: z.enum(PAYMENT_METHODS) }),
    ])
    .safeParse(input);
  if (!p.success) return fail("VALIDATION");
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!(await mayTouchSale(writable, p.data.id))) return fail("FORBIDDEN");
  try {
    if (p.data.op === "send") {
      const outcome = await sendPackageBalanceLinkNow(writable.tenantId, p.data.id);
      if (outcome !== "sent") return fail(LINK_FAILURE[outcome]);
    } else {
      const { id, method } = p.data;
      const r = await withTenant(writable.tenantId, async (tx) => {
        const [exists] = await tx.select({ id: clientPackages.id }).from(clientPackages).where(eq(clientPackages.id, id));
        return exists ? receivePackageBalance(tx, { clientPackageId: id, method, createdBy: writable.userId }) : "not_found";
      });
      if (r === "not_found") return fail("NOT_FOUND");
      if (r === "nothing_due") return fail("PACKAGE_NOT_PENDING");
    }
    revalidatePackages();
    revalidatePath("/agenda");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** "Mandar agora" do link agendado: sai já e limpa o agendamento. */
export async function sendPackageLinkNowAction(clientPackageId: unknown): Promise<ActionResult> {
  return sendPackageLink(clientPackageId);
}

/** "Reenviar link" da venda que já aguarda pagamento (o link anterior deixa de abrir). */
export async function resendPackageLinkAction(clientPackageId: unknown): Promise<ActionResult> {
  return sendPackageLink(clientPackageId);
}

/** "Mudar dia": troca quando o link agendado sai. Só enquanto agendado; se já saiu, MESSAGE_JUST_SENT. */
export async function setPackageLinkAtAction(
  clientPackageId: unknown,
  date: unknown,
  time: unknown,
): Promise<ActionResult<{ linkAt: string }>> {
  if (typeof clientPackageId !== "string" || !UUID.test(clientPackageId)) return fail("VALIDATION");
  if (typeof date !== "string" || typeof time !== "string") return fail("VALIDATION", "linkDate");
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!(await maySendSaleLink(writable, clientPackageId))) return fail("FORBIDDEN");
  const { tenantId } = writable;
  try {
    return await withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      const [p] = await tx
        .select({ linkAt: clientPackages.linkAt, awaiting: clientPackages.awaitingCents, cancelledAt: clientPackages.cancelledAt })
        .from(clientPackages)
        .where(eq(clientPackages.id, clientPackageId));
      if (!p) return fail("NOT_FOUND");
      if (p.cancelledAt || p.awaiting === null) return fail("PACKAGE_NOT_PENDING");
      if (!p.linkAt) return fail("MESSAGE_JUST_SENT");
      const at = checkPackageLinkAt(await getHours(tx), date, time, Date.now());
      if (!(at instanceof Date)) return fail(CHECK_FAILURE[at], "linkDate");
      // O varredor pode ter tomado o link entre a leitura e aqui: só grava enquanto continua agendado
      const rows = await tx
        .update(clientPackages)
        .set({ linkAt: at })
        .where(and(eq(clientPackages.id, clientPackageId), isNotNull(clientPackages.linkAt)))
        .returning({ id: clientPackages.id });
      if (!rows.length) return fail("MESSAGE_JUST_SENT");
      revalidatePackages();
      return ok({ linkAt: at.toISOString() });
    });
  } catch {
    return fail("UNKNOWN");
  }
}

/** "Cancelar venda": só enquanto aguarda pagamento. Pacote já pago volta PACKAGE_ALREADY_PAID; já cancelado é ok. */
export async function cancelPackageSaleAction(clientPackageId: unknown): Promise<ActionResult> {
  if (typeof clientPackageId !== "string" || !UUID.test(clientPackageId)) return fail("VALIDATION");
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!(await mayTouchSale(writable, clientPackageId))) return fail("FORBIDDEN");
  const { tenantId } = writable;
  try {
    const r = await withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      // cancelPendingPackage trata linha ausente como "already"; id errado ou de outro salão (RLS) é NOT_FOUND
      const [exists] = await tx.select({ id: clientPackages.id }).from(clientPackages).where(eq(clientPackages.id, clientPackageId));
      return exists ? cancelPendingPackage(tx, clientPackageId) : "not_found";
    });
    if (r === "not_found") return fail("NOT_FOUND");
    if (r === "already_paid") return fail("PACKAGE_ALREADY_PAID");
    revalidatePackages();
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Atalhos de horário do formulário ("Amanhã 9h", "Na 1ª sessão") já filtrados pelo expediente. */
export async function packageLinkShortcutsAction(clientId: unknown): Promise<ActionResult<LinkShortcut[]>> {
  if (typeof clientId !== "string" || !UUID.test(clientId)) return fail("VALIDATION");
  const { tenantId } = await requireTenant();
  try {
    const now = new Date();
    return ok(
      await withTenant(tenantId, async (tx) =>
        packageLinkShortcuts(await getHours(tx), todayStr(now), await firstBookedDate(tx, clientId, now), now),
      ),
    );
  } catch {
    return fail("UNKNOWN");
  }
}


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
      return ok(promotionViews(actor, await listPromotions(tx), today, names));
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
  if (!me.ok) return fail(me.refused);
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
  if (!me.ok) return fail(me.refused);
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
export async function loadRunningPromotions(clientId?: string): Promise<ActionResult<RunningPromotion[]>> {
  const { tenantId } = await requireTenant();
  if (clientId !== undefined && !z.string().uuid().safeParse(clientId).success) return fail("VALIDATION", "clientId");
  try {
    const today = todayStr();
    // Com a cliente escolhida, some a que ela já usou (vale 1 vez): a tela só mostra o que ela ainda pode usar
    const [rows, usedByClient] = await withTenant(tenantId, (tx) =>
      Promise.all([
        listPromotions(tx),
        clientId ? promotionIdsUsedBy(tx, clientId) : Promise.resolve(new Set<string>()),
      ]),
    );
    return ok(
      rows
        .map((p) => promotionView(p, today))
        .filter((p) => p.status === "running" && !usedByClient.has(p.id))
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
 * total certo, com a mesma regra que o servidor usa ao gravar (`session-use.chooseSession`). Junto vão o que o
 * selo "Pacote à venda" precisa saber da cliente: quais modelos ela já comprou (venda cancelada não conta) e os
 * serviços de venda pendente (mesmo sem sessão sobrando), para não oferecer o que a venda recusaria ou duplicaria.
 * `creditCents` e `optedOut`: o bloco da mensagem precisa dizer o que sai de verdade para este cliente.
 */
export async function loadClientPackages(
  clientId: string,
): Promise<
  ActionResult<{
    packages: PackageOnHand[];
    boughtTemplateIds: string[];
    pendingServiceIds: string[];
    creditCents: number;
    optedOut: boolean;
  }>
> {
  const me = await requireTenant();
  const { tenantId } = me;
  if (!z.string().uuid().safeParse(clientId).success) return fail("VALIDATION", "clientId");
  try {
    return await withTenant(tenantId, async (tx) => {
      // Crédito e SAIR só de cliente do recorte: o id vem da tela
      if (!(await inClientScope(tx, clientId, await scopeFor(tx, me)))) return fail("FORBIDDEN");
      const rows = await clientPackageList(tx, clientId, todayStr());
      const names = await professionalNames(tx);
      const bought = await tx
        .selectDistinct({ templateId: clientPackages.templateId })
        .from(clientPackages)
        .where(and(eq(clientPackages.clientId, clientId), isNull(clientPackages.cancelledAt)));
      const [client] = await tx.select({ optedOutAt: clients.optedOutAt }).from(clients).where(eq(clients.id, clientId));
      return ok({
        creditCents: await clientBalance(tx, clientId),
        optedOut: !!client?.optedOutAt,
        packages: rows
          .filter((p) => p.usable > 0)
          // Dinheiro do salão é só da dona; o pendente que ela pode vender leva o preço da venda, como na ficha
          .map((p) =>
            canSeeMoney(me.role) || (p.pending && maySeeSale(me, p.professionalIds)) ? p : { ...p, priceCents: 0 },
          )
          .map(({ id, name, serviceIds, sessionsTotal, priceCents, expiresOn, left, usable, pending, professionalIds }) => ({
            professionalIds,
            professionalNames: professionalIds?.map((p) => names[p] ?? "profissional"),
            id,
            name,
            serviceIds,
            sessionsTotal,
            priceCents,
            expiresOn,
            left,
            usable,
            pending,
          })),
        boughtTemplateIds: bought.flatMap((b) => (b.templateId ? [b.templateId] : [])),
        pendingServiceIds: [...new Set(rows.filter((p) => p.pending).flatMap((p) => p.serviceIds))],
      });
    });
  } catch {
    return fail("UNKNOWN");
  }
}
