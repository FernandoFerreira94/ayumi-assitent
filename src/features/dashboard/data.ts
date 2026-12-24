import "server-only";
import { cache } from "react";
import { withTenant } from "@/db/client";
import { weekOf } from "@/features/appointments/agenda-grid";
import { forecastCents, listDay, ownerMoneyRows, receivedCents } from "@/features/appointments/core";
import { countPendencias, listPendencias } from "@/features/appointments/pendencias";
import { listBlocks } from "@/features/blocks/core";
import { loadYearDays } from "@/features/calendar/data";
import { listDueReturns } from "@/features/clients/core";
import { listExpenses } from "@/features/finance/expenses";
import { connectedProfessionalIds } from "@/features/google/server";
import { goalProgress } from "@/features/finance/goal";
import { loadGoal } from "@/features/finance/goal-data";
import { isGoogleConnected } from "@/features/google/server";
import { getHours } from "@/features/hours/core";
import { freeSlots, weekdayOf } from "@/features/hours/slots";
import { daysBetween } from "@/features/returns/rules";
import { listBookable } from "@/features/services/core";
import { addDays, dayRange, formatShortDate, todayStr } from "@/lib/dates";
import { phoneLabel } from "@/lib/phone";
import { loadNext } from "./next";
import { confirmations, deltaPct, sameDayPrevMonth } from "./rules";

const sum = (rows: { priceCents: number; status: Parameters<typeof receivedCents>[0][number]["status"] }[]) => ({
  received: receivedCents(rows),
  forecast: forecastCents(rows),
  count: rows.filter((r) => r.status !== "no_show").length,
});

/** Até quantos horários livres cada dia mostra no Painel (o resto está em Vagas). */
const SLOTS_SHOWN = 8;

/**
 * Tudo o que o Painel do desktop/tablet mostra além do dia: números da semana e do mês, próxima cliente,
 * pendências, retornos para chamar, vagas de hoje e amanhã, o ano (mini mês) e a semana do dia escolhido.
 * `cache`: as caixas da tela chamam em separado e o banco é consultado uma vez por pedido.
 * `professionalId` (login de profissional, D5): só a agenda dela (atendimentos, bloqueios, expediente, próxima
 * cliente, semana e ano) e nada de dinheiro do salão (`week`/`month` null, sem "Já gastou"). Sem ele: o salão todo.
 * `seeMoney` false (gerente, `canSeeMoney`): o salão todo, mas sem dinheiro, pelo mesmo caminho da profissional.
 */
export const loadDashboard = cache(async (tenantId: string, date: string, professionalId?: string, seeMoney = true) => {
  const money = seeMoney && !professionalId;
  const now = new Date();
  const today = todayStr(now);
  const month = today.slice(0, 7);
  const thisWeek = weekOf(today);
  const viewWeek = weekOf(date);
  const prevMonth = sameDayPrevMonth(today).slice(0, 7);
  const google = await connectedProfessionalIds(tenantId);

  return withTenant(tenantId, async (tx) => {
    const span = (from: string, to: string): [Date, Date] => [dayRange(from)[0], dayRange(to)[1]];
    const [weekRows, monthRows, prevRows, viewRows, nearRows, nearBlocks, expenses, hours, services, pend, due, year] =
      await Promise.all([
        listDay(tx, span(thisWeek[0], thisWeek[6]), professionalId),
        listDay(tx, span(`${month}-01`, today), professionalId),
        listDay(tx, span(`${prevMonth}-01`, sameDayPrevMonth(today)), professionalId),
        listDay(tx, span(viewWeek[0], viewWeek[6]), professionalId),
        listDay(tx, span(today, addDays(today, 1)), professionalId),
        listBlocks(tx, span(today, addDays(today, 1)), professionalId),
        money ? listExpenses(tx, `${month}-01`, addDays(today, 1)) : [],
        getHours(tx, professionalId),
        listBookable(tx),
        listPendencias(tx, now, google, professionalId),
        listDueReturns(tx, addDays(today, -30), addDays(today, 7), now, undefined, professionalId),
        loadYearDays(tx, date.slice(0, 4), professionalId),
      ]);

    // Próxima cliente do dia escolhido (outro dia: a primeira dele)
    const dayRows = viewRows.filter((r) => todayStr(r.startsAt) === date);
    const next = await loadNext(tx, dayRows, date, now, professionalId, seeMoney);

    // Vagas: o primeiro serviço que aparece em Vagas (igual à tela de Vagas)
    const service = services.find((s) => s.showInSlots) ?? null;
    const busy = [...nearRows.map((a) => ({ startsAt: a.startsAt, endsAt: a.blockedUntil })), ...nearBlocks];
    const slots = service
      ? [today, addDays(today, 1)].map((d) => ({
          date: d,
          times: freeSlots({
            date: d,
            day: hours[weekdayOf(d)],
            durationMin: service.durationMin + service.bufferMin,
            busy,
            notBefore: d === today ? now : undefined,
          }).slice(0, SLOTS_SHOWN),
        }))
      : [];

    // Ganhos da dona: sem os atendimentos de quem aluga (D1)
    const ownMonthRows = ownerMoneyRows(monthRows);
    const monthSum = sum(ownMonthRows);
    const prevSum = sum(ownerMoneyRows(prevRows));
    const spent = expenses.reduce((s, e) => s + e.amountCents, 0);
    const todayRows = nearRows.filter((r) => todayStr(r.startsAt) === today);

    // Meta do mês (só vai ao Painel se existir); o ticket de apoio vem da mesma consulta do Financeiro
    const goal = await loadGoal(tx, today);
    const goalProg = goal.goalCents
      ? goalProgress({
          goalCents: goal.goalCents,
          earnedCents: monthSum.received,
          doneCount: ownMonthRows.filter((r) => r.status === "done").length,
          fallbackTicketCents: goal.fallbackTicketCents,
        })
      : null;

    return {
      today,
      week: money ? sum(ownerMoneyRows(weekRows)) : null,
      month: money
        ? { ...monthSum, label: month, balance: monthSum.received - spent, delta: deltaPct(monthSum.received, prevSum.received) }
        : null,
      goal: money && goal.goalCents && goalProg ? { cents: goal.goalCents, progress: goalProg } : null,
      confirm: confirmations(todayRows),
      next,
      pend: {
        total: countPendencias(pend),
        toClose: pend.toClose.length,
        toConfirm: pend.toConfirm.length,
        unsynced: pend.unsynced.length,
        toReschedule: pend.toReschedule
          .slice(0, 3)
          .map((r) => ({ id: r.id, name: r.clientName, startsAt: r.startsAt, cancel: r.cancelAskedAt !== null })),
      },
      due: due.map((r) => ({
        appointmentId: r.appointmentId,
        clientId: r.clientId,
        name: r.name,
        phone: phoneLabel(r.phoneE164),
        service: r.service,
        dayLabel: formatShortDate(r.due!),
        lateDays: daysBetween(r.due!, today),
      })),
      slots: service ? { serviceId: service.id, serviceName: service.name, days: slots } : null,
      year,
      closedDays: hours.map((h) => !h),
      hours,
      viewWeek: viewWeek.map((d) => ({
        date: d,
        closed: !hours[weekdayOf(d)],
        rows: viewRows
          .filter((r) => todayStr(r.startsAt) === d)
          .map((r) => ({ id: r.id, startsAt: r.startsAt, name: r.clientName, color: r.serviceColor, status: r.status, priceCents: r.priceCents })),
      })),
    };
  });
});

export type Dashboard = Awaited<ReturnType<typeof loadDashboard>>;
