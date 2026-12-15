import "server-only";
import { withTenant } from "@/db/client";
import { getFeatures } from "@/features/salon/features";
import { ownerProfessionalOf } from "@/features/team/commission-server";
import { listPayouts, listTerms } from "@/features/team/core";
import { canAs, type Actor } from "@/features/team/permissions";
import type { Terms } from "@/features/team/terms";
import { todayStr } from "@/lib/dates";
import { periodLabel } from "./period";
import { listClosings, listDueClosings, listPaidClosings, openDrafts, type ClosingRecord } from "./queries";
import { openStatus, teamTotals, type TeamLine, type TeamPaymentsView, type TeamRow } from "./team-view";

/** Quantos fechamentos o "Histórico" mostra (cada um é de uma profissional). */
const HISTORY_CLOSINGS = 60;

/**
 * Quem aluga fica com o faturamento: o que ela recebeu dos clientes não sai do servidor para a dona (D1).
 * Ficam o aluguel, o que o salão segurou (heldCents, dinheiro do salão) e os ajustes.
 */
const redactRenter = <
  T extends {
    bond: string;
    appointments: number;
    receivedCents: number;
    shareCents: number;
    detail: { services: unknown[]; days: unknown[] };
  },
>(
  l: T,
): T =>
  l.bond === "rent"
    ? { ...l, appointments: 0, receivedCents: 0, shareCents: 0, detail: { services: [], days: [] } }
    : l;

const linesOf = (closings: ClosingRecord[]): TeamLine[] =>
  closings.flatMap((c) => c.lines.map((l) => ({ ...redactRenter(l), closingId: c.id, period: c.period })));

const rateOf = (t: Terms | undefined): string | null => {
  if (t?.bond === "employee" && t.commissionPct != null) return `comissão ${t.commissionPct.toLocaleString("pt-BR")}%`;
  if (t?.bond === "partner" && t.salonPct != null) return `salão fica com ${t.salonPct.toLocaleString("pt-BR")}%`;
  return null;
};

/** A dona com a comissão ligada vê as abas Salão | Equipe. */
export async function teamPaymentsOn(me: Actor & { tenantId: string }): Promise<boolean> {
  return canAs(me, "payroll.manage") && (await withTenant(me.tenantId, getFeatures)).commissionEnabled;
}

/** Aba Equipe: só a dona e só com a comissão ligada; para os outros, null (nenhum valor sai do servidor). */
export async function loadTeamPayments(me: Actor & { tenantId: string }): Promise<TeamPaymentsView | null> {
  if (!canAs(me, "payroll.manage")) return null;
  const ownerId = await ownerProfessionalOf(me.tenantId);
  const today = todayStr();
  return withTenant(me.tenantId, async (tx) => {
    if (!(await getFeatures(tx)).commissionEnabled) return null;
    const drafts = await openDrafts(tx, ownerId, today);
    const [due, paid, history, payouts, terms] = await Promise.all([
      listDueClosings(tx),
      listPaidClosings(tx, `${today.slice(0, 7)}-01`),
      listClosings(tx, {}, HISTORY_CLOSINGS),
      listPayouts(tx),
      listTerms(tx),
    ]);

    const closedRows: TeamRow[] = linesOf(due)
      .filter((l) => l.status === "due")
      .map((l) => ({
        professionalId: l.professionalId,
        name: l.name,
        bond: l.bond,
        period: l.period,
        periodLabel: periodLabel(l.period, today),
        status: l.direction === "pay" ? "closed_due" : "receive",
        totalCents: l.totalCents,
        direction: l.direction,
        lineId: l.id,
        draft: null,
        closable: false,
        rate: null,
        closed: redactRenter(l),
      }));
    const openRows: TeamRow[] = drafts.map(({ line, period, closable }) => ({
      professionalId: line!.professionalId,
      name: line!.name,
      bond: line!.bond,
      period,
      periodLabel: periodLabel(period, today),
      status: openStatus(line!.direction, period.end, today),
      totalCents: line!.totalCents,
      direction: line!.direction,
      lineId: null,
      draft: redactRenter(line!),
      closable,
      rate: rateOf(terms.get(line!.professionalId)),
      closed: null,
    }));
    // A pagar primeiro (o mais antigo na frente); o que ela ainda vai pagar ao salão fica no fim
    const rows = [...closedRows, ...openRows].sort(
      (a, b) =>
        Number(a.direction === "receive") - Number(b.direction === "receive") ||
        a.period.end.localeCompare(b.period.end),
    );
    const thisMonth = today.slice(0, 7);

    return {
      today,
      ...teamTotals(rows),
      rows,
      paidThisMonth: linesOf(paid)
        .filter((l) => l.paidAt && todayStr(l.paidAt).startsWith(thisMonth))
        .sort((a, b) => b.paidAt!.getTime() - a.paidAt!.getTime()),
      history: linesOf(history),
      payouts: Object.fromEntries(payouts),
    };
  });
}
