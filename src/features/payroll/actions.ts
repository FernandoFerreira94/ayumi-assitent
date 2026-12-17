"use server";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { payrollAdjustments, payrollClosings, payrollLines, payrollReceipts, professionals, tenants } from "@/db/schema";
import type { Tx } from "@/db/client";
import { ownerProfessionalOf } from "@/features/team/commission-server";
import { maskPixKey } from "@/features/payments/payout";
import { pixCopyPaste } from "@/features/wallet/pix-brcode";
import { canAs } from "@/features/team/permissions";
import { addDays, isDateStr, toInstant, todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { writableOrReadOnly } from "@/lib/writable";
import { notifyClosed, notifyPaid } from "./notify";
import { isClosable } from "./period";
import { RECEIPT_MAX_BYTES, validateReceipt } from "./receipt";
import { draftOpenPeriodFor } from "./queries";

const idSchema = z.string().uuid();
const adjustmentSchema = z.object({
  professionalId: idSchema,
  // Inteiro diferente de zero; teto de R$ 100 mil para barrar dedo a mais
  amountCents: z.number().int().refine((n) => n !== 0 && Math.abs(n) <= 10_000_000),
  reason: z.string().trim().min(1).max(80),
});

const closeSchema = z.object({
  early: z.boolean().optional(),
  professionalId: idSchema,
  periodStart: z.string().refine(isDateStr),
});

/** Um fechamento ou remoção de ajuste por vez no salão: quem chega depois espera e já enxerga o resultado. */
const lockPayroll = (tx: Tx, tenantId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"payroll_close:" + tenantId}))`);

/** Mesmo registro de erro das outras actions: só o nome do erro, sem dado pessoal. */
const logFailure = (msg: string, e: unknown) =>
  console.error(JSON.stringify({ level: "error", msg, err: e instanceof Error ? e.name : "unknown" }));

const refresh = () => {
  revalidatePath("/gestao");
  revalidatePath("/meus-numeros");
  revalidatePath("/pagamentos");
};

/** Bônus ou desconto avulso para o próximo fechamento (positivo soma à parte dela, negativo desconta). Só a dona. */
export async function addAdjustment(
  professionalId: string,
  amountCents: number,
  reason: string,
): Promise<ActionResult<{ id: string }>> {
  const p = adjustmentSchema.safeParse({ professionalId, amountCents, reason });
  if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? "amountCents"));
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "payroll.manage")) return fail("FORBIDDEN");
  const ownerId = await ownerProfessionalOf(me.tenantId);
  try {
    const res = await withTenant(me.tenantId, async (tx) => {
      // A dona não acerta com ela mesma; id de outro salão não aparece (RLS)
      const [pro] = await tx
        .select({ id: professionals.id, saved: professionals.termsSavedAt })
        .from(professionals)
        .where(eq(professionals.id, p.data.professionalId));
      if (!pro || pro.id === ownerId) return "NOT_FOUND" as const;
      // Sem vínculo salvo não há como calcular a linha dela: a dona define o vínculo antes
      if (!pro.saved) return "NO_TERMS" as const;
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
    if (res === "NOT_FOUND") return fail("NOT_FOUND");
    if (res === "NO_TERMS") return fail("VALIDATION", "professionalId");
    refresh();
    return ok({ id: res });
  } catch (e) {
    logFailure("payroll_add_adjustment_failed", e);
    return fail("UNKNOWN");
  }
}

/** Tira um ajuste avulso que ainda não entrou em fechamento. Só a dona. */
export async function removeAdjustment(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("VALIDATION", "id");
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "payroll.manage")) return fail("FORBIDDEN");
  try {
    const gone = await withTenant(me.tenantId, async (tx) => {
      // Mesma trava do fechamento: não some um ajuste no meio de um fechamento que já o leu
      await lockPayroll(tx, me.tenantId);
      return tx
        .delete(payrollAdjustments)
        .where(and(eq(payrollAdjustments.id, id), isNull(payrollAdjustments.closingId), eq(payrollAdjustments.source, "manual")))
        .returning({ id: payrollAdjustments.id });
    });
    if (gone.length === 0) return fail("NOT_FOUND");
    refresh();
    return ok();
  } catch (e) {
    logFailure("payroll_remove_adjustment_failed", e);
    return fail("UNKNOWN");
  }
}

/**
 * Fecha o período em aberto de UMA profissional. O servidor recalcula tudo (não confia no navegador) e grava o retrato do período.
 * `periodStart` (obrigatório) = início do período que a tela mostrava: se mudou nesse meio tempo (outra aba ou duplo
 * toque já fechou), responde `ALREADY_CLOSED` em vez de fechar o período seguinte sem querer. `early` fecha antes
 * do fim, nunca um período que ainda nem começou.
 */
export async function closePeriod(opts: {
  early?: boolean;
  professionalId: string;
  periodStart: string;
}): Promise<ActionResult<{ closingId: string; lineId: string | null }>> {
  const input = closeSchema.safeParse(opts);
  if (!input.success) return fail("VALIDATION", String(input.error.issues[0]?.path[0] ?? "periodStart"));
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "payroll.manage")) return fail("FORBIDDEN");
  const ownerId = await ownerProfessionalOf(me.tenantId);
  const today = todayStr();
  try {
    const res = await withTenant(me.tenantId, async (tx) => {
      await lockPayroll(tx, me.tenantId);
      const draft = await draftOpenPeriodFor(tx, input.data.professionalId, ownerId, today);
      if (!draft) return fail("NOT_FOUND");
      const { period } = draft;
      const lines = draft.line ? [draft.line] : [];
      if (input.data.periodStart !== period.start) return fail("ALREADY_CLOSED");
      if (period.start > today || (!input.data.early && !isClosable(period, today))) return fail("NOT_YET");

      if (draft.skipped.length > 0) {
        await tx.insert(payrollClosings).values(
          draft.skipped.map((s) => ({
            tenantId: me.tenantId,
            professionalId: input.data.professionalId,
            periodStart: s.start,
            periodEnd: s.end,
            closedBy: me.userId,
            status: "settled" as const,
          })),
        );
      }

      const [closing] = await tx
        .insert(payrollClosings)
        .values({ tenantId: me.tenantId, professionalId: input.data.professionalId, periodStart: period.start, periodEnd: period.end, closedBy: me.userId })
        .onConflictDoNothing({
          target: [payrollClosings.tenantId, payrollClosings.professionalId, payrollClosings.periodStart],
          where: sql`professional_id IS NOT NULL`,
        })
        .returning({ id: payrollClosings.id });
      if (!closing) return fail("ALREADY_CLOSED");

      let lineId: string | null = null;
      if (lines.length > 0) {
        const [line] = await tx.insert(payrollLines).values(
          lines.map((l) => ({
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
        ).returning({ id: payrollLines.id });
        lineId = line!.id;
      }

      // Correções calculadas na prévia viram ajustes gravados; os avulsos pendentes passam a pertencer a este fechamento
      const corrections = lines.flatMap((l) =>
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
      const manualIds = lines.flatMap((l) => l.adjustments.filter((a) => a.id).map((a) => a.id!));
      if (manualIds.length > 0) {
        const linked = await tx
          .update(payrollAdjustments)
          .set({ closingId: closing.id })
          .where(and(inArray(payrollAdjustments.id, manualIds), isNull(payrollAdjustments.closingId)))
          .returning({ id: payrollAdjustments.id });
        // Ajuste que sumiu ou já tem dono: o retrato não bate com o banco, desfaz tudo
        if (linked.length !== manualIds.length) throw new Error("ADJUSTMENTS_CHANGED");
      }
      return ok({ closingId: closing.id, lineId });
    });
    if (!res.ok) return res;
    refresh();
    // Depois do commit: falha de aviso nunca desfaz o fechamento (notifyClosed não lança)
    await notifyClosed(me.tenantId, res.data.closingId);
    return res;
  } catch (e) {
    logFailure("payroll_close_failed", e);
    return fail("UNKNOWN");
  }
}

const PAY_METHODS = ["pix", "cash", "transfer", "other"] as const;
const payLineSchema = z.object({
  method: z.enum(PAY_METHODS),
  date: z.string().refine(isDateStr),
  note: z.string().trim().max(200),
});
const reasonSchema = z.string().trim().min(1).max(180);

/**
 * Registra que a profissional foi paga (ou que a dona recebeu dela). Campos do formulário: `method`, `date` (até hoje
 * e no máximo 31 dias antes do fim do período), `note` (opcional) e `receipt` (imagem opcional; o servidor confere
 * os bytes). Comprovante recusado não salva nada: a dona pode registrar de novo sem o arquivo.
 */
export async function markPaid(lineId: string, form: FormData): Promise<ActionResult<{ settled: boolean }>> {
  if (!idSchema.safeParse(lineId).success || !(form instanceof FormData)) return fail("VALIDATION", "lineId");
  const input = payLineSchema.safeParse({
    method: form.get("method"),
    date: form.get("date"),
    note: form.get("note") ?? "",
  });
  if (!input.success) return fail("VALIDATION", String(input.error.issues[0]?.path[0] ?? "method"));
  const rawReceipt = form.get("receipt");
  if (rawReceipt !== null && !(rawReceipt instanceof File)) return fail("VALIDATION", "receipt");
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "payroll.manage")) return fail("FORBIDDEN");
  const today = todayStr();
  if (input.data.date > today) return fail("VALIDATION", "date");

  // O arquivo é lido e conferido antes de abrir a transação (o tamanho que o navegador informa não vale)
  let receipt: { mime: "image/jpeg" | "image/png" | "image/webp"; bytes: Buffer } | null = null;
  if (rawReceipt && rawReceipt.size > 0) {
    if (rawReceipt.size > RECEIPT_MAX_BYTES) return fail("RECEIPT_INVALID", "receipt");
    const bytes = new Uint8Array(await rawReceipt.arrayBuffer());
    const valid = validateReceipt(rawReceipt.type, bytes);
    if (!valid.ok) return valid;
    receipt = { mime: valid.data.mime, bytes: Buffer.from(bytes) };
  }

  try {
    const res = await withTenant(me.tenantId, async (tx) => {
      await lockPayroll(tx, me.tenantId);
      const [row] = await tx
        .select({ status: payrollLines.status, closingId: payrollLines.closingId, periodEnd: payrollClosings.periodEnd })
        .from(payrollLines)
        .innerJoin(payrollClosings, eq(payrollClosings.id, payrollLines.closingId))
        .where(eq(payrollLines.id, lineId));
      if (!row) return fail("NOT_FOUND");
      if (row.status === "paid") return fail("ALREADY_PAID");
      if (input.data.date < addDays(row.periodEnd, -31)) return fail("VALIDATION", "date");
      await tx
        .update(payrollLines)
        .set({
          status: "paid",
          // Hoje: o instante do registro (é por ele que o "desfazer no mesmo dia" conta); dia passado: meio-dia
          paidAt: input.data.date === today ? new Date() : toInstant(input.data.date, "12:00"),
          paidBy: me.userId,
          paidMethod: input.data.method,
          note: input.data.note || null,
        })
        .where(eq(payrollLines.id, lineId));
      if (receipt)
        await tx.insert(payrollReceipts).values({
          tenantId: me.tenantId,
          lineId,
          mime: receipt.mime,
          bytes: receipt.bytes,
          size: receipt.bytes.length,
        });
      const open = await tx
        .select({ id: payrollLines.id })
        .from(payrollLines)
        .where(and(eq(payrollLines.closingId, row.closingId), eq(payrollLines.status, "due")))
        .limit(1);
      const settled = open.length === 0;
      if (settled) await tx.update(payrollClosings).set({ status: "settled" }).where(eq(payrollClosings.id, row.closingId));
      return ok({ settled });
    });
    if (!res.ok) return res;
    refresh();
    await notifyPaid(me.tenantId, lineId);
    return res;
  } catch (e) {
    logFailure("payroll_mark_paid_failed", e);
    return fail("UNKNOWN");
  }
}

/**
 * Desfaz o pagamento, só no mesmo dia (fuso do salão) do registro: volta a "a pagar", apaga o comprovante e reabre o
 * fechamento. O motivo é obrigatório e fica na observação da linha ("Pagamento desfeito: ...") até o próximo registro.
 */
export async function undoPaid(lineId: string, reason: string): Promise<ActionResult> {
  const why = reasonSchema.safeParse(reason);
  if (!idSchema.safeParse(lineId).success) return fail("VALIDATION", "lineId");
  if (!why.success) return fail("VALIDATION", "reason");
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "payroll.manage")) return fail("FORBIDDEN");
  try {
    const res = await withTenant(me.tenantId, async (tx) => {
      await lockPayroll(tx, me.tenantId);
      const [row] = await tx
        .select({ status: payrollLines.status, paidAt: payrollLines.paidAt, closingId: payrollLines.closingId })
        .from(payrollLines)
        .where(eq(payrollLines.id, lineId));
      if (!row || row.status !== "paid" || !row.paidAt) return fail("NOT_FOUND");
      if (todayStr(row.paidAt) !== todayStr()) return fail("UNDO_EXPIRED");
      await tx.delete(payrollReceipts).where(eq(payrollReceipts.lineId, lineId));
      await tx
        .update(payrollLines)
        .set({
          status: "due",
          paidAt: null,
          paidBy: null,
          paidMethod: null,
          note: `Pagamento desfeito: ${why.data}`.slice(0, 200),
        })
        .where(eq(payrollLines.id, lineId));
      await tx.update(payrollClosings).set({ status: "open" }).where(eq(payrollClosings.id, row.closingId));
      return ok();
    });
    if (res.ok) refresh();
    return res;
  } catch (e) {
    logFailure("payroll_undo_paid_failed", e);
    return fail("UNKNOWN");
  }
}

/** A linha a pagar/receber, se quem pede pode vê-la. */
const dueLine = (tx: Tx, lineId: string, direction: "pay" | "receive") =>
  tx
    .select({
      professionalId: payrollLines.professionalId,
      cents: payrollLines.totalCents,
      name: professionals.displayName,
      method: professionals.payoutMethod,
      details: professionals.payoutDetails,
      salonName: tenants.name,
      salonKey: tenants.pixKey,
      city: tenants.addressCity,
    })
    .from(payrollLines)
    .innerJoin(professionals, eq(professionals.id, payrollLines.professionalId))
    .innerJoin(tenants, eq(tenants.id, payrollLines.tenantId))
    .where(and(eq(payrollLines.id, lineId), eq(payrollLines.status, "due"), eq(payrollLines.direction, direction)));

/** Copia e cola para a dona pagar: chave de "Como recebe" e total da linha, tudo do servidor (R9). */
export async function payPixCode(lineId: string): Promise<ActionResult<{ code: string; keyMasked: string; cents: number }>> {
  if (!idSchema.safeParse(lineId).success) return fail("VALIDATION", "lineId");
  const me = await requireTenant();
  // NOT_FOUND também para quem não pode: não conta se a linha existe
  if (!canAs(me, "payroll.manage")) return fail("NOT_FOUND");
  try {
    return await withTenant(me.tenantId, async (tx) => {
      const [l] = await dueLine(tx, lineId, "pay");
      if (!l) return fail("NOT_FOUND");
      const key = l.method === "pix" ? l.details?.trim() : undefined;
      const code = key ? pixCopyPaste({ key, name: l.name, city: l.city, cents: l.cents }) : null;
      if (!code) return fail("VALIDATION", "payout");
      return ok({ code, keyMasked: maskPixKey(key!), cents: l.cents });
    });
  } catch (e) {
    logFailure("payroll_pay_pix_failed", e);
    return fail("UNKNOWN");
  }
}

/** Copia e cola do salão para quem aluga pagar o aluguel: só a própria linha a receber. */
export async function rentPixCode(lineId: string): Promise<ActionResult<{ code: string; cents: number }>> {
  if (!idSchema.safeParse(lineId).success) return fail("VALIDATION", "lineId");
  const me = await requireTenant();
  try {
    return await withTenant(me.tenantId, async (tx) => {
      const [l] = await dueLine(tx, lineId, "receive");
      if (!l || l.professionalId !== me.professionalId || !canAs(me, "payroll.own", l.professionalId))
        return fail("NOT_FOUND");
      const code = pixCopyPaste({ key: l.salonKey, name: l.salonName, city: l.city, cents: l.cents });
      return code ? ok({ code, cents: l.cents }) : fail("VALIDATION", "salonPix");
    });
  } catch (e) {
    logFailure("payroll_rent_pix_failed", e);
    return fail("UNKNOWN");
  }
}
