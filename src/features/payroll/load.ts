import "server-only";
import { withTenant } from "@/db/client";
import { listPayouts } from "@/features/team/core";
import { ownerProfessionalOf } from "@/features/team/commission-server";
import { canAs, type Actor } from "@/features/team/permissions";
import type { Payout } from "@/features/team/payout";
import { todayStr } from "@/lib/dates";
import { daysSince } from "./format";
import { periodLabel, type Period } from "./period";
import { draftOpenPeriod, listClosings, type ClosingRecord } from "./queries";
import type { DraftLine } from "./compute";

/** O que a Gestão da dona precisa do fechamento (serializável para as telas de cliente). */
export type PayrollView = {
  today: string;
  open: {
    period: Period;
    label: string;
    closable: boolean;
    endedDaysAgo: number;
    lines: DraftLine[];
    totalPayCents: number;
  };
  /** Mais novo primeiro (até 12) */
  closings: ClosingRecord[];
  /** "Como recebe" por profissional */
  payouts: Record<string, Payout>;
};

/**
 * Fechamento na Gestão. Só a dona e só com a comissão ligada: gerente, profissional e comissão desligada recebem
 * null (a Gestão fica como no 2A).
 */
export async function loadPayroll(me: Actor & { tenantId: string }): Promise<PayrollView | null> {
  if (!canAs(me, "payroll.manage")) return null;
  const ownerId = await ownerProfessionalOf(me.tenantId);
  const today = todayStr();
  return withTenant(me.tenantId, async (tx) => {
    const draft = await draftOpenPeriod(tx, ownerId, today);
    if (!draft) return null;
    const [closings, payouts] = await Promise.all([listClosings(tx, {}, 12), listPayouts(tx)]);
    return {
      today,
      open: {
        period: draft.period,
        label: periodLabel(draft.period, today),
        closable: draft.closable,
        endedDaysAgo: Math.max(daysSince(draft.period.end, today), 0),
        lines: draft.lines,
        totalPayCents: draft.totalPayCents,
      },
      closings,
      payouts: Object.fromEntries(payouts),
    };
  });
}
