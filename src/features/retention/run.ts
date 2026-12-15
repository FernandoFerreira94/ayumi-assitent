import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { purgeBolha } from "@/features/bolha/store";
// Verificação do 2FA no painel do dono: depois da validade (7 dias) a linha não serve para nada.
import { STEP_UP_HOURS as ADMIN_STEP_UP_HOURS } from "@/features/admin/step-up-rules";

const DAY = 86_400_000;
/** Registro de acesso: 6 meses exigidos pelo Marco Civil + folga. */
export const ACCESS_LOG_DAYS = 200;
/** Conversas do WhatsApp: 12 meses (política de privacidade). */
export const MESSAGE_DAYS = 365;
/** Respostas não entendidas guardadas para análise: 90 dias. */
export const UNCLEAR_DAYS = 90;
/** Comprovantes do sinal (imagem da cliente): 90 dias. */
export const PROOF_DAYS = 90;
/** Comprovantes de pagamento da equipe: 5 anos (a linha do pagamento fica). */
export const PAYROLL_RECEIPT_YEARS = 5;
/** Registro de acesso ao painel do dono: 12 meses. */
export const ADMIN_AUDIT_DAYS = 365;

/** Limpeza diária (worker). Rotina de plataforma: roda como dono do banco, em todos os estúdios. */
export async function runRetention(
  now = new Date(),
): Promise<{
  accessLogs: number;
  messages: number;
  unclear: number;
  proofs: number;
  payrollReceipts: number;
  adminAudit: number;
  adminStepUp: number;
  bolha: number;
}> {
  const db = getDb();
  const before = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const logs = await db.execute(
    sql`delete from access_log where created_at < ${before(ACCESS_LOG_DAYS * DAY)} returning id`,
  );
  const msgs = await db.execute(
    sql`delete from messages where created_at < ${before(MESSAGE_DAYS * DAY)} returning id`,
  );
  const unclear = await db.execute(
    sql`delete from unclear_replies where created_at < ${before(UNCLEAR_DAYS * DAY)} returning id`,
  );
  const proofs = await db.execute(
    sql`delete from deposit_proofs where created_at < ${before(PROOF_DAYS * DAY)} returning id`,
  );
  const receiptsBefore = new Date(now);
  receiptsBefore.setUTCFullYear(receiptsBefore.getUTCFullYear() - PAYROLL_RECEIPT_YEARS);
  const receipts = await db.execute(
    sql`delete from payroll_receipts where created_at < ${receiptsBefore.toISOString()} returning id`,
  );
  const audit = await db.execute(
    sql`delete from admin_audit_log where created_at < ${before(ADMIN_AUDIT_DAYS * DAY)} returning id`,
  );
  const stepUp = await db.execute(
    sql`delete from admin_step_up where verified_at < ${before(ADMIN_STEP_UP_HOURS * 3_600_000)} returning session_id`,
  );
  // Conversas da Bolha (potenciais clientes): 90 dias, e o contato que ficou sem mensagem
  const bolha = await purgeBolha(now);
  return {
    accessLogs: logs.length,
    messages: msgs.length,
    unclear: unclear.length,
    proofs: proofs.length,
    payrollReceipts: receipts.length,
    adminAudit: audit.length,
    adminStepUp: stepUp.length,
    bolha,
  };
}
