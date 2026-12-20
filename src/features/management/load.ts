import "server-only";
import { withTenant, type Tx } from "@/db/client";
import { listDueReturns } from "@/features/clients/core";
import { getHours } from "@/features/hours/core";
import { type Day, weekdayOf } from "@/features/hours/slots";
import { getFeatures } from "@/features/salon/features";
import { hoursSummary } from "@/features/settings/sections";
import { canSeeMoney } from "@/features/team/access";
import { commissionsInRange, withRent, type CommissionRow } from "@/features/team/commission";
import { ownerProfessionalOf } from "@/features/team/commission-server";
import { listPayouts } from "@/features/team/core";
import { canAs, ownAgendaId, type Actor } from "@/features/team/permissions";
import type { Payout } from "@/features/team/payout";
import type { Period as ClosingPeriod } from "@/features/payroll/period";
import {
  closingRentOf,
  closingRentsOf,
  closingScope,
  getClosing,
  listClosings,
  myReceiptsOf,
  payrollPeriodsOf,
  type ClosingRecord,
  type MyReceipts,
} from "@/features/payroll/queries";
import type { Bond } from "@/features/team/terms";
import { addDays, todayStr, toInstant } from "@/lib/dates";
import {
  freeSlotsTip,
  type Interval,
  noShowRate,
  occupancy,
  openMinutes,
  type Shift,
  type ShiftCell,
  shiftOf,
  tipLabel,
} from "./core";
import { blocksIn, bondOf, bookedByHour, countNewClients, nextBlockStart, proStats, topServices } from "./queries";

/** Login atual com o salão, como `requireTenant()` devolve. */
type Me = Actor & { tenantId: string };
type Period = { from: string; to: string; label: string };

export type ProRow = {
  professionalId: string;
  name: string;
  color: string;
  bond: Bond;
  isOwner: boolean;
  appointments: number;
  occupancyPct: number | null;
  noShowPct: number | null;
  receivedCents: number | null;
  shareCents: number | null;
  ticketCents: number | null;
  balanceCents: number | null;
  direction: "pay_professional" | "receive_from_professional" | null;
  topServices: { name: string; count: number }[];
};

export type ManagementView = {
  period: Period;
  seeMoney: boolean;
  commissionEnabled: boolean;
  totals: {
    toPayCents: number | null;
    occupancyPct: number | null;
    appointments: number;
    noShowPct: number | null;
    newClients: number;
  };
  pros: ProRow[];
  tip: { label: string } | null;
  heat: { weekday: number; shift: Shift; pct: number | null }[];
};

export type MyNumbers = {
  period: Period;
  /** Hoje (YYYY-MM-DD, fuso do salão): os rótulos dos fechamentos levam o ano quando ele muda */
  today: string;
  showMoney: boolean;
  bond: Bond;
  /** Parte dela no período (no aluguel, tudo o que recebeu) */
  shareCents: number | null;
  /** Aluguel do período: só no vínculo aluguel */
  rentCents: number | null;
  /** Parte dela no período anterior, para a variação */
  prevShareCents: number | null;
  /** CLT sem a comissão ligada: valor dos atendimentos concluídos dela ("Você trouxe ao estúdio"); null nos outros */
  broughtCents: number | null;
  /** O mesmo no período anterior, para a variação */
  prevBroughtCents: number | null;
  appointments: number;
  occupancyPct: number | null;
  noShowPct: number | null;
  /** Faltas % do período anterior, para a variação */
  prevNoShowPct: number | null;
  /** "Seg a Sex", "Seg, Qua e Sex"... */
  hoursSummary: string;
  /** Dia (YYYY-MM-DD, fuso do salão) da próxima folga ou bloqueio dela ou do salão; null sem nenhum */
  nextOff: string | null;
  /** Clientes dela na hora de voltar (mesma janela do Painel) */
  dueReturns: number;
  /** Fechamentos dela (só a linha dela), mais novo primeiro. null com a comissão desligada */
  closings: ClosingRecord[] | null;
  /** O fechamento pedido por `?fechamento=<id>` que não está na lista (mais antigo que os 12 mostrados); só o dela */
  openedClosing: ClosingRecord | null;
  /** "Como recebe" que a dona definiu para ela; null = ainda não definido ou comissão desligada */
  payout: Payout | null;
  /** "Meus recebimentos": só para quem aluga */
  receipts: MyReceipts | null;
};

