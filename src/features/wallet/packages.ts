import { and, asc, countDistinct, eq, inArray, isNotNull, isNull, sql, type Column, type SQL } from "drizzle-orm";
import type { Tx } from "@/db/client";
import {
  appointments,
  appointmentServices,
  clientLedger,
  clientPackages,
  packageTemplates,
  paymentsOnline,
  services,
} from "@/db/schema";
import type { PaymentMethod } from "@/features/appointments/payment";
import { appointmentPaidCents, getWalletSettings } from "./core";
import { SALON_OFFER, type OfferOwnership } from "./offer-actor";
import type { Scope } from "./offer-scope";
import {
  packageExpiresOn,
  packagePrice,
  packageSessionsLeft,
  promoStatus,
  referenceService,
  type DeleteOutcome,
  type OfferEdit,
  type PackageDraft,
} from "./rules";
import { chooseSession, type PickedSession } from "./session-use";

/**
 * Pacotes (carteira, PR 4): modelos do salão, venda para a cliente e sessões no extrato.
 * Sempre dentro de `withTenant` (RLS); vender e reservar sessão dentro do `lockTenant` de quem chama.
 */

export type TemplateService = { id: string; name: string; priceCents: number };

export type TemplateRow = {
  id: string;
  kind: "pay_x" | "sessions";
  name: string;
  /** serviço de referência do preço (o mais caro da lista) */
  serviceId: string;
  serviceName: string;
  servicePriceCents: number;
  serviceIds: string[];
  /** serviços do pacote, com nome e preço de hoje (os pausados ou excluídos somem da lista) */
  services: TemplateService[];
  sessionsPaid: number | null;
  sessionsTotal: number;
  priceCents: number;
  validDays: number | null;
  startsOn: string | null;
  endsOn: string | null;
  maxClients: number | null;
  /** clientes que já compraram */
  soldClients: number;
  /** venda pausada */
  paused: boolean;
  /** 0138: só com estas profissionais (null = salão todo) e quem criou (null = a dona) */
  professionalIds: string[] | null;
  createdByProfessionalId: string | null;
};

/** Modelos ativos, com os serviços (nome e preço de hoje) e quantas clientes já compraram. */
export async function listTemplates(tx: Tx): Promise<TemplateRow[]> {
  const rows = await tx
    .select({
      id: packageTemplates.id,
      kind: packageTemplates.kind,
      name: packageTemplates.name,
      serviceId: packageTemplates.serviceId,
      serviceName: services.name,
      servicePriceCents: services.priceCents,
      serviceIds: packageTemplates.serviceIds,
      sessionsPaid: packageTemplates.sessionsPaid,
      sessionsTotal: packageTemplates.sessionsTotal,
      priceCents: packageTemplates.priceCents,
      validDays: packageTemplates.validDays,
      startsOn: packageTemplates.startsOn,
      endsOn: packageTemplates.endsOn,
      maxClients: packageTemplates.maxClients,
      paused: packageTemplates.paused,
      professionalIds: packageTemplates.professionalIds,
      createdByProfessionalId: packageTemplates.createdByProfessionalId,
    })
    .from(packageTemplates)
    .innerJoin(services, eq(services.id, packageTemplates.serviceId))
    .where(eq(packageTemplates.active, true))
    .orderBy(asc(packageTemplates.createdAt));
  if (!rows.length) return [];
  const ids = [...new Set(rows.flatMap((r) => r.serviceIds))];
  const [svcs, sold] = await Promise.all([
    tx
      .select({ id: services.id, name: services.name, priceCents: services.priceCents })
      .from(services)
      .where(and(inArray(services.id, ids), eq(services.active, true))),
    tx
      .select({ templateId: clientPackages.templateId, n: countDistinct(clientPackages.clientId) })
      .from(clientPackages)
      .where(
        and(
          inArray(
            clientPackages.templateId,
            rows.map((r) => r.id),
          ),
          isNull(clientPackages.cancelledAt),
        ),
      )
      .groupBy(clientPackages.templateId),
  ]);
  const byId = new Map(svcs.map((x) => [x.id, x]));
  const soldBy = new Map(sold.map((x) => [x.templateId, Number(x.n)]));
  return rows.map((r) => ({
    ...r,
    services: r.serviceIds.flatMap((id) => byId.get(id) ?? []),
    soldClients: soldBy.get(r.id) ?? 0,
  }));
}

