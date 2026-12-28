import "server-only";
import { and, eq } from "drizzle-orm";
import { owedCentsSql } from "@/features/wallet/core";
import { getDb, withTenant } from "@/db/client";
import { appointments, clientPackages, clients, paymentsOnline, productSales, services } from "@/db/schema";
import { serviceLabel } from "@/features/appointments/core";
import { depositWord, isFullRequest } from "@/features/appointments/reservation";
import { sendDueDepositNotices } from "@/features/messaging/deposit-send";
import { loadWaTenant, messagingForTenant } from "@/features/messaging/provider";
import { sendToAll } from "@/features/push/core";
import { appointmentRecipients } from "@/features/push/recipients";
import { membersOf } from "@/features/team/membership";
import { pushFromEnv } from "@/features/push/webpush";
import { slotLabel } from "@/features/reminders/text";
import { formatBRL } from "@/lib/dates";
import type { Applied } from "./charges";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";

/**
 * Pago no Mercado Pago: manda já o "Recebi seu sinal" pelo WhatsApp do estabelecimento (sem esperar a rodada de
 * 5 min do worker) e avisa o responsável no celular. Chamar depois do commit, com o mesmo `now` do pagamento
 * aplicado (é por ele que acha as cobranças pagas agora). Nunca lança: o WhatsApp o worker manda na próxima rodada.
 */
export async function sendDepositNoticesNow(tenantId: string, now = new Date()): Promise<void> {
  try {
    const wa = await loadWaTenant(getDb(), tenantId);
    const port = wa ? await messagingForTenant(wa) : null;
    if (port) await withTenant(tenantId, (tx) => sendDueDepositNotices(tx, tenantId, port, now));
  } catch (e) {
    log("warn", "deposit_notice_now_failed", errCode(e));
  }
  await notifyOwnerPaid(tenantId, now).catch((e) => log("warn", "deposit_paid_push_failed", errCode(e)));
}