/** Comissão de quem não aparece em `commissionsInRange` no período: nada recebido, nada a acertar. */
const NO_MONEY: Pick<CommissionRow, "receivedCents" | "heldCents" | "professionalCents" | "services" | "balanceCents" | "direction"> = {
  receivedCents: 0,
  heldCents: 0,
  professionalCents: 0,
  services: 0,
  balanceCents: 0,
  // saldo zero: `settlementOf` mostra sem lado, como numa ativa que zerou
  direction: "pay_professional",
};

/** Cor (chave de `SERVICE_COLORS`) de quem nunca escolheu uma: a lavanda, como na agenda. */
const DEFAULT_COLOR = "lav";

const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

/**
 * Turno de cada hora local (0–23), tirado uma vez de `shiftOf`: a fronteira manhã/tarde/noite fica só no core.
 * O fuso do salão é fixo (UTC-3), então a tabela vale para qualquer dia.
 */
const SHIFT_OF_HOUR: Shift[] = Array.from({ length: 24 }, (_, h) => shiftOf(toInstant("2026-01-05", hh(h))));

/** Ordem do mapa: manhã, tarde, noite (a ordem em que os turnos aparecem no dia). */
const SHIFT_ORDER: Shift[] = [...new Set(SHIFT_OF_HOUR)];

/** Trechos contínuos do dia com o mesmo turno: [hora inicial, hora final exclusiva, turno]. */
const SHIFT_WINDOWS: [number, number, Shift][] = SHIFT_OF_HOUR.reduce<[number, number, Shift][]>((out, shift, h) => {
  const last = out.at(-1);
  if (last && last[2] === shift) last[1] = h + 1;
  else out.push([h, h + 1, shift]);
  return out;
}, []);

const periodOf = ([from, to]: [Date, Date], label: string): Period => ({
  from: todayStr(from),
  to: todayStr(to),
  label,
});

/** Intervalo [início, fim) em instantes como período de fechamento (datas do salão, fim inclusive). */
const asClosingPeriod = ([from, to]: [Date, Date]): ClosingPeriod => ({ start: todayStr(from), end: addDays(todayStr(to), -1) });

/** Bloqueios que valem para ela: os dela e os do salão todo. */
const blocksFor = (all: { professionalId: string | null; start: Date; end: Date }[], id: string): Interval[] =>
  all.filter((b) => b.professionalId === id || b.professionalId === null);

/**
 * Expediente aberto (já sem pausa e bloqueios, só até agora) por dia da semana × turno, somado em `cells`.
 * Uma conta por dia e turno (`SHIFT_WINDOWS`), não por hora: o mapa de um ano inteiro continua rápido.
 */
function addOpenCells(
  cells: Map<string, ShiftCell>,
  hours: Day[],
  blocks: Interval[],
  [from, to]: [Date, Date],
  now: Date,
) {
  const end = new Date(Math.min(to.getTime(), now.getTime()));
  if (end <= from) return;
  const last = todayStr(new Date(end.getTime() - 1));
  for (let date = todayStr(from); date <= last; date = addDays(date, 1)) {
    const weekday = weekdayOf(date);
    if (!hours[weekday]) continue;
    for (const [startHour, endHour, shift] of SHIFT_WINDOWS) {
      const start = toInstant(date, hh(startHour));
      const stop = endHour === 24 ? toInstant(addDays(date, 1), hh(0)) : toInstant(date, hh(endHour));
      const open = openMinutes(hours, blocks, [start, stop], end);
      if (open > 0) cellOf(cells, weekday, shift).open += open;
    }
  }
}

function cellOf(cells: Map<string, ShiftCell>, weekday: number, shift: Shift): ShiftCell {
  const key = `${weekday}:${shift}`;
  let cell = cells.get(key);
  if (!cell) cells.set(key, (cell = { weekday, shift, open: 0, booked: 0 }));
  return cell;
}

/** Expediente de cada profissional (uma leitura por profissional, não por atendimento). */
async function hoursOf(tx: Tx, ids: string[]): Promise<Map<string, Day[]>> {
  const out = new Map<string, Day[]>();
  for (const id of ids) out.set(id, await getHours(tx, id));
  return out;
}

/**
 * Gestão (dona e gerente). R$ só sai com `canSeeMoney(role)` e a comissão ligada: sem isso a comissão nem é
 * calculada e todo campo de centavos vem null (a gerente nunca recebe valores). Profissional: FORBIDDEN.
 * `byClosing`: o intervalo é um período de fechamento, então o aluguel segue a regra do fechamento (mês cobrado uma
 * vez, onde ele termina) e o dinheiro da Gestão bate com o do fechamento. Mês e datas escolhidas seguem `rentDue`.
 */