/**
 * Cria o modelo. O serviço de referência é o mais caro da lista; "Pague X, leve Y" grava o preço de hoje
 * (X × esse serviço) e a venda recalcula. null = algum serviço não é do salão ou está pausado.
 */
export async function createTemplate(
  tx: Tx,
  tenantId: string,
  d: PackageDraft,
  owner: OfferOwnership = SALON_OFFER,
): Promise<string | null> {
  const svcs = await tx
    .select({ id: services.id, priceCents: services.priceCents })
    .from(services)
    .where(and(inArray(services.id, d.serviceIds), eq(services.active, true)));
  const ref = referenceService(svcs);
  if (!ref || svcs.length !== d.serviceIds.length) return null;
  const [row] = await tx
    .insert(packageTemplates)
    .values({
      tenantId,
      kind: d.kind,
      name: d.name,
      serviceId: ref.id,
      serviceIds: d.serviceIds,
      sessionsPaid: d.sessionsPaid,
      sessionsTotal: d.sessionsTotal,
      priceCents: packagePrice(d, ref.priceCents),
      startsOn: d.startsOn,
      endsOn: d.endsOn,
      maxClients: d.maxClients,
      ...owner,
    })
    .returning({ id: packageTemplates.id });
  return row?.id ?? null;
}

/**
 * Edita nome, período, limite e, quando vem, o escopo. Sessões e preço não mudam aqui (quem já comprou guarda a
 * cópia, inclusive do escopo).
 */
export async function updateTemplate(tx: Tx, id: string, e: OfferEdit, professionalIds?: Scope): Promise<boolean> {
  const r = await tx
    .update(packageTemplates)
    .set({ name: e.name, startsOn: e.startsOn, endsOn: e.endsOn, maxClients: e.maxClients, professionalIds })
    .where(and(eq(packageTemplates.id, id), eq(packageTemplates.active, true)))
    .returning({ id: packageTemplates.id });
  return r.length > 0;
}

/**
 * Excluir (a dona digitou "excluir"). Nunca vendido: apaga de vez. Já vendido: sai da lista e da venda
 * (`active = false`), e os pacotes das clientes continuam valendo com o histórico. null = não achou.
 */
export async function deleteTemplate(tx: Tx, id: string): Promise<DeleteOutcome | null> {
  const [sold] = await tx
    .select({ id: clientPackages.id })
    .from(clientPackages)
    .where(eq(clientPackages.templateId, id))
    .limit(1);
  if (!sold) {
    const r = await tx
      .delete(packageTemplates)
      .where(eq(packageTemplates.id, id))
      .returning({ id: packageTemplates.id });
    return r.length ? "deleted" : null;
  }
  const r = await tx
    .update(packageTemplates)
    .set({ active: false, paused: true })
    .where(and(eq(packageTemplates.id, id), eq(packageTemplates.active, true)))
    .returning({ id: packageTemplates.id });
  return r.length ? "archived" : null;
}

/** Pausa ou retoma a venda do pacote (continua na lista). */
export async function setTemplatePaused(tx: Tx, id: string, paused: boolean): Promise<boolean> {
  const r = await tx
    .update(packageTemplates)
    .set({ paused })
    .where(and(eq(packageTemplates.id, id), eq(packageTemplates.active, true)))
    .returning({ id: packageTemplates.id });
  return r.length > 0;
}

export type SellRefusal = "not_found" | "scheduled" | "ended" | "sold_out" | "already_bought" | "paused" | "bad_price";

/**
 * Vende um pacote para a cliente: copia o modelo, dá as sessões e grava o pagamento (entra no caixa do dia,
 * não nos Ganhos nem no crédito). Validade: a do modelo ou a padrão de Ajustes > Pagamentos.
 * Promoção: só no período; com limite, cada cliente compra 1 vez e esgota nas N primeiras.
 * Chame dentro do `lockTenant` (o limite é contado aqui).
 */
export async function sellPackage(
  tx: Tx,
  input: {
    tenantId: string;
    clientId: string;
    templateId: string;
    /** "link" = venda pendente: nada entra no extrato até `activatePaidPackage` */
    method: PaymentMethod | "link" | null;
    today: string;
    createdBy?: string | null;
    /** obrigatório com `method: "link"`: valor a cobrar e quando enviar o link (null = já enviado/sem agenda) */
    link?: { chargeCents: number; linkAt: Date | null };
    /** Preço final (com desconto) no lugar do calculado pelo modelo: 0 < x ≤ preço do modelo */
    priceCents?: number;
    /** Sinal + restante: cobra/paga só `depositCents` agora; o resto fica em `balanceCents` (0 < sinal < preço final) */
    split?: { depositCents: number; balanceLinkAt: Date | null };
  },
): Promise<
  | {
      ok: true;
      id: string;
      clientPackageId: string;
      name: string;
      priceCents: number;
      sessions: number;
      expiresOn: string;
    }
  | { ok: false; reason: SellRefusal }
