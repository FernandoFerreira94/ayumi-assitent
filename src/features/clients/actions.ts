"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/uuid";
import { eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { visitHistory } from "@/features/returns/rules";
import { formatBRL, formatDayTitle, formatMonthYear, formatShortDate, formatTime, todayStr } from "@/lib/dates";
import { requireTenant } from "@/lib/tenant";
import { ownAgendaId, type Actor } from "@/features/team/permissions";
import { canSeeMoney } from "@/features/team/access";
import type { Tx } from "@/db/client";
import { inClientScope, scopeFor } from "./scope";
import { allInScope } from "./all-in-scope";
import { maySeeSale } from "@/features/wallet/offer-actor";
import { writableOrReadOnly } from "@/lib/writable";
import {
  bulkDeletePreview,
  clientServes,
  clientSummary,
  deleteClientRow,
  deleteClientRows,
  HISTORY,
  insertClient,
  updateClientRow,
} from "./core";
import { clientMoves } from "@/features/wallet/core";
import type { PackageCard } from "@/features/wallet/ClientWallet";
import { clientPackageList, packageSessionStatus } from "@/features/wallet/packages";
import { sessionsAvailable } from "@/features/wallet/session-use";
import { walletBalance, walletStatement } from "@/features/wallet/rules";
import { BULK_DELETE_MAX, clientInput } from "./schema";
import type { Serve } from "./serves";
import { fichaCardData, tenantFichaKinds } from "@/features/fichas/core";
import { fichaBlocks, type FichaBlockData } from "@/features/fichas/view";
import { clientWaitlist } from "@/features/waitlist/core";
import { offerTag } from "@/features/waitlist/queue-tag";
import { initialServiceIds, preferenceText } from "@/features/waitlist/rules";
import { listBookable } from "@/features/services/core";
import {
  clientHistoryPage,
  clientHistorySummary,
  seesVisitMoney,
  type HistoryEvent,
  type HistoryView,
} from "./history";
import {
  attendanceRate,
  decodeCursor,
  HISTORY_FILTERS,
  METHOD_LABEL,
  moneyLabel,
  moneySign,
  STATUS_LABEL,
  statusTone,
  visitPaymentLine,
  type HistoryFilter,
  type Tone,
} from "./history-rules";

export async function createClient(_prev: ActionResult<{ id: string }> | null, formData: FormData) {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  const parsed = clientInput.safeParse({
    name: formData.get("name") ?? "",
    phone: formData.get("phone") ?? "",
    instagram: formData.get("instagram") ?? "",
    birthday: formData.get("birthday") ?? "",
    email: formData.get("email") ?? undefined,
    notes: formData.get("notes") ?? undefined,
  });
  if (!parsed.success) return fail("VALIDATION", String(parsed.error.issues[0]?.path[0] ?? ""));
  try {
    // Cadastrada pela profissional: entra no recorte dela mesmo sem atendimento (dona e gerente: null)
    const res = await withTenant(tenantId, (tx) => insertClient(tx, tenantId, parsed.data, ownAgendaId(me) ?? null));
    // Planos também lista as clientes (vender pacote)
    if (res.ok) for (const p of ["/clientes", "/planos"]) revalidatePath(p);
    return res;
  } catch {
    return fail("UNKNOWN");
  }
}

export async function updateClient(id: string, _prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = writable;
  const parsed = clientInput.safeParse({
    name: formData.get("name") ?? "",
    phone: formData.get("phone") ?? "",
    instagram: formData.get("instagram") ?? "",
    birthday: formData.get("birthday") ?? "",
    email: formData.get("email") ?? undefined,
  });
  if (!parsed.success) return fail("VALIDATION", String(parsed.error.issues[0]?.path[0] ?? ""));
  try {
    const res = await withTenant(tenantId, async (tx): Promise<ActionResult> => {
      if (!(await allInScope(tx, writable, [id]))) return fail("FORBIDDEN");
      return updateClientRow(tx, id, {
        ...parsed.data,
        // O formulário de edição sempre envia o campo: vazio = a dona quer tirar o aniversário
        clearBirthday: String(formData.get("birthday") ?? "x").trim() === "",
      });
    });
    if (res.ok) revalidatePath("/clientes");
    return res;
  } catch {
    return fail("UNKNOWN");
  }
}

export async function deleteClient(id: string): Promise<ActionResult> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = writable;
  try {
    const res = await withTenant(tenantId, async (tx): Promise<ActionResult> => {
      if (!(await allInScope(tx, writable, [id]))) return fail("FORBIDDEN");
      return deleteClientRow(tx, id);
    });
    if (res.ok) revalidatePath("/clientes");
    return res;
  } catch {
    return fail("UNKNOWN");
  }
}

