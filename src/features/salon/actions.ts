"use server";

import { eq } from "drizzle-orm";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { canAs } from "@/features/team/permissions";
import { writableOrReadOnly } from "@/lib/writable";
import { syncHolidaysSafe } from "@/features/holidays/run";
import { sendWelcomeWhatsapp } from "@/features/welcome/whatsapp";
import { applyReservedGrant } from "@/features/billing/trial-grant";
import { addressColumns, parseOptionalAddress } from "./address";
import { joinOwnerName } from "./owner-name";
import { aiSettingsInput, onboardingSalonInput, personNameInput, establishmentInput, personInput } from "./schema";
import { exitPlan, type ExitPlan } from "@/features/billing/exit-rules";
import { loadExit, runExitTasks } from "@/features/billing/exit";
import { createMercadoPagoBilling } from "@/features/billing/mercadopago-billing";
import { disconnectTenantWa } from "@/features/messaging/provider";
import { revokeAppleOfUser } from "@/features/auth/apple";
import { revokeGoogleOfUser } from "@/features/google/server";
import { DELETE_CONFIRM, deleteAccountData, ownedTenantIds } from "./delete-account";
import { exportTenantData, type ExportFiles } from "./export-data";
import { PAYROLL_PERIODS } from "@/features/payroll/period";
import { todayStr } from "@/lib/dates";
import { errCode, log } from "@/lib/log";
import { markFeaturesSeen, setFeatures, setPayrollConfig, type Features } from "./features";

export type { ExportFiles };

/** Meu perfil: só quem é a pessoa. O papel do app só lê `tenants`, então grava pelo dono. */
export async function savePerson(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const p = personInput.safeParse({ ownerName: form.get("ownerName") ?? "" });
  if (!p.success) return fail("VALIDATION", "ownerName");
  return updateTenant(me.tenantId, { ownerName: p.data.ownerName || null });
}

/** Ajustes > Estabelecimento: nome, telefone comercial e segmentos. O endereço salva à parte. */
export async function saveEstablishment(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const p = establishmentInput.safeParse({
    name: form.get("name") ?? "",
    businessPhone: form.get("businessPhone") ?? "",
    segments: form.getAll("segments"),
    instagram: form.get("instagram") ?? undefined,
  });
  if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? ""));
  const res = await updateTenant(me.tenantId, p.data);
  // Dias grátis reservados pelo dono do produto para este telefone
  if (res.ok && p.data.businessPhone) await applyReservedGrant(me.tenantId);
  return res;
}

async function updateTenant(tenantId: string, set: Partial<typeof tenants.$inferInsert>): Promise<ActionResult> {
  try {
    await getDb().update(tenants).set(set).where(eq(tenants.id, tenantId));
    revalidatePath("/", "layout");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Dados da entrada (Você + Seu salão): nome (e sobrenome, se houver) vira `owner_name`; telefone é opcional. */
export async function saveOnboardingSalon(form: FormData): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const person = personNameInput.safeParse({
    firstName: form.get("firstName") ?? "",
    lastName: form.get("lastName") ?? "",
  });
  if (!person.success) return fail("VALIDATION", String(person.error.issues[0]?.path[0] ?? "firstName"));
  const p = onboardingSalonInput.safeParse({
    name: form.get("name") ?? "",
    ownerName: joinOwnerName(person.data.firstName, person.data.lastName),
    businessPhone: form.get("businessPhone") ?? "",
    segments: form.getAll("segments"),
  });
  if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? ""));
  // Endereço: inteiro ou nada. Valida tudo antes de gravar, para não salvar o nome com o endereço pela metade
  const addr = parseOptionalAddress({
    cep: form.get("cep") ?? "",
    street: form.get("street") ?? "",
    number: form.get("number") ?? "",
    complement: form.get("complement") ?? "",
    district: form.get("district") ?? "",
    city: form.get("city") ?? "",
    state: form.get("state") ?? "",
  });
  if (!addr.ok) return fail("VALIDATION", addr.field);
  try {
    // Telefone novo (antes vazio): depois de salvar, o WhatsApp do Bubbly manda o link do app (atrás de flag)
    const [before] = await getDb().select({ phone: tenants.businessPhone }).from(tenants).where(eq(tenants.id, tenantId));
    const firstTime = !!p.data.businessPhone && !before?.phone;
    await getDb()
      .update(tenants)
      .set({
        name: p.data.name,
        ownerName: p.data.ownerName,
        businessPhone: p.data.businessPhone,
        segments: p.data.segments,
        ...(addr.address ? addressColumns(addr.address) : {}),
      })
      .where(eq(tenants.id, tenantId));
    if (addr.address) await syncHolidaysSafe(tenantId);
    revalidatePath("/", "layout");
    revalidatePath("/perfil");
    // Dias grátis reservados pelo dono do produto, pelo telefone ou pelo e-mail desta conta
    await applyReservedGrant(tenantId);
    if (firstTime && p.data.businessPhone) {
      const phone = p.data.businessPhone;
      const first = person.data.firstName;
      after(() => sendWelcomeWhatsapp({ tenantId, phoneE164: phone, firstName: first }));
    }
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Regras da profissional para a IA (Ajustes). A IA fica sempre ligada. */
export async function saveAiSettings(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const p = aiSettingsInput.safeParse({
    aiRules: form.get("aiRules") ?? "",
  });
  if (!p.success) return fail("VALIDATION", "aiRules");
  try {
    await getDb()
      .update(tenants)
      .set({ aiEnabled: true, aiRules: p.data.aiRules || null })
      .where(eq(tenants.id, tenantId));
    revalidatePath("/ajustes", "layout");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Quanto a exclusão espera o Mercado Pago; passou disso, o worker termina. */
const EXIT_WAIT_MS = 8_000;

const planToLose = async (userId: string): Promise<ExitPlan | null> => {
  const { subs, packs } = await loadExit(getDb(), await ownedTenantIds(userId));
  return exitPlan(subs, packs, new Date());
};

/** O plano que se perde ao excluir a conta, para avisar antes; null = nada a avisar. */
export async function loadDeletionPlan(): Promise<ActionResult<ExitPlan | null>> {
  const me = await requireTenant();
  if (!canAs(me, "salon.delete")) return fail("FORBIDDEN");
  try {
    return ok(await planToLose(me.userId));
  } catch (e) {
    log("error", "delete_plan_failed", errCode(e));
    return fail("UNKNOWN");
  }
}

/** Cancela e devolve na hora, sem segurar a pessoa: a conta já foi excluída e a fila garante o resto. */
async function settleBilling(tasks: string[]): Promise<"none" | "done" | "pending"> {
  if (!tasks.length) return "none";
  const run = runExitTasks(createMercadoPagoBilling(), new Date(), tasks)
    .then((r) => (r.done === tasks.length ? ("done" as const) : ("pending" as const)))
    .catch(() => "pending" as const);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"pending">((resolve) => {
    timer = setTimeout(() => resolve("pending"), EXIT_WAIT_MS);
  });
  return Promise.race([run, late]).finally(() => clearTimeout(timer));
}

/**
 * Excluir minha conta (Meu perfil). Só com o texto de confirmação; depois a tela volta ao login.
 * `sawPlan`: a tela mostrou o que se perde do plano. Sem isso, conta com plano não é excluída.
 */
export async function deleteAccount(
  confirm: string,
  sawPlan = false,
): Promise<ActionResult<{ billing: "none" | "done" | "pending" }>> {
  const me = await requireTenant();
  if (!canAs(me, "salon.delete")) return fail("FORBIDDEN");
  const { userId } = me;
  if (String(confirm ?? "").trim().toUpperCase() !== DELETE_CONFIRM) return fail("VALIDATION", "confirm");
  try {
    if (sawPlan !== true && (await planToLose(userId))) return fail("DELETE_PLAN_ACTIVE");
    const tasks = await deleteAccountData(userId, {
      revokeGoogle: revokeGoogleOfUser,
      revokeApple: revokeAppleOfUser,
      disconnect: disconnectTenantWa,
    });
    return ok({ billing: await settleBilling(tasks) });
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "delete_account_failed", err: e instanceof Error ? e.name : "unknown" }));
    return fail("UNKNOWN");
  }
}