> {
  const [t] = await tx
    .select({
      kind: packageTemplates.kind,
      name: packageTemplates.name,
      serviceId: packageTemplates.serviceId,
      serviceIds: packageTemplates.serviceIds,
      sessionsPaid: packageTemplates.sessionsPaid,
      sessionsTotal: packageTemplates.sessionsTotal,
      priceCents: packageTemplates.priceCents,
      validDays: packageTemplates.validDays,
      startsOn: packageTemplates.startsOn,
      endsOn: packageTemplates.endsOn,
      maxClients: packageTemplates.maxClients,
      paused: packageTemplates.paused,
      professionalIds: packageTemplates.professionalIds,
      servicePriceCents: services.priceCents,
    })
    .from(packageTemplates)
    .innerJoin(services, eq(services.id, packageTemplates.serviceId))
    .where(and(eq(packageTemplates.id, input.templateId), eq(packageTemplates.active, true)));
  if (!t) return { ok: false, reason: "not_found" };
  if (t.maxClients !== null) {
    const buyers = await tx
      .selectDistinct({ clientId: clientPackages.clientId })
      .from(clientPackages)
      .where(and(eq(clientPackages.templateId, input.templateId), isNull(clientPackages.cancelledAt)));
    if (buyers.some((b) => b.clientId === input.clientId)) return { ok: false, reason: "already_bought" };
    const status = promoStatus(t, input.today, buyers.length);
    if (status !== "running") return { ok: false, reason: status };
  } else {
    const status = promoStatus(t, input.today, 0);
    if (status !== "running") return { ok: false, reason: status };
  }
  if (input.method === "link" && !input.link) throw new Error("sellPackage: method 'link' exige `link`");
  const modelPrice = packagePrice(t, t.servicePriceCents);
  const price = input.priceCents ?? modelPrice;
  if (input.priceCents !== undefined && (!Number.isInteger(price) || price <= 0 || price > modelPrice))
    return { ok: false, reason: "bad_price" };
  const split = input.split;
  if (split && (!Number.isInteger(split.depositCents) || split.depositCents <= 0 || split.depositCents >= price))
    return { ok: false, reason: "bad_price" };
  if (split && input.method === "link" && input.link?.chargeCents !== split.depositCents)
    return { ok: false, reason: "bad_price" };
  const days = t.validDays ?? (await getWalletSettings(tx)).packageValidDays;
  const expiresOn = packageExpiresOn(input.today, days);
  const [p] = await tx
    .insert(clientPackages)
    .values({
      tenantId: input.tenantId,
      clientId: input.clientId,
      templateId: input.templateId,
      name: t.name,
      serviceId: t.serviceId,
      serviceIds: t.serviceIds,
      sessionsTotal: t.sessionsTotal,
      priceCents: price,
      soldOn: input.today,
      expiresOn,
      professionalIds: t.professionalIds,
      createdBy: input.createdBy ?? null,
      ...(input.method === "link" && input.link
        ? { awaitingCents: input.link.chargeCents, linkAt: input.link.linkAt }
        : {}),
      ...(split ? { balanceCents: price - split.depositCents, balanceLinkAt: split.balanceLinkAt } : {}),
    })
    .returning({ id: clientPackages.id });
  const sold = {
    ok: true as const,
    id: p!.id,
    clientPackageId: p!.id,
    name: t.name,
    priceCents: price,
    sessions: t.sessionsTotal,
    expiresOn,
  };
  if (input.method === "link") return sold;
  const base = {
    tenantId: input.tenantId,
    clientId: input.clientId,
    clientPackageId: p!.id,
    createdBy: input.createdBy ?? null,
  };
  await tx
    .insert(clientLedger)
    .values([
      { ...base, kind: "session_grant" as const, sessions: t.sessionsTotal, reason: `Pacote ${t.name}` },
      ...(price > 0
        ? [
            {
              ...base,
              kind: "payment" as const,
              amountCents: split?.depositCents ?? price,
              method: input.method,
              reason: `Pacote ${t.name}`,
            },
          ]
        : []),
    ]);
  return sold;
}