/** "Ana pagou o sinal" no celular de quem tem o aviso ligado, para cada cobrança paga neste instante. */
async function notifyOwnerPaid(tenantId: string, now: Date) {
  const push = pushFromEnv();
  if (!push) return;
  // Lista da equipe fora da transação do estabelecimento (getDb não roda dentro de withTenant)
  const members = await membersOf(tenantId).catch(() => null);
  await withTenant(tenantId, async (tx) => {
    const paid = await tx
      .select({
        client: clients.name,
        amountCents: paymentsOnline.amountCents,
        kind: paymentsOnline.kind,
        method: paymentsOnline.method,
        service: serviceLabel,
        startsAt: appointments.startsAt,
        professionalId: appointments.professionalId,
        requested: appointments.depositRequestedCents,
        owed: owedCentsSql,
      })
      .from(paymentsOnline)
      .innerJoin(appointments, eq(appointments.id, paymentsOnline.appointmentId))
      .innerJoin(clients, eq(clients.id, paymentsOnline.clientId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(and(eq(paymentsOnline.status, "paid"), eq(paymentsOnline.paidAt, now)));
    for (const p of paid)
      await sendToAll(
        tx,
        push,
        {
          title: `${firstName(p.client)} pagou ${p.kind === "balance" ? "o restante" : isFullRequest(p.requested, p.owed) ? "o total" : "o sinal"} 💜`,
          body: `${formatBRL(p.amountCents)}${p.method === "pix" ? " por Pix" : p.method === "cartao" ? " no cartão" : ""}. ${p.service} ${slotLabel(p.startsAt, now)}${p.kind === "balance" ? "." : " confirmado."}`,
          url: `/agenda?d=${new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(p.startsAt)}`,
          tag: "sinal-pago",
        },
        // Com equipe: a profissional do atendimento e dona/gerente; sem a lista, todos
        members?.length ? appointmentRecipients(members, p.professionalId) : undefined,
      );
  });
}

export type Outcome = { applied: Applied; chargeId: string; amountCents: number };

/**
 * Pagamento do Mercado Pago que NÃO confirmou o horário: avisa o responsável no celular, senão o dinheiro mexe no
 * extrato sem ninguém saber. Estorno/contestação (saiu do extrato), pago tarde (virou crédito) e valor diferente
 * (não lançado: conferir no Mercado Pago). Chamar depois do commit. Nunca lança.
 */
export async function notifyOwnerOutcome(tenantId: string, o: Outcome, now = new Date()): Promise<void> {
  if (await notifySale(tenantId, o)) return;
  if (
    o.applied !== "refunded" &&
    o.applied !== "late_credit" &&
    o.applied !== "mismatch" &&
    o.applied !== "package_credit" &&
    o.applied !== "package_paid"
  )
    return;
  try {
    const push = pushFromEnv();
    if (!push) return;
    await withTenant(tenantId, async (tx) => {
      // Cobrança de pacote (sinal ou restante): não tem horário, então não passa pela consulta de atendimento abaixo
      const [pc] = await tx
        .select({
          client: clients.name,
          kind: paymentsOnline.kind,
          clientPackageId: paymentsOnline.clientPackageId,
          cancelledAt: clientPackages.cancelledAt,
        })
        .from(paymentsOnline)
        .innerJoin(clients, eq(clients.id, paymentsOnline.clientId))
        .leftJoin(clientPackages, eq(clientPackages.id, paymentsOnline.clientPackageId))
        .where(eq(paymentsOnline.id, o.chargeId));
      if (pc?.clientPackageId) {
        const who = firstName(pc.client);
        const rest = pc.kind === "package_balance";
        const noun = rest ? "restante" : "pacote";
        if (o.applied === "package_paid") {
          if (!rest) return;
          await sendToAll(tx, push, {
            title: `${who} pagou o restante do pacote`,
            body: `${formatBRL(o.amountCents)} pelo Mercado Pago. O pacote está quitado.`,
            url: "/clientes",
            tag: "pacote-restante-pago",
          });
          return;
        }
        const msg =
          o.applied === "package_credit"
            ? {
                title: pc.cancelledAt
                  ? `${who} pagou ${rest ? "o restante de " : ""}um pacote cancelado; o valor virou crédito`
                  : `${who} pagou ${rest ? "o restante do pacote" : "o pacote"} duas vezes; o valor virou crédito`,
                body: `${formatBRL(o.amountCents)} pelo Mercado Pago entrou como crédito na ficha da cliente.`,
                tag: "pacote-credito",
              }
            : o.applied === "refunded"
              ? {
                  title: `O pagamento do ${noun} de ${who} foi estornado`,
                  body: `${formatBRL(o.amountCents)} voltou pelo Mercado Pago e saiu do extrato da cliente.${rest ? " O restante voltou a ficar em aberto." : ""}`,
                  tag: "pacote-estornado",
                }
              : null;
        if (msg) await sendToAll(tx, push, { title: msg.title, body: msg.body, url: "/clientes", tag: msg.tag });
        return;
      }
      if (o.applied === "package_credit" || o.applied === "package_paid") return;
      const [c] = await tx
        .select({
          client: clients.name,
          amountCents: paymentsOnline.amountCents,
          kind: paymentsOnline.kind,
          service: serviceLabel,
          startsAt: appointments.startsAt,
          requested: appointments.depositRequestedCents,
          owed: owedCentsSql,
        })
        .from(paymentsOnline)
        .innerJoin(appointments, eq(appointments.id, paymentsOnline.appointmentId))
        .innerJoin(clients, eq(clients.id, paymentsOnline.clientId))
        .innerJoin(services, eq(services.id, appointments.serviceId))
        .where(eq(paymentsOnline.id, o.chargeId));
      if (!c) return;
      const who = firstName(c.client);
      const slot = `${c.service} ${slotLabel(c.startsAt, now)}`;
      const what = c.kind === "balance" ? "restante" : depositWord(isFullRequest(c.requested, c.owed)).noun;
      const msg =
        o.applied === "refunded"
          ? {
              title: `${what[0].toUpperCase()}${what.slice(1)} de ${who} estornado`,
              body: `${formatBRL(c.amountCents)} voltou pelo Mercado Pago (${slot}). O valor saiu do extrato; confira o horário.`,
            }
          : o.applied === "late_credit"
            ? {
                title: what === "pagamento" ? `${who} fez o pagamento` : `${who} pagou o ${what}`,
                body: `${formatBRL(o.amountCents)} pelo Mercado Pago virou crédito na ficha: o ${what} já estava pago ou o horário (${slot}) não está mais aberto.`,
              }
            : {
                title: `Pagamento de ${who} com valor diferente`,
                body: `Entrou ${formatBRL(o.amountCents)} no Mercado Pago, mas o ${what} é ${formatBRL(c.amountCents)} (${slot}). Não foi lançado: confira e lance à mão.`,
              };
      await sendToAll(tx, push, {
        ...msg,
        url: `/agenda?d=${new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(c.startsAt)}`,
        tag: `sinal-${o.applied}`,
      });
    });
  } catch (e) {
    log("warn", "deposit_outcome_push_failed", errCode(e));
  }
}

/** Avisos da venda por QR. true = a cobrança é de venda (tratada aqui, avisando ou não). */
async function notifySale(tenantId: string, o: Outcome): Promise<boolean> {
  try {
    const sale = await withTenant(tenantId, async (tx) => {
      const [r] = await tx
        .select({
          id: productSales.id,
          productsCents: productSales.productsCents,
          totalCents: productSales.totalCents,
          professionalId: appointments.professionalId,
        })
        .from(paymentsOnline)
        .innerJoin(productSales, eq(productSales.id, paymentsOnline.saleId))
        .leftJoin(appointments, eq(appointments.id, productSales.appointmentId))
        .where(eq(paymentsOnline.id, o.chargeId));
      return r;
    });
    if (!sale) return false;
    const value = formatBRL(o.amountCents);
    const onlyService = sale.productsCents === 0;
    const msg =
      o.applied === "sale_paid"
        ? onlyService
          ? { title: "Atendimento pago", body: `${value} caiu pelo QR Code.` }
          : { title: "Venda paga", body: `${value} caiu pelo QR Code. Estoque atualizado.` }
        : o.applied === "sale_review" || o.applied === "mismatch"
          ? { title: "Confira uma venda", body: `${value} caiu fora do esperado. Escolha se a venda vale.` }
          : o.applied === "sale_double"
            ? { title: "Venda paga duas vezes", body: `Devolva ${value} pelo Mercado Pago.` }
            : o.applied === "sale_refunded"
              ? { title: "Venda devolvida", body: `${value} voltou pelo Mercado Pago e saiu do Financeiro.` }
              : null;
    const push = pushFromEnv();
    if (!msg || !push) return true;
    // Fora da transação do estabelecimento (getDb não roda dentro de withTenant)
    const members = await membersOf(tenantId).catch(() => null);
    await withTenant(tenantId, (tx) =>
      sendToAll(
        tx,
        push,
        {
          ...msg,
          url: onlyService ? "/pagamentos" : `/produtos?aba=vendas&venda=${sale.id}`,
          tag: `venda-${o.applied}`,
        },
        members?.length ? appointmentRecipients(members, sale.professionalId) : undefined,
      ),
    );
    return true;
  } catch (e) {
    log("warn", "sale_outcome_push_failed", errCode(e));
    return false;
  }
}
