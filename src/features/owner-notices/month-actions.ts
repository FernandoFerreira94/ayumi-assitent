"use server";

// Admin > Frases do mês: aprovar, editar e gerar de novo. Só o dono da plataforma; tudo entra no registro do painel.
// Log só com mês, tokens e custo.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { GenerateError, generateMonth } from "./generate";
import {
  approveMonth,
  canGenerateFirst,
  claimMonth,
  editMonthPhrase,
  failMonth,
  getMonth,
  greetDates,
  saveDraft,
  targetMonth,
} from "./months";
import { MAX_GENERATIONS } from "./phrases";

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const monthSchema = z.object({ month });
const phraseSchema = z.object({
  month,
  group: z.string().max(20),
  index: z.number().int().min(0),
  expected: z.string().max(1000),
  text: z.string().max(1000).nullable(),
});

const refresh = () => revalidatePath("/admin/frases");

export async function approveMonthAction(input: { month: string }): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  const p = monthSchema.safeParse(input);
  if (!p.success) return fail("VALIDATION");
  try {
    if (!(await approveMonth(p.data.month, userId))) return fail("NOT_FOUND");
    await logAdminAccess({ userId, action: "month_phrases_approved", target: p.data.month });
    refresh();
    return ok();
  } catch (e) {
    log("error", "notice_month_approve_failed", { month: p.data.month, ...errCode(e) });
    return fail("UNKNOWN");
  }
}

/** `text` null remove. Frase recusada: `PHRASE_REJECTED` com o motivo em `field`. */
export async function savePhraseAction(input: {
  month: string;
  /** Grupo de frases ou data comemorativa (YYYY-MM-DD) */
  group: string;
  index: number;
  expected: string;
  text: string | null;
}): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  const p = phraseSchema.safeParse(input);
  if (!p.success) return fail("VALIDATION");
  const { month, group, index, expected, text } = p.data;
  try {
    const result = await editMonthPhrase(month, group, index, expected, text);
    if ("conflict" in result) return fail("PHRASE_STALE");
    if ("problem" in result) return fail("PHRASE_REJECTED", result.problem);
    await logAdminAccess({ userId, action: "month_phrases_edited", target: `${month} ${group}` });
    refresh();
    return ok();
  } catch (e) {
    log("error", "notice_month_edit_failed", { month, ...errCode(e) });
    return fail("UNKNOWN");
  }
}

/** "Gerar de novo" e a primeira geração à mão: contam no mesmo teto do mês. */
export async function regenerateMonthAction(input: { month: string }): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  const p = monthSchema.safeParse(input);
  if (!p.success) return fail("VALIDATION");
  const { month } = p.data;
  const today = todayStr();
  if (month !== targetMonth(today) && month !== today.slice(0, 7)) return fail("VALIDATION");
  // Antes de reservar: sem a chave, a tentativa gastaria uma das gerações do mês à toa
  if (!process.env.ANTHROPIC_API_KEY) return fail("NOTICE_AI_OFF");
  try {
    const current = await getMonth(month);
    if (!current && !canGenerateFirst(month, today)) return fail("VALIDATION");
    if (!(await claimMonth(month)))
      return fail((current?.generations ?? 0) >= MAX_GENERATIONS ? "NOTICE_MONTH_LIMIT" : "NOTICE_MONTH_BUSY");
    await logAdminAccess({ userId, action: "month_phrases_regenerated", target: month });
    try {
      const { phrases, usage } = await generateMonth({ month, dates: greetDates(month) });
      await saveDraft(month, phrases, usage);
      log("info", "notice_month_generated", { month, ...usage });
    } catch (e) {
      const spent = e instanceof GenerateError ? e : null;
      log("warn", "notice_month_failed", { month, ...spent?.usage, ...errCode(spent?.cause ?? e) });
      await failMonth(month, spent?.usage);
      refresh();
      return fail("NOTICE_GENERATE_FAILED");
    }
    refresh();
    return ok();
  } catch (e) {
    log("error", "notice_month_regenerate_failed", { month, ...errCode(e) });
    return fail("UNKNOWN");
  }
}
