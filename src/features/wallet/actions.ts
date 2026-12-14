"use server";

import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { withTenant, type Tx } from "@/db/client";
import { clientPackages } from "@/db/schema";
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
import { getWalletSettings, refundCredit, saveWalletSettings } from "./core";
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
import { promotionView, templateView, type PromotionView, type TemplateView } from "./views";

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
  const { tenantId } = await requireTenant();
  try {
    return await withTenant(tenantId, async (tx) => {
      const days = (await getWalletSettings(tx)).packageValidDays;
      const today = todayStr();
      return ok({ templates: (await listTemplates(tx)).map((t) => templateView(t, days, today)), validDays: days });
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
}): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  // Dinheiro do salão: só quem mexe no Financeiro (dona e gerente)
  if (!canAs(me, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId } = me;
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
    const id = await withTenant(tenantId, (tx) => createTemplate(tx, tenantId, parsed.draft));
    if (!id) return fail("VALIDATION", "serviceIds");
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
}): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  // Dinheiro do salão: só quem mexe no Financeiro (dona e gerente)
  if (!canAs(me, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (!z.string().uuid().safeParse(input.id).success) return fail("VALIDATION");
  const parsed = parseOfferEdit(input);
  if (!parsed.ok) return fail("VALIDATION", parsed.field);
  try {
    const done = await withTenant(tenantId, (tx) => updateTemplate(tx, input.id, parsed.edit));
    if (!done) return fail("NOT_FOUND");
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
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  // Dinheiro do salão: só quem mexe no Financeiro (dona e gerente)
  if (!canAs(me, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const p = z
    .object({ target: z.enum(["promotion", "package"]), id: z.string().uuid(), confirm: z.string().max(40) })
    .safeParse(input);
  if (!p.success || !isDeleteWord(p.data.confirm)) return fail("VALIDATION", "confirm");
  try {
    const outcome = await withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      return p.data.target === "package" ? deleteTemplate(tx, p.data.id) : deletePromotion(tx, p.data.id);
    });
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
}): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  // Dinheiro do salão: só quem mexe no Financeiro (dona e gerente)
  if (!canAs(me, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (!z.string().uuid().safeParse(input.id).success) return fail("VALIDATION");
  const parsed = parsePromotionDraft({
    ...input,
    discount: parseDiscount(input.discountKind, input.discountValue),
    serviceIds: Array.isArray(input.serviceIds) ? input.serviceIds.map(String) : [],
  });
  if (!parsed.ok) return fail("VALIDATION", parsed.field);
  try {
    const done = await withTenant(tenantId, (tx) => updatePromotion(tx, input.id, parsed.draft));
    if (done === false) return fail("VALIDATION", "serviceIds");
    if (done === null) return fail("NOT_FOUND");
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
      if (!(await inClientScope(tx, rest.clientId, await scopeFor(tx, me)))) return { refused: "FORBIDDEN" };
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

/** O pacote é de cliente que este login atende? Dona e gerente: sempre (sem consulta). */
async function mayHandlePackage(tx: Tx, me: Actor, clientPackageId: string): Promise<boolean> {
  const scopeId = await scopeFor(tx, me);
  if (!scopeId) return true;
  const [p] = await tx
    .select({ clientId: clientPackages.clientId })
    .from(clientPackages)
    .where(eq(clientPackages.id, clientPackageId));
  return !p || inClientScope(tx, p.clientId, scopeId);
}

/** Manda (ou reenvia) o link do pacote agora. Mesma trava do varredor: não sai em dobro. */
async function sendPackageLink(clientPackageId: unknown): Promise<ActionResult> {
  if (typeof clientPackageId !== "string" || !UUID.test(clientPackageId)) return fail("VALIDATION");
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (writable.role === "professional") {
    const may = await withTenant(writable.tenantId, (tx) => mayHandlePackage(tx, writable, clientPackageId));
    if (!may) return fail("FORBIDDEN");
  }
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
  if (!canAs(writable, "finance.salon")) return fail("FORBIDDEN");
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
  const { tenantId } = writable;
  try {
    return await withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      if (!(await mayHandlePackage(tx, writable, clientPackageId))) return fail("FORBIDDEN");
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
  if (!canAs(writable, "finance.salon")) return fail("FORBIDDEN");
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
  const { tenantId } = await requireTenant();
  try {
    const today = todayStr();
    return ok(await withTenant(tenantId, async (tx) => (await listPromotions(tx)).map((p) => promotionView(p, today))));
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
}): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  // Dinheiro do salão: só quem mexe no Financeiro (dona e gerente)
  if (!canAs(me, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const parsed = parsePromotionDraft({
    ...input,
    discount: parseDiscount(input.discountKind, input.discountValue),
    serviceIds: Array.isArray(input.serviceIds) ? input.serviceIds.map(String) : [],
  });
  if (!parsed.ok) return fail("VALIDATION", parsed.field);
  try {
    const id = await withTenant(tenantId, (tx) => createPromotion(tx, tenantId, parsed.draft));
    if (!id) return fail("VALIDATION", "serviceIds");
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
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  // Dinheiro do salão: só quem mexe no Financeiro (dona e gerente)
  if (!canAs(me, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId } = me;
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
    const done = await withTenant(tenantId, async (tx) =>
      target === "package"
        ? setTemplatePaused(tx, id, action === "pause")
        : setPromotionPaused(tx, id, action === "pause"),
    );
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
  "id" | "name" | "discount" | "serviceIds" | "label" | "left" | "maxClients"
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
        .map(({ id, name, discount, serviceIds, label, left, maxClients }) => ({
          id,
          name,
          discount,
          serviceIds,
          label,
          left,
          maxClients,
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
 */
export async function loadClientPackages(
  clientId: string,
): Promise<ActionResult<{ packages: PackageOnHand[]; boughtTemplateIds: string[]; pendingServiceIds: string[] }>> {
  const me = await requireTenant();
  const { tenantId } = me;
  if (!z.string().uuid().safeParse(clientId).success) return fail("VALIDATION", "clientId");
  try {
    return await withTenant(tenantId, async (tx) => {
      const rows = await clientPackageList(tx, clientId, todayStr());
      const bought = await tx
        .selectDistinct({ templateId: clientPackages.templateId })
        .from(clientPackages)
        .where(and(eq(clientPackages.clientId, clientId), isNull(clientPackages.cancelledAt)));
      return ok({
        packages: rows
          .filter((p) => p.usable > 0)
          // Dinheiro do salão é só da dona; o pacote ainda não pago leva o preço da venda, como na ficha
          .map((p) => (canSeeMoney(me.role) || p.pending ? p : { ...p, priceCents: 0 }))
          .map(({ id, name, serviceIds, sessionsTotal, priceCents, expiresOn, left, usable, pending }) => ({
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