/**
 * Pagamento do link confirmado: grava o pagamento e as sessões (uma vez só), zera o pendente e conta a
 * validade a partir do pagamento. "already" = já ativado (webhook repetido); "cancelled" = o salão cancelou antes.
 * Chame dentro do `withTenant`; trava a linha, então duas confirmações juntas não duplicam as sessões.
 */
export async function activatePaidPackage(
  tx: Tx,
  input: {
    clientPackageId: string;
    paidCents: number;
    method: "pix" | "cartao";
    paidOn: string;
    externalId: string;
  },
): Promise<"activated" | "already" | "cancelled"> {
  const [p] = await tx
    .select({
      tenantId: clientPackages.tenantId,
      clientId: clientPackages.clientId,
      name: clientPackages.name,
      sessionsTotal: clientPackages.sessionsTotal,
      awaitingCents: clientPackages.awaitingCents,
      cancelledAt: clientPackages.cancelledAt,
    })
    .from(clientPackages)
    .where(eq(clientPackages.id, input.clientPackageId))
    .for("update");
  if (!p || p.cancelledAt) return "cancelled";
  if (p.awaitingCents === null) return "already";
  const base = {
    tenantId: p.tenantId,
    clientId: p.clientId,
    clientPackageId: input.clientPackageId,
    reason: `Pacote ${p.name}`,
  };
  await tx.insert(clientLedger).values([
    { ...base, kind: "session_grant" as const, sessions: p.sessionsTotal },
    ...(input.paidCents > 0
      ? [
          {
            ...base,
            kind: "payment" as const,
            amountCents: input.paidCents,
            method: input.method,
            externalId: input.externalId,
          },
        ]
      : []),
  ]);
  // validade = mesma duração da venda, contada do dia do pagamento
  await tx
    .update(clientPackages)
    .set({
      awaitingCents: null,
      linkAt: null,
      expiresOn: sql`case when ${clientPackages.expiresOn} is null then null
        else (${input.paidOn}::date + (${clientPackages.expiresOn} - ${clientPackages.soldOn})) end`,
    })
    .where(eq(clientPackages.id, input.clientPackageId));
  return "activated";
}

/**
 * "Recebi o restante" (dinheiro, Pix ou cartão fora do link): grava o pagamento do restante, zera `balance_cents` e
 * cancela o link aberto (deixa de abrir). "nothing_due" = não há restante a receber (já quitado, cancelado, sinal ainda a pagar ou sem pacote).
 */
export async function receivePackageBalance(
  tx: Tx,
  input: { clientPackageId: string; method: PaymentMethod; createdBy: string | null },
): Promise<"received" | "nothing_due"> {
  const [p] = await tx
    .select({
      tenantId: clientPackages.tenantId,
      clientId: clientPackages.clientId,
      name: clientPackages.name,
      balanceCents: clientPackages.balanceCents,
      awaitingCents: clientPackages.awaitingCents,
      cancelledAt: clientPackages.cancelledAt,
    })
    .from(clientPackages)
    .where(eq(clientPackages.id, input.clientPackageId))
    .for("update");
  // Sinal ainda a pagar (awaiting_cents): o restante só existe depois dele
  if (!p || p.cancelledAt || p.awaitingCents !== null || !p.balanceCents || p.balanceCents <= 0) return "nothing_due";
  await tx.insert(clientLedger).values({
    tenantId: p.tenantId,
    clientId: p.clientId,
    clientPackageId: input.clientPackageId,
    kind: "payment",
    amountCents: p.balanceCents,
    method: input.method,
    reason: `Restante do pacote ${p.name}`,
    createdBy: input.createdBy,
  });
  await tx
    .update(clientPackages)
    .set({ balanceCents: null, balanceLinkAt: null })
    .where(eq(clientPackages.id, input.clientPackageId));
  await tx
    .update(paymentsOnline)
    .set({ status: "cancelled" })
    .where(
      and(
        eq(paymentsOnline.clientPackageId, input.clientPackageId),
        eq(paymentsOnline.kind, "package_balance"),
        eq(paymentsOnline.status, "open"),
      ),
    );
  return "received";
}

