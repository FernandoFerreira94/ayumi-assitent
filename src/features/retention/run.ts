import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { purgeBolha } from "@/features/bolha/store";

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
/** Falhas de envio do WhatsApp (diagnóstico dos chamados): 30 dias. */
export const SEND_FAILURE_DAYS = 30;
/** Tradução wamid/gs_id (só serve à resposta citada e aos avisos de entrega): 90 dias. */
export const GUPSHUP_ID_DAYS = 90;

/** Agenda automática: conversa de quem não virou cliente, 30 dias parada (política de privacidade). */
export const AI_GUEST_DAYS = 30;
/** Agenda automática: registro de gasto da IA, sem texto de conversa: 12 meses. */
export const AI_RUN_DAYS = 365;

/** Chamado resolvido: 12 meses com conta; sem conta, 90 dias. */
export const TICKET_DAYS = 365;
export const TICKET_NO_ACCOUNT_DAYS = 90;

/** Contato salvo pelo dono que não virou conta: 180 dias parado. */
export const LEAD_DAYS = 180;
/** Pedidos do dono pelo WhatsApp: 90 dias. */
export const OWNER_REQUEST_DAYS = 90;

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
  bolha: number;
  tickets: number;
  sendFailures: number;
  gupshupIds: number;
  aiGuests: number;
  aiRuns: number;
  leads: number;
  ownerRequests: number;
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
  const tickets = await db.execute(sql`
    delete from support_tickets where status = 'resolved' and resolved_at < case
      when tenant_id is null then ${before(TICKET_NO_ACCOUNT_DAYS * DAY)}::timestamptz
      else ${before(TICKET_DAYS * DAY)}::timestamptz end
    returning id`);
  const sendFailures = await db.execute(
    sql`delete from message_send_failures where last_at < ${before(SEND_FAILURE_DAYS * DAY)} returning appointment_id`,
  );
  const gupshupIds = await db.execute(
    sql`delete from whatsapp_gupshup_ids where created_at < ${before(GUPSHUP_ID_DAYS * DAY)} returning wamid`,
  );
  // As mensagens saem junto (ON DELETE CASCADE)
  const aiGuests = await db.execute(
    sql`delete from ai_conversations where client_id is null
      and greatest(created_at, last_in_at, owner_wrote_at) < ${before(AI_GUEST_DAYS * DAY)} returning id`,
  );
  const aiRuns = await db.execute(
    sql`delete from ai_runs where created_at < ${before(AI_RUN_DAYS * DAY)} returning id`,
  );
  const leads = await db.execute(
    sql`delete from platform_leads where tenant_id is null and updated_at < ${before(LEAD_DAYS * DAY)} returning id`,
  );
  const ownerRequests = await db.execute(
    sql`delete from owner_wa_requests where created_at < ${before(OWNER_REQUEST_DAYS * DAY)} returning id`,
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
    bolha,
    tickets: tickets.length,
    sendFailures: sendFailures.length,
    gupshupIds: gupshupIds.length,
    aiGuests: aiGuests.length,
    aiRuns: aiRuns.length,
    leads: leads.length,
    ownerRequests: ownerRequests.length,
  };
}