export async function loadManagement(
  me: Me,
  range: [Date, Date],
  label: string,
  now = new Date(),
  opts: { byClosing?: boolean } = {},
): Promise<ManagementView> {
  if (!canAs(me, "team.manage")) throw new Error("FORBIDDEN");
  // `memberships` só o dono do banco lê: fora da transação do salão
  const ownerId = await ownerProfessionalOf(me.tenantId);

  return withTenant(me.tenantId, async (tx) => {
    const { commissionEnabled } = await getFeatures(tx);
    const seeMoney = canSeeMoney(me.role) && commissionEnabled;
    const [stats, blocks, booked, tops, newClients, money] = await Promise.all([
      proStats(tx, range, now),
      blocksIn(tx, range),
      bookedByHour(tx, range, now),
      topServices(tx, range),
      countNewClients(tx, range),
      seeMoney ? commissionsInRange(tx, range) : Promise.resolve([] as CommissionRow[]),
    ]);
    const hours = await hoursOf(tx, stats.map((s) => s.professionalId));
    const rents = seeMoney && opts.byClosing ? await closingRentsOf(tx, asClosingPeriod(range)) : null;
    const byId = new Map(money.map((c) => [c.professionalId, rents ? withRent(c, rents.get(c.professionalId) ?? 0) : c]));

    const cells = new Map<string, ShiftCell>();
    let openTotal = 0;
    const pros: ProRow[] = stats.map((s) => {
      const proHours = hours.get(s.professionalId)!;
      const proBlocks = blocksFor(blocks, s.professionalId);
      const open = openMinutes(proHours, proBlocks, range, now);
      openTotal += open;
      addOpenCells(cells, proHours, proBlocks, range, now);
      const isOwner = s.professionalId === ownerId;
      // Sem linha de comissão (inativa só com confirmados no período) a dona vê R$ 0, não "—": não recebeu nada
      const c = seeMoney ? (byId.get(s.professionalId) ?? NO_MONEY) : undefined;
      // A dona não acerta com ela mesma: recebido e ticket sim, parte e saldo não
      const settles = c && !isOwner;
      // D1: o dinheiro dos clientes de quem aluga é dela. O salão vê o acerto (aluguel e o que ele segurou), nada mais
      const earned = c && (s.bond !== "rent" || isOwner) ? c : undefined;
      return {
        professionalId: s.professionalId,
        name: s.name,
        color: s.color ?? DEFAULT_COLOR,
        bond: s.bond,
        isOwner,
        appointments: s.done,
        occupancyPct: occupancy(s.bookedMinutes, open),
        noShowPct: noShowRate(s.done, s.noShow),
        receivedCents: earned ? earned.receivedCents : null,
        shareCents: earned && !isOwner ? earned.professionalCents : null,
        ticketCents: earned && earned.services > 0 ? Math.round(earned.receivedCents / earned.services) : null,
        balanceCents: settles ? c.balanceCents : null,
        direction: settles ? c.direction : null,
        topServices: tops.get(s.professionalId) ?? [],
      };
    });
    for (const b of booked) {
      const cell = cells.get(`${weekdayOf(b.date)}:${SHIFT_OF_HOUR[b.hour]}`);
      // Agendado fora de qualquer expediente não entra no mapa (lá só há células com horário aberto)
      if (cell) cell.booked += b.minutes;
    }

    const done = stats.reduce((n, s) => n + s.done, 0);
    const noShow = stats.reduce((n, s) => n + s.noShow, 0);
    const bookedTotal = stats.reduce((n, s) => n + s.bookedMinutes, 0);
    const heatCells = [...cells.values()]
      .filter((c) => c.open > 0)
      .sort((a, b) => a.weekday - b.weekday || SHIFT_ORDER.indexOf(a.shift) - SHIFT_ORDER.indexOf(b.shift));
    const tip = freeSlotsTip(heatCells);
    return {
      period: periodOf(range, label),
      seeMoney,
      commissionEnabled,
      totals: {
        toPayCents: seeMoney
          ? pros.reduce((n, p) => n + (p.direction === "pay_professional" ? p.balanceCents! : 0), 0)
          : null,
        occupancyPct: occupancy(bookedTotal, openTotal),
        appointments: done,
        noShowPct: noShowRate(done, noShow),
        newClients,
      },
      pros,
      tip: tip ? { label: tipLabel(tip) } : null,
      heat: heatCells.map((c) => ({ weekday: c.weekday, shift: c.shift, pct: occupancy(c.booked, c.open) })),
    };
  });
}

/**
 * Períodos de fechamento da profissional (o em aberto, o último fechado e o anterior a ele): é por eles que Meus
 * números anda com a comissão ligada. Null com a comissão desligada (volta ao mês) ou sem agenda própria.
 */