/** Baixar meus dados (LGPD, portabilidade): três planilhas CSV só com os dados deste estúdio. */
export async function exportMyData(): Promise<ActionResult<ExportFiles>> {
  const me = await requireTenant();
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
  try {
    return ok(await exportTenantData(tenantId));
  } catch {
    return fail("UNKNOWN");
  }
}

const featuresSchema = z
  .object({
    commissionEnabled: z.boolean(),
    professionalSeesAllClients: z.boolean(),
    ownerCalendarAll: z.boolean(),
  })
  .partial()
  .strict()
  .refine((p) => Object.keys(p).length > 0);

/**
 * Regras da equipe e calendário do estabelecimento: liga e desliga os recursos do salão. Só a dona (`salon.features`). A IA no WhatsApp continua
 * em Ajustes > IA (`saveAiSettings`), sem coluna repetida aqui.
 */
export async function saveFeatures(patch: Partial<Features>): Promise<ActionResult> {
  const p = featuresSchema.safeParse(patch);
  if (!p.success) return fail("VALIDATION");
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "salon.features")) return fail("FORBIDDEN");
  try {
    await withTenant(me.tenantId, async (tx) => {
      await setFeatures(tx, p.data);
      await markFeaturesSeen(tx);
    });
    revalidatePath("/ajustes", "layout");
    revalidatePath("/equipe");
    revalidatePath("/clientes");
    revalidatePath("/agenda");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Abrir "Regras da equipe" conclui o passo do "Monte sua equipe". */
export async function markTeamRulesSeen(): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "salon.features")) return fail("FORBIDDEN");
  try {
    await withTenant(me.tenantId, (tx) => markFeaturesSeen(tx));
    revalidatePath("/equipe");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

const payrollSchema = z.object({
  kind: z.enum(PAYROLL_PERIODS),
  anchor: z
    .string()
    .regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)
    .refine(isRealMonday, "anchor deve ser uma segunda-feira real")
    .nullish(),
});

/** Data de calendário real (rejeita 2026-02-31) e que cai numa segunda-feira. */
function isRealMonday(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && d.getUTCDay() === 1;
}

/**
 * Período do fechamento da equipe (Regras da equipe > Fechamento da equipe). Só a dona (`payroll.manage`). Grava mesmo com a
 * comissão desligada: é a tela que esconde a linha. A mudança vale para o próximo período a fechar.
 */
export async function setPayrollPeriod(
  kind: (typeof PAYROLL_PERIODS)[number],
  anchor?: string | null,
): Promise<ActionResult> {
  const p = payrollSchema.safeParse({ kind, anchor });
  if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? "kind"));
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "payroll.manage")) return fail("FORBIDDEN");
  try {
    await withTenant(me.tenantId, (tx) => setPayrollConfig(tx, p.data.kind, p.data.anchor ?? null, todayStr()));
    revalidatePath("/equipe");
    revalidatePath("/gestao");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}