const validIds = (ids: unknown): ids is string[] =>
  Array.isArray(ids) &&
  ids.length > 0 &&
  ids.length <= BULK_DELETE_MAX &&
  ids.every((id) => typeof id === "string" && isUuid(id));

export type BulkDeletePreview = { found: number; anonymize: number; future: number };

/** Para o diálogo de confirmação: quantas saem de vez, quantas viram "Cliente removida". */
export async function previewDeleteClients(ids: string[]): Promise<ActionResult<BulkDeletePreview>> {
  const me = await requireTenant();
  const { tenantId } = me;
  if (!validIds(ids)) return fail("VALIDATION");
  try {
    return await withTenant(tenantId, async (tx): Promise<ActionResult<BulkDeletePreview>> => {
      if (!(await allInScope(tx, me, ids))) return fail("FORBIDDEN");
      return ok(await bulkDeletePreview(tx, [...new Set(ids)]));
    });
  } catch {
    return fail("UNKNOWN");
  }
}

export type BulkDeleteResult = { removed: number; anonymized: number; failed: number };

/** Exclusão em lote (até BULK_DELETE_MAX por vez), com resultado parcial. */
export async function deleteClients(ids: string[]): Promise<ActionResult<BulkDeleteResult>> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = writable;
  if (!validIds(ids)) return fail("VALIDATION");
  try {
    const res = await withTenant(tenantId, async (tx) =>
      (await allInScope(tx, writable, ids)) ? deleteClientRows(tx, ids) : null,
    );
    if (!res) return fail("FORBIDDEN");
    if (res.removed + res.anonymized > 0) revalidatePath("/clientes");
    return ok(res);
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * O que o login vê de uma cliente: se ela está no recorte (profissional: só as dela) e com qual olhar
 * (profissional: só os atendimentos com ela; gerente e profissional: sem o dinheiro do salão).
 */
async function clientViewOf(tx: Tx, me: Actor, clientId: string): Promise<HistoryView | null> {
  if (!(await inClientScope(tx, clientId, await scopeFor(tx, me)))) return null;
  return { professionalId: ownAgendaId(me), salonMoney: canSeeMoney(me.role) };
}

export type ClientCard = {
  next: { when: string; service: string } | null;
  last: string | null;
  visits: number;
  /** null: gerente (não vê o dinheiro do salão); profissional vê o gasto com ela */
  spentCents: number | null;
  noShows: number;
  /** últimas visitas concluídas, a mais recente primeiro */
  history: { day: string; service: string; gapDays: number | null }[];
  /** média de dias entre as visitas do histórico */
  averageGap: number | null;
  /** retorno previsto da última visita (sem horário marcado e sem "Não precisa") */
  ret: { appointmentId: string; day: string; service: string; late: boolean } | null;
  /** Carteira: crédito da cliente e os últimos movimentos dele (zerada fora da dona) */
  wallet: { balanceCents: number; moves: { day: string; label: string; cents: number }[] };
  /** Só a dona: a ficha mostra a Carteira e o "Vender pacote" */
  salonMoney: boolean;
  /** Quem atende. null: login de profissional ou salão com uma profissional só */
  serves: Serve[] | null;
  /** Pacotes da cliente (os que ainda têm sessão ou venceram há pouco aparecem primeiro) */
  packages: PackageCard;
  /** Mercado Pago ligado no salão: a gaveta "Vender pacote" oferece a forma Link */
  linkEnabled: boolean;
  /** Fichas técnicas dos segmentos do estúdio (vazio quando não há segmento com ficha) */
  fichas: FichaBlockData[];
  /** Lista de espera: entradas ainda valendo (a linha some quando vazio) */
  waitlist: { id: string; services: string; preference: string; tag: { label: string; tone: "w" | "p" } }[];
  /** Para "Colocar na lista" pela ficha: serviços à venda e o da última visita, já marcado */
  waitlistServices: { id: string; name: string }[];
  waitlistServiceIds: string[];
};

/** Dados do cartão da cliente, já em texto para a tela (o fuso é o do servidor, igual à agenda). */
export async function loadClientCard(id: string): Promise<ActionResult<ClientCard>> {
  const me = await requireTenant();
  if (!isUuid(id)) return fail("VALIDATION");
  try {
    const res = await withTenant(me.tenantId, async (tx) => {
      const view = await clientViewOf(tx, me, id);
      if (!view) return null;
      return {
        view,
        s: await clientSummary(tx, id, new Date(), view.professionalId),
        // Crédito no salão é dinheiro do salão: só a dona (os outros nem consultam)
        moves: view.salonMoney ? await clientMoves(tx, id) : [],
        // Pacotes: todos veem as sessões; o map abaixo tira o dinheiro de quem não é dona
        pkgs: await clientPackageList(tx, id, todayStr()),
        fichaCards: await fichaCardData(tx, id, await tenantFichaKinds(tx)),
        deposit: (await tx.select({ mode: tenants.depositMode }).from(tenants).where(eq(tenants.id, me.tenantId)))[0],
        waiting: await clientWaitlist(tx, id, new Date()),
        bookable: await listBookable(tx),
        sessionStatus: await packageSessionStatus(tx, id),
        serves: (await scopeFor(tx, me)) == null ? await clientServes(tx, id) : null,
      };
    });
    if (!res) return fail("NOT_ALLOWED");
    const { view, s, moves, pkgs, fichaCards, deposit, waiting, bookable, serves, sessionStatus } = res;
    const day = (d: Date) => formatDayTitle(todayStr(d));
    const { visits, averageGap } = visitHistory(
      s.history.map((v) => ({ date: todayStr(v.startsAt), service: v.service })),
      HISTORY,
    );
    return ok({
      next: s.next
        ? { when: `${day(s.next.startsAt)} às ${formatTime(s.next.startsAt)}`, service: s.next.service }
        : null,
      last: s.last ? day(s.last.startsAt) : null,
      visits: s.visits,
      spentCents: view.salonMoney || view.professionalId ? s.spentCents : null,
      noShows: s.noShows,
      history: visits.map((v) => ({ day: formatShortDate(v.date), service: v.service, gapDays: v.gapDays })),
      averageGap,
      // com horário marcado, o retorno já está resolvido
      ret:
        s.ret && !s.next
          ? {
              appointmentId: s.ret.appointmentId,
              day: formatShortDate(s.ret.due),
              service: s.ret.service,
              late: s.ret.due < todayStr(),
            }
          : null,
      serves,
      salonMoney: view.salonMoney,
      wallet: {
        balanceCents: walletBalance(moves),
        moves: walletStatement(moves).map((m) => ({
          day: formatShortDate(todayStr(m.at)),
          label: m.label,
          cents: m.cents,
        })),
      },
      packages: pkgs
        // Pendente de pagamento ainda não liberou sessão: aparece com o selo, não como "0 de N". Quem não vê o
        // dinheiro do salão recebe o pacote pago só com as sessões; o pendente leva o preço da venda, para reenviar
        .filter((p) =>
          p.payState === "paid"
            ? (p.left > 0 && !p.expired) ||
              (sessionStatus.get(p.id)?.marked ?? 0) > 0 ||
              (view.salonMoney && (p.balanceCents ?? 0) > 0)
            : p.payState !== "cancelled" && maySeeSale(me, p.professionalIds),
        )
        .map((p) => {
          const sessions = {
            id: p.id,
            name: p.name,
            left: p.left,
            total: p.sessionsTotal,
            until: p.expiresOn ? formatShortDate(p.expiresOn) : null,
            expired: p.expired,
            expiresOn: p.expiresOn,
            available: sessionsAvailable(p),
            marked: sessionStatus.get(p.id)?.marked ?? 0,
            services: bookable.filter((b) => p.serviceIds.includes(b.id)).map(({ id, name }) => ({ id, name })),
          };
          if (!view.salonMoney) {
            if (p.payState === "paid") return sessions;
            return {
              ...sessions,
              payState: p.payState as "scheduled" | "awaiting",
              priceCents: p.awaitingCents ?? p.priceCents,
              paidCents: 0,
              awaitingCents: p.awaitingCents,
              linkAt: p.linkAt ? p.linkAt.toISOString() : null,
              linkExpired: p.linkExpired,
            };
          }
          return {
            ...sessions,
            payState: p.payState as "scheduled" | "awaiting" | "paid",
            priceCents: p.priceCents,
            paidCents: p.paidCents,
            awaitingCents: p.awaitingCents,
            linkAt: p.linkAt ? p.linkAt.toISOString() : null,
            linkExpired: p.linkExpired,
            balanceCents: p.balanceCents,
            balanceLinkAt: p.balanceLinkAt ? p.balanceLinkAt.toISOString() : null,
            balanceLinkExpired: p.balanceLinkExpired,
          };
        }),
      linkEnabled: deposit?.mode === "mercadopago",
      fichas: fichaBlocks(fichaCards),
      waitlist: waiting.map((w) => ({
        id: w.id,
        services: w.services,
        preference: preferenceText(w.weekdays, w.shifts),
        tag: offerTag(w.offer),
      })),
      waitlistServices: bookable.map((b) => ({ id: b.id, name: b.name })),
      waitlistServiceIds: initialServiceIds(s.lastServiceId, bookable),
    });
  } catch {
    return fail("UNKNOWN");
  }
}

export type HistoryItem = {
  key: string;
  /** "Novembro de 2026": cabeçalho do mês na lista */
  month: string;
  /** "sáb., 8 de nov. · 14:00" */
  when: string;
  kind: "visit" | "package" | "money";
  title: string;
  /** linha de baixo (serviço, pacote, forma de pagamento, observação) */
  detail: string | null;
  badge: { text: string; tone: Tone } | null;
  /** selo extra (pagamento do atendimento, plano usado) */
  tags: { text: string; tone: Tone }[];
  /** valor à direita ("R$ 50,00", "+R$ 20,00") */
  amount: string | null;
  amountTone: Tone | null;
};

export type HistoryHeader = {
  since: string | null;
  done: number;
  noShows: number;
  cancelled: number;
  /** null: gerente (sem o dinheiro do salão) */
  spent: string | null;
  attendance: number | null;
  lastVisit: string | null;
  next: string | null;
  credit: string | null;
  plans: { name: string; left: number; total: number; until: string | null }[];
  /** Mostra o filtro "Pagamentos" (dona e profissional; a gerente não recebe linhas de pagamento) */
  payments: boolean;
};

export type HistoryPage = { summary: HistoryHeader | null; items: HistoryItem[]; next: string | null };

const shortWhen = (d: Date) => `${formatShortDate(todayStr(d))} · ${formatTime(d)}`;

function toItem(e: HistoryEvent, now: Date): HistoryItem {
  const base = { key: `${e.type}:${e.id}`, month: formatMonthYear(todayStr(e.at)), when: shortWhen(e.at) };
  if (e.type === "visit") {
    // Sem valores (gerente): sem preço, pago, sinal, desconto nem extra
    const money = e.priceCents !== null && e.paidCents !== null;
    const pay = money ? visitPaymentLine(e.status, e.priceCents!, e.paidCents!, formatBRL) : null;
    const tags: HistoryItem["tags"] = [];
    if (pay) tags.push(pay);
    if (e.stars) tags.push({ text: `Nota do cliente: ${e.stars} de 5`, tone: "info" });
    if (e.status === "no_show" || e.status === "cancelled") {
      if ((e.retainedCents ?? 0) > 0)
        tags.push({ text: `Você ficou com o sinal: ${formatBRL(e.retainedCents!)}`, tone: "info" });
      if ((e.creditInCents ?? 0) > 0) tags.push({ text: `${formatBRL(e.creditInCents!)} virou crédito`, tone: "ok" });
      if (e.packageName)
        tags.push(
          e.sessionBack
            ? { text: "A sessão voltou para o pacote", tone: "ok" }
            : { text: "Perdeu a sessão do pacote", tone: "info" },
        );
    }
    if (money && e.depositRequestedCents && e.paidCents! < e.depositRequestedCents && pay?.text !== "Pago")
      tags.push({ text: `Sinal pedido ${formatBRL(e.depositRequestedCents)}`, tone: "wait" });
    if (e.packageName) tags.push({ text: `Plano: ${e.packageName}`, tone: "info" });
    if (e.promotionName) tags.push({ text: `Promoção: ${e.promotionName}`, tone: "info" });
    else if ((e.discountCents ?? 0) > 0) tags.push({ text: `Desconto ${formatBRL(e.discountCents!)}`, tone: "info" });
    if ((e.extraCents ?? 0) > 0)
      tags.push({ text: `${e.extraLabel || "Valor adicional"} + ${formatBRL(e.extraCents!)}`, tone: "info" });
    const future = e.at > now;
    return {
      ...base,
      kind: "visit",
      title: e.service,
      detail: e.notes,
      badge: {
        text: future && e.status !== "cancelled" ? `Marcado · ${STATUS_LABEL[e.status]}` : STATUS_LABEL[e.status],
        tone: statusTone(e.status, future),
      },
      tags,
      amount: e.priceCents === null ? null : formatBRL(e.priceCents),
      amountTone: e.priceCents === null ? null : e.status === "cancelled" || e.status === "no_show" ? "muted" : null,
    };
  }
  if (e.type === "package") {
    return {
      ...base,
      kind: "package",
      title: `Comprou o pacote ${e.name}`,
      detail: `${e.sessionsTotal} ${e.sessionsTotal === 1 ? "sessão" : "sessões"}${e.expiresOn ? ` · vale até ${formatShortDate(e.expiresOn)}` : ""}`,
      badge: { text: "Plano", tone: "info" },
      tags: [],
      amount: formatBRL(e.priceCents),
      amountTone: null,
    };
  }
  if (e.type === "sale") {
    return {
      ...base,
      kind: "money",
      title: e.summary,
      detail: `${METHOD_LABEL[e.method]} · venda de produtos`,
      badge: null,
      tags: [],
      amount: `+${formatBRL(e.amountCents)}`,
      amountTone: "ok",
    };
  }
  const sign = moneySign(e.kind);
  const detail = [
    e.method ? METHOD_LABEL[e.method] : null,
    e.appointmentAt ? `atendimento de ${formatShortDate(todayStr(e.appointmentAt))}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    ...base,
    kind: "money",
    title: moneyLabel(e),
    detail: detail || null,
    badge: null,
    tags: [],
    amount: `${sign > 0 ? "+" : "−"}${formatBRL(Math.abs(e.amountCents))}`,
    amountTone: sign > 0 ? "ok" : "fail",
  };
}

/**
 * Histórico completo da cliente, aos poucos (`cursor` = onde a página anterior parou).
 * O resumo do topo só vem na primeira página. RLS garante que só sai dado do próprio salão.
 */
export async function loadClientHistory(
  id: string,
  filter: string,
  cursor: string | null,
): Promise<ActionResult<HistoryPage>> {
  const me = await requireTenant();
  if (!isUuid(id)) return fail("VALIDATION");
  const f = (HISTORY_FILTERS as readonly string[]).includes(filter) ? (filter as HistoryFilter) : "all";
  const c = decodeCursor(cursor);
  if (cursor && !c) return fail("VALIDATION");
  const now = new Date();
  try {
    const res = await withTenant(me.tenantId, async (tx) => {
      const view = await clientViewOf(tx, me, id);
      if (!view) return "out" as const;
      const summary = c ? undefined : await clientHistorySummary(tx, id, todayStr(now), now, view);
      if (summary === null) return null;
      return { summary, payments: seesVisitMoney(view), page: await clientHistoryPage(tx, id, f, c, undefined, view) };
    });
    if (res === "out") return fail("NOT_ALLOWED");
    if (!res) return fail("NOT_FOUND");
    const s = res.summary;
    const day = (d: Date | null) => (d ? formatShortDate(todayStr(d)) : null);
    return ok({
      summary: s
        ? {
            since: s.since ? formatMonthYear(todayStr(s.since)) : null,
            done: s.done,
            noShows: s.noShows,
            cancelled: s.cancelled,
            spent: s.spentCents === null ? null : formatBRL(s.spentCents),
            attendance: attendanceRate(s.done, s.noShows),
            lastVisit: day(s.lastVisit),
            next: s.next ? shortWhen(s.next) : null,
            credit: s.creditCents > 0 ? formatBRL(s.creditCents) : null,
            plans: s.plans.map((p) => ({ ...p, until: p.expiresOn ? formatShortDate(p.expiresOn) : null })),
            payments: res.payments,
          }
        : null,
      items: res.page.items.map((e) => toItem(e, now)),
      next: res.page.next,
    });
  } catch {
    return fail("UNKNOWN");
  }
}