export async function loadMyPayrollPeriods(me: Me, today: string) {
  const own = ownAgendaId(me);
  if (!own) return null;
  return withTenant(me.tenantId, (tx) => payrollPeriodsOf(tx, today, own));
}

/**
 * Meus números (profissional): só a agenda do próprio login (`ownAgendaId`), nunca um id vindo do navegador.
 * R$ só com a comissão ligada; sem ela a comissão nem é calculada.
 * `byClosing`: o intervalo é um período de fechamento, então o aluguel segue a regra do fechamento (mês cobrado uma
 * vez, onde ele termina). `closingId` (`?fechamento=`): abre um fechamento dela mesmo fora dos 12 da lista.
 */
export async function loadMyNumbers(
  me: Me,
  range: [Date, Date],
  prevRange: [Date, Date],
  label: string,
  now = new Date(),
  opts: { byClosing?: boolean; closingId?: string | null } = {},
): Promise<MyNumbers> {
  const id = ownAgendaId(me);
  if (!id) throw new Error("FORBIDDEN");

  return withTenant(me.tenantId, async (tx) => {
    // De outro salão (ou apagada): o RLS esconde e ela não tem o que ver aqui
    const bond = await bondOf(tx, id);
    if (!bond) throw new Error("FORBIDDEN");
    const { commissionEnabled: showMoney } = await getFeatures(tx);
    const today = todayStr(now);
    const scope = showMoney ? closingScope(me) : null;
    const [[stats], [prevStats], blocks, hours, next, due, cur, prev, closings, payouts, closingRent] = await Promise.all([
      proStats(tx, range, now, id),
      proStats(tx, prevRange, now, id),
      blocksIn(tx, range, id),
      getHours(tx, id),
      nextBlockStart(tx, id, now),
      listDueReturns(tx, addDays(today, -30), addDays(today, 7), now, undefined, id),
      showMoney ? commissionsInRange(tx, range, id) : Promise.resolve([] as CommissionRow[]),
      showMoney ? commissionsInRange(tx, prevRange, id) : Promise.resolve([] as CommissionRow[]),
      // O escopo da profissional devolve só a linha dela; sem comissão ligada nem consulta
      scope ? listClosings(tx, scope, 12) : Promise.resolve(null),
      showMoney ? listPayouts(tx) : Promise.resolve(new Map<string, Payout>()),
      showMoney && opts.byClosing && bond === "rent" ? closingRentOf(tx, id, asClosingPeriod(range)) : Promise.resolve(null),
    ]);
    // Pedido por id e fora da lista: só um fechamento com linha dela (o escopo filtra); o resto volta null
    const wanted = opts.closingId;
    const openedClosing =
      scope && wanted && !closings?.some((c) => c.id === wanted) ? await getClosing(tx, wanted, scope) : null;
    const done = stats?.done ?? 0;
    const noShow = stats?.noShow ?? 0;
    // Sem comissão a CLT não tem "parte": mostra o que trouxe ao estúdio (parceria segue com a ocupação)
    const brought = !showMoney && bond === "employee";
    return {
      period: periodOf(range, label),
      today,
      showMoney,
      bond,
      shareCents: showMoney ? (cur[0]?.professionalCents ?? 0) : null,
      rentCents: showMoney && bond === "rent" ? (closingRent ?? cur[0]?.rentCents ?? 0) : null,
      prevShareCents: showMoney ? (prev[0]?.professionalCents ?? 0) : null,
      broughtCents: brought ? (stats?.doneCents ?? 0) : null,
      prevBroughtCents: brought ? (prevStats?.doneCents ?? 0) : null,
      appointments: done,
      occupancyPct: occupancy(stats?.bookedMinutes ?? 0, openMinutes(hours, blocks, range, now)),
      noShowPct: noShowRate(done, noShow),
      prevNoShowPct: noShowRate(prevStats?.done ?? 0, prevStats?.noShow ?? 0),
      hoursSummary: hoursSummary(hours),
      // Bloqueio já em andamento: a folga é hoje
      nextOff: next ? todayStr(new Date(Math.max(next.getTime(), now.getTime()))) : null,
      // listDueReturns para em 50 (a lista "Para chamar" não precisa de mais): a dica conta no máximo 50, e acima
      // disso o número exato não muda o recado de chamar as clientes.
      dueReturns: due.length,
      closings,
      openedClosing,
      payout: showMoney ? (payouts.get(id) ?? null) : null,
      receipts: bond === "rent" ? await myReceiptsOf(tx, id, today) : null,
    };
  });
}