/** Cancela a venda pendente (link não pago). Só quem ainda aguarda pagamento: pago = "already_paid". */
export async function cancelPendingPackage(
  tx: Tx,
  clientPackageId: string,
): Promise<"cancelled" | "already_paid" | "already"> {
  const [p] = await tx
    .select({ awaitingCents: clientPackages.awaitingCents, cancelledAt: clientPackages.cancelledAt })
    .from(clientPackages)
    .where(eq(clientPackages.id, clientPackageId))
    .for("update");
  if (!p || p.cancelledAt) return "already";
  if (p.awaitingCents === null) return "already_paid";
  await tx
    .update(clientPackages)
    .set({ cancelledAt: sql`now()` })
    .where(eq(clientPackages.id, clientPackageId));
  // O link já enviado deixa de abrir a página de pagamento
  await tx
    .update(paymentsOnline)
    .set({ status: "cancelled" })
    .where(and(eq(paymentsOnline.clientPackageId, clientPackageId), eq(paymentsOnline.status, "open")));
  await releaseHeldSessions(tx, clientPackageId);
  return "cancelled";
}

/**
 * Horários que seguravam sessão do pacote cancelado: a sessão volta (`session_return`), o atendimento solta o
 * pacote e volta à cobrança normal (preço cheio dos serviços, sem o "já pago pelo pacote").
 */
async function releaseHeldSessions(tx: Tx, clientPackageId: string) {
  const held = await tx
    .select({
      appointmentId: clientLedger.appointmentId,
      tenantId: sql<string>`min(${clientLedger.tenantId}::text)::uuid`,
      clientId: sql<string>`min(${clientLedger.clientId}::text)::uuid`,
      sessions: sql<number>`sum(case when ${clientLedger.kind} = 'session_reserve' then ${clientLedger.sessions} else -${clientLedger.sessions} end)::int`,
      cents: sql<number>`sum(case when ${clientLedger.kind} = 'session_reserve' then ${clientLedger.amountCents} else -${clientLedger.amountCents} end)::int`,
    })
    .from(clientLedger)
    .where(
      and(
        eq(clientLedger.clientPackageId, clientPackageId),
        inArray(clientLedger.kind, ["session_reserve", "session_return"]),
        sql`${clientLedger.appointmentId} is not null`,
      ),
    )
    .groupBy(clientLedger.appointmentId)
    .having(
      sql`sum(case when ${clientLedger.kind} = 'session_reserve' then ${clientLedger.sessions} else -${clientLedger.sessions} end) > 0`,
    );
  if (!held.length) return;
  const [pkg] = await tx
    .select({ serviceIds: clientPackages.serviceIds })
    .from(clientPackages)
    .where(eq(clientPackages.id, clientPackageId));
  for (const h of held) {
    if (!h.appointmentId) continue;
    await tx.insert(clientLedger).values({
      tenantId: h.tenantId,
      clientId: h.clientId,
      appointmentId: h.appointmentId,
      clientPackageId,
      kind: "session_return",
      amountCents: h.cents,
      sessions: h.sessions,
      reason: "Venda do pacote cancelada: sessão devolvida",
    });
    // O serviço que a sessão cobria volta a custar o preço cheio (o mais caro entre os do pacote, como na venda)
    const booked = await tx
      .select({ serviceId: appointmentServices.serviceId, priceCents: appointmentServices.priceCents })
      .from(appointmentServices)
      .where(eq(appointmentServices.appointmentId, h.appointmentId));
    const covered = Math.max(
      0,
      ...booked.filter((b) => pkg?.serviceIds.includes(b.serviceId)).map((b) => b.priceCents),
    );
    const [a] = await tx
      .select({ priceCents: appointments.priceCents, paidAt: appointments.paidAt })
      .from(appointments)
      .where(eq(appointments.id, h.appointmentId));
    if (!a) continue;
    const priceCents = a.priceCents - h.cents + covered;
    // Só continua "pago" se o que entrou de fato (sem a sessão devolvida) cobre o preço cheio
    const stillPaid = a.paidAt !== null && (await appointmentPaidCents(tx, h.appointmentId)) >= priceCents;
    await tx
      .update(appointments)
      .set({
        clientPackageId: null,
        priceCents,
        ...(stillPaid ? {} : { paidAt: null, paymentMethod: null }),
      })
      .where(eq(appointments.id, h.appointmentId));
  }
}

export type PackagePayState = "scheduled" | "awaiting" | "paid" | "cancelled";

/** Estado do pagamento do pacote: cancelado, pago (nada a receber), link agendado ou enviado e aguardando. */
export function packagePayState(row: {
  awaitingCents: number | null;
  linkAt: Date | null;
  cancelledAt: Date | null;
}): PackagePayState {
  if (row.cancelledAt) return "cancelled";
  if (row.awaitingCents === null) return "paid";
  return row.linkAt ? "scheduled" : "awaiting";
}

