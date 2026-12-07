"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { payrollAdjustments, payrollClosings, payrollLines, professionals } from "@/db/schema";
import { ownerProfessionalOf } from "@/features/team/commission-server";
import { canAs } from "@/features/team/permissions";
import { todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { isClosable } from "./period";
import { draftOpenPeriod } from "./queries";

const idSchema = z.string().uuid();
const adjustmentSchema = z.object({
  professionalId: idSchema,
  // Inteiro diferente de zero; teto de R$ 100 mil para barrar dedo a mais
  amountCents: z.number().int().refine((n) => n !== 0 && Math.abs(n) <= 10_000_000),
  reason: z.string().trim().min(1).max(80),
});

const refresh = () => {
  revalidatePath("/gestao");
  revalidatePath("/meus-numeros");
};

/** Bônus ou desconto avulso para o próximo fechamento (positivo soma à parte dela, negativo desconta). Só a dona. */
export async function addAdjustment(
  professionalId: string,
  amountCents: number,
  reason: string,
): Promise<ActionResult<{ id: string }>> {
  const p = adjustmentSchema.safeParse({ professionalId, amountCents, reason });
  if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? "amountCents"));
  const me = await requireTenant();
  if (!canAs(me, "payroll.manage")) return fail("FORBIDDEN");
  const ownerId = await ownerProfessionalOf(me.tenantId);
  try {
    const res = await withTenant(me.tenantId, async (tx) => {
      // A dona não acerta com ela mesma; id de outro salão não aparece (RLS)
      const [pro] = await tx.select({ id: professionals.id }).from(professionals).where(eq(professionals.id, p.data.professionalId));
      if (!pro || pro.id === ownerId) return null;
      const [row] = await tx
        .insert(payrollAdjustments)
        .values({
          tenantId: me.tenantId,
          professionalId: p.data.professionalId,
          amountCents: p.data.amountCents,
          reason: p.data.reason,
          source: "manual",
          createdBy: me.userId,
        })
        .returning({ id: payrollAdjustments.id });
      return row!.id;
    });
    if (!res) return fail("NOT_FOUND");
    refresh();
    return ok({ id: res });
  } catch {
    return fail("UNKNOWN");
  }
}

/** Tira um ajuste avulso que ainda não entrou em fechamento. Só a dona. */
export async function removeAdjustment(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("VALIDATION", "id");
  const me = await requireTenant();
  if (!canAs(me, "payroll.manage")) return fail("FORBIDDEN");
  try {
    const gone = await withTenant(me.tenantId, (tx) =>
      tx
        .delete(payrollAdjustments)
        .where(and(eq(payrollAdjustments.id, id), isNull(payrollAdjustments.closingId), eq(payrollAdjustments.source, "manual")))
        .returning({ id: payrollAdjustments.id }),
    );
    if (gone.length === 0) return fail("NOT_FOUND");
    refresh();
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * Fecha o período em aberto. O servidor recalcula tudo (não confia no navegador) e grava o retrato do período.
 * `periodStart` = início do período que a tela mostrava: se mudou nesse meio tempo (outra aba ou duplo toque já
 * fechou), responde `ALREADY_CLOSED` em vez de fechar o período seguinte sem querer. `early` fecha antes do fim.
 */
export async function closePeriod(
  opts: { early?: boolean; periodStart?: string } = {},
): Promise<ActionResult<{ closingId: string }>> {
  const me = await requireTenant();
  if (!canAs(me, "payroll.manage")) return fail("FORBIDDEN");
  const ownerId = await ownerProfessionalOf(me.tenantId);
  const today = todayStr();
  try {
    const res = await withTenant(me.tenantId, async (tx) => {
      // Um fechamento por vez no salão: a segunda chamada espera a primeira e já enxerga o período fechado
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"payroll_close:" + me.tenantId}))`);
      const draft = await draftOpenPeriod(tx, ownerId, today);
      if (!draft) return fail("NOT_FOUND");
      const { period } = draft;
      if (opts.periodStart && opts.periodStart !== period.start) return fail("ALREADY_CLOSED");
      if (!opts.early && !isClosable(period, today)) return fail("NOT_YET");

      const [closing] = await tx
        .insert(payrollClosings)
        .values({ tenantId: me.tenantId, periodStart: period.start, periodEnd: period.end, closedBy: me.userId })
        .onConflictDoNothing({ target: [payrollClosings.tenantId, payrollClosings.periodStart] })
        .returning({ id: payrollClosings.id });
      if (!closing) return fail("ALREADY_CLOSED");

      if (draft.lines.length > 0)
        await tx.insert(payrollLines).values(
          draft.lines.map((l) => ({
            tenantId: me.tenantId,
            closingId: closing.id,
            professionalId: l.professionalId,
            bond: l.bond,
            appointments: l.appointments,
            receivedCents: l.receivedCents,
            shareCents: l.shareCents,
            rentCents: l.rentCents,
            salaryCents: l.salaryCents,
            adjustCents: l.adjustCents,
            totalCents: l.totalCents,
            direction: l.direction,
            detail: l.detail,
          })),
        );

      // Correções calculadas na prévia viram ajustes gravados; os avulsos pendentes passam a pertencer a este fechamento
      const corrections = draft.lines.flatMap((l) =>
        l.adjustments
          .filter((a) => a.source === "correction")
          .map((a) => ({
            tenantId: me.tenantId,
            professionalId: l.professionalId,
            closingId: closing.id,
            amountCents: a.amountCents,
            reason: a.reason,
            source: "correction" as const,
            originClosingId: a.originClosingId!,
            createdBy: me.userId,
          })),
      );
      if (corrections.length > 0) await tx.insert(payrollAdjustments).values(corrections);
      const manualIds = draft.lines.flatMap((l) => l.adjustments.filter((a) => a.id).map((a) => a.id!));
      for (const id of manualIds)
        await tx.update(payrollAdjustments).set({ closingId: closing.id }).where(eq(payrollAdjustments.id, id));
      return ok({ closingId: closing.id });
    });
    if (!res.ok) return res;
    refresh();
    // Ponto de extensão (Task 6): depois do commit, avisar as profissionais com `notifyClosed(me.tenantId, res.data.closingId)`.
    // Falha de aviso nunca desfaz o fechamento; por isso fica aqui fora da transação.
    return res;
  } catch {
    return fail("UNKNOWN");
  }
}
