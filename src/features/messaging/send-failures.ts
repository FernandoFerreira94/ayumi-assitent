import { sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import type { ErrorCode } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { MessagingOfflineError, MessagingQuotaError, MessagingRejectedError } from "./port";

export type SendKind = "booking" | "reminder" | "nudge";
export type FailReason = "offline" | "rejected" | "transient" | "quota";

export function failReasonOf(e: unknown): FailReason {
  // Antes do "offline", que é a classe mãe
  if (e instanceof MessagingQuotaError) return "quota";
  if (e instanceof MessagingOfflineError) return "offline";
  if (e instanceof MessagingRejectedError) return "rejected";
  return "transient";
}

const REASON_BY_CODE: Partial<Record<ErrorCode, FailReason>> = {
  WHATSAPP_OFFLINE: "offline",
  MESSAGES_EXHAUSTED: "quota",
  MESSAGES_PAUSED: "quota",
  WHATSAPP_INVALID_NUMBER: "rejected",
  WINDOW_CLOSED: "rejected",
  TEMPLATE_NOT_READY: "rejected",
};

export const failReasonOfCode = (code: ErrorCode): FailReason => REASON_BY_CODE[code] ?? "transient";

/** Nunca lança e nunca aborta a transação de quem chama (savepoint). */
export async function recordSendFailure(
  tx: Tx,
  f: { tenantId: string; appointmentId: string; kind: SendKind; reason: FailReason; now: Date },
): Promise<void> {
  const at = f.now.toISOString();
  try {
    // Uma linha por horário e tipo: a falha repetida a cada 5 min só soma tentativas
    await tx.transaction((sp) =>
      sp.execute(sql`
        insert into message_send_failures (tenant_id, appointment_id, kind, reason, first_at, last_at)
        values (${f.tenantId}, ${f.appointmentId}, ${f.kind}, ${f.reason}, ${at}, ${at})
        on conflict (appointment_id, kind) do update
          set attempts = message_send_failures.attempts + 1, reason = excluded.reason, last_at = excluded.last_at`),
    );
  } catch (e) {
    log("warn", "send_failure_record_failed", errCode(e));
  }
}