export type ClientPackage = {
  id: string;
  name: string;
  serviceId: string;
  serviceIds: string[];
  sessionsTotal: number;
  priceCents: number;
  expiresOn: string | null;
  left: number;
  /** Sessões que um horário novo pode segurar: `left`, ou, com a venda por link não paga, o total menos o já segurado */
  usable: number;
  /** Venda por link ainda não paga */
  pending: boolean;
  expired: boolean;
  professionalIds: string[] | null;
  payState: PackagePayState;
  awaitingCents: number | null;
  linkAt: Date | null;
  /** Venda com sinal: restante a receber (nulo = sem restante) */
  balanceCents: number | null;
  /** Quando enviar o link do restante */
  balanceLinkAt: Date | null;
  /** O link do restante venceu sem outro aberto */
  balanceLinkExpired: boolean;
  /** Aguardando pagamento e o link enviado venceu (48 h) sem outro aberto: a carteira diz "Link vencido" */
  linkExpired: boolean;
  /** Quanto entrou de fato pelo pacote (pagamentos no extrato); 0 enquanto pendente */
  paidCents: number;
};

/**
 * Sessões de cada pacote da cliente já feitas (atendimento concluído) e só marcadas (ainda por concluir). No saldo as
 * duas contam como usadas; a ficha precisa distinguir, porque o horário fixo marca semanas à frente.
 */
export async function packageSessionStatus(tx: Tx, clientId: string): Promise<Map<string, SessionStatus>> {
  const rows = await tx
    .select({
      id: appointments.clientPackageId,
      done: sql<number>`count(*) filter (where ${appointments.status} = 'done')::int`,
      marked: sql<number>`count(*) filter (where ${appointments.status} in ('pending_confirmation', 'confirmed', 'reschedule_requested'))::int`,
    })
    .from(appointments)
    .where(and(eq(appointments.clientId, clientId), isNotNull(appointments.clientPackageId)))
    .groupBy(appointments.clientPackageId);
  return new Map(rows.map((r) => [r.id!, { done: r.done, marked: r.marked }]));
}

export type SessionStatus = { done: number; marked: number };

/** Pacotes da cliente com as sessões que restam. */
export async function clientPackageList(tx: Tx, clientId: string, today: string): Promise<ClientPackage[]> {
  const pkgs = await tx
    .select({
      id: clientPackages.id,
      name: clientPackages.name,
      serviceId: clientPackages.serviceId,
      serviceIds: clientPackages.serviceIds,
      sessionsTotal: clientPackages.sessionsTotal,
      priceCents: clientPackages.priceCents,
      expiresOn: clientPackages.expiresOn,
      professionalIds: clientPackages.professionalIds,
      awaitingCents: clientPackages.awaitingCents,
      linkAt: clientPackages.linkAt,
      balanceCents: clientPackages.balanceCents,
      balanceLinkAt: clientPackages.balanceLinkAt,
      cancelledAt: clientPackages.cancelledAt,
    })
    .from(clientPackages)
    .where(and(eq(clientPackages.clientId, clientId), isNull(clientPackages.cancelledAt)))
    .orderBy(asc(clientPackages.expiresOn), asc(clientPackages.createdAt));
  if (!pkgs.length) return [];
  const moves = await tx
    .select({
      kind: clientLedger.kind,
      amountCents: clientLedger.amountCents,
      sessions: clientLedger.sessions,
      appointmentId: clientLedger.appointmentId,
      clientPackageId: clientLedger.clientPackageId,
    })
    .from(clientLedger)
    .where(
      inArray(
        clientLedger.clientPackageId,
        pkgs.map((p) => p.id),
      ),
    );
  const charges = await tx
    .select({ pkgId: paymentsOnline.clientPackageId, status: paymentsOnline.status, kind: paymentsOnline.kind })
    .from(paymentsOnline)
    .where(
      and(
        inArray(
          paymentsOnline.clientPackageId,
          pkgs.map((p) => p.id),
        ),
        inArray(paymentsOnline.status, ["open", "expired"]),
      ),
    );
  const chargeStates = (id: string, balance = false) =>
    charges.filter((c) => c.pkgId === id && (c.kind === "package_balance") === balance).map((c) => c.status);
  return pkgs.map(({ cancelledAt, ...p }) => {
    const left = packageSessionsLeft(moves, p.id);
    // Sem pagamento não há `session_grant`: o saldo do extrato só tem reservas (negativo); o pacote conta o total
    const pending = p.awaitingCents !== null;
    return {
      ...p,
      left: pending ? 0 : left,
      usable: pending ? Math.max(0, p.sessionsTotal + left) : left,
      pending,
      expired: p.expiresOn !== null && p.expiresOn < today,
      payState: packagePayState({ ...p, cancelledAt }),
      linkExpired: pending && !chargeStates(p.id).includes("open") && chargeStates(p.id).includes("expired"),
      balanceLinkExpired:
        p.balanceCents !== null &&
        !chargeStates(p.id, true).includes("open") &&
        chargeStates(p.id, true).includes("expired"),
      paidCents: moves
        .filter((m) => m.clientPackageId === p.id && m.kind === "payment")
        .reduce((sum, m) => sum + m.amountCents, 0),
    };
  });
}

export type { PickedSession } from "./session-use";

/**
 * Pacote valendo da cliente para um dos serviços no dia (regra em `session-use.chooseSession`). Com `packageId`
 * só esse pacote entra na escolha (agendar vendendo o pacote: a sessão tem de vir do recém-vendido).
 */
export async function pickSession(
  tx: Tx,
  clientId: string,
  serviceIds: string[],
  today: string,
  professionalId: string | null | undefined,
  packageId?: string,
): Promise<PickedSession | null> {
  const list = await clientPackageList(tx, clientId, today);
  return chooseSession(packageId ? list.filter((p) => p.id === packageId) : list, serviceIds, today, professionalId);
}

/**
 * Sessão de pacote do atendimento, em SQL (para listas e mensagens sem buscar o extrato): nome do pacote, total,
 * qual sessão é esta (contando, em ordem de horário, os atendimentos que seguram sessão desse pacote), quantas
 * restam hoje e se este atendimento segura a sessão (cancelado devolve). Ler com `parseSessionUse`.
 */
export function sessionUseSql(id: SQL | Column, pkg: SQL | Column, startsAt: SQL | Column) {
  const net = (appt: SQL | Column) => sql`(select coalesce(sum(case when l.kind = 'session_reserve' then l.sessions
      when l.kind = 'session_return' then -l.sessions else 0 end), 0)
    from client_ledger l where l.appointment_id = ${appt} and l.client_package_id = cp.id)`;
  return sql<unknown>`case when ${pkg} is null then null else (
    select json_build_object(
      'name', cp.name,
      'total', cp.sessions_total,
      'due', cp.balance_cents,
      'held', ${net(id)} > 0,
      'n', (select count(*) from appointments a2 where a2.client_package_id = cp.id
              and (a2.starts_at < ${startsAt} or (a2.starts_at = ${startsAt} and a2.id <= ${id}))
              and ${net(sql`a2.id`)} > 0),
      'left', (case when cp.awaiting_cents is not null then cp.sessions_total else 0 end)
              + (select coalesce(sum(case when l.kind in ('session_grant', 'session_return') then l.sessions
                 when l.kind in ('session_reserve', 'expire') then -l.sessions else 0 end), 0)
               from client_ledger l where l.client_package_id = cp.id))
    from client_packages cp where cp.id = ${pkg}) end`;
}

/** Grava a sessão usada no atendimento: conta como pago nele e vira Ganho ao concluir. */
export const reserveSession = (
  tx: Tx,
  input: { tenantId: string; clientId: string; appointmentId: string; pick: PickedSession; createdBy?: string | null },
) =>
  tx.insert(clientLedger).values({
    tenantId: input.tenantId,
    clientId: input.clientId,
    appointmentId: input.appointmentId,
    clientPackageId: input.pick.clientPackageId,
    kind: "session_reserve",
    amountCents: input.pick.valueCents,
    sessions: 1,
    reason: `Sessão do pacote ${input.pick.name}`,
    createdBy: input.createdBy ?? null,
  });

export type SoldPackageRow = {
  id: string;
  clientId: string;
  clientName: string;
  name: string;
  sessionsTotal: number;
  soldOn: string;
  expiresOn: string | null;
  /** sessões que restam (mesma conta de `rules.packageSessionsLeft`) */
  left: number;
  /** próximo horário marcado com sessão deste pacote (ISO), se houver */
  nextAt: Date | null;
  professionalIds: string[] | null;
  payState: PackagePayState;
  priceCents: number;
  awaitingCents: number | null;
  linkAt: Date | null;
  /** aguardando pagamento e o link venceu sem outro aberto */
  linkExpired: boolean;
  /** quanto entrou de fato pelo pacote */
  paidCents: number;
  /** restante a receber (venda com sinal); nulo = sem restante */
  balanceCents: number | null;
  balanceLinkAt: Date | null;
  /** o link do restante venceu sem outro aberto */
  balanceLinkExpired: boolean;
  /** a cliente tem telefone (o link do restante vai pelo WhatsApp) */
  hasPhone: boolean;
};

/**
 * Todos os pacotes vendidos, com a cliente, as sessões que restam e o próximo horário marcado (página Planos).
 * Uma consulta só; a divisão em "Usando", "Acabou" e "Venceu" é de `plan-views.groupSold`.
 */
export async function listSoldPackages(tx: Tx): Promise<SoldPackageRow[]> {
  const rows = await tx.execute<{
    id: string;
    client_id: string;
    client_name: string;
    name: string;
    sessions_total: number;
    sold_on: string;
    expires_on: string | null;
    left: number;
    next_at: Date | string | null;
    price_cents: number;
    awaiting_cents: number | null;
    link_at: Date | string | null;
    link_expired: boolean;
    paid_cents: number;
    balance_cents: number | null;
    balance_link_at: Date | string | null;
    balance_link_expired: boolean;
    has_phone: boolean;
    professional_ids: string[] | null;
  }>(sql`
    select cp.id, cp.client_id, c.name as client_name, cp.name, cp.sessions_total, cp.sold_on::text as sold_on,
      cp.expires_on::text as expires_on, cp.professional_ids, cp.price_cents, cp.awaiting_cents, cp.link_at,
      (cp.awaiting_cents is not null
        and exists (select 1 from payments_online po where po.client_package_id = cp.id and po.status = 'expired')
        and not exists (select 1 from payments_online po where po.client_package_id = cp.id and po.status = 'open')
      ) as link_expired,
      (select coalesce(sum(l.amount_cents), 0) from client_ledger l
        where l.client_package_id = cp.id and l.kind = 'payment')::int as paid_cents,
      cp.balance_cents, cp.balance_link_at,
      (cp.balance_cents is not null
        and exists (select 1 from payments_online po where po.client_package_id = cp.id
          and po.kind = 'package_balance' and po.status = 'expired')
        and not exists (select 1 from payments_online po where po.client_package_id = cp.id
          and po.kind = 'package_balance' and po.status = 'open')
      ) as balance_link_expired,
      (c.phone_e164 is not null and c.phone_e164 <> '') as has_phone,
      (case when cp.awaiting_cents is not null then 0 else
        (select coalesce(sum(case when l.kind in ('session_grant', 'session_return') then l.sessions
                 when l.kind in ('session_reserve', 'expire') then -l.sessions else 0 end), 0)
        from client_ledger l where l.client_package_id = cp.id) end)::int as left,
      (select min(a.starts_at) from appointments a
        where a.client_package_id = cp.id and a.starts_at > now()
          and a.status in ('pending_confirmation', 'confirmed', 'reschedule_requested')) as next_at
    from client_packages cp join clients c on c.id = cp.client_id
    where cp.cancelled_at is null
    order by cp.expires_on nulls last, cp.created_at`);
  return rows.map((r) => ({
    id: r.id,
    clientId: r.client_id,
    clientName: r.client_name,
    name: r.name,
    sessionsTotal: Number(r.sessions_total),
    soldOn: r.sold_on,
    expiresOn: r.expires_on,
    left: Number(r.left),
    nextAt: r.next_at ? new Date(r.next_at) : null,
    professionalIds: r.professional_ids,
    priceCents: Number(r.price_cents),
    awaitingCents: r.awaiting_cents === null ? null : Number(r.awaiting_cents),
    linkAt: r.link_at ? new Date(r.link_at) : null,
    linkExpired: r.link_expired,
    paidCents: Number(r.paid_cents),
    balanceCents: r.balance_cents === null ? null : Number(r.balance_cents),
    balanceLinkAt: r.balance_link_at ? new Date(r.balance_link_at) : null,
    balanceLinkExpired: r.balance_link_expired,
    hasPhone: r.has_phone,
    payState: packagePayState({
      awaitingCents: r.awaiting_cents === null ? null : Number(r.awaiting_cents),
      linkAt: r.link_at ? new Date(r.link_at) : null,
      cancelledAt: null,
    }),
  }));
}
