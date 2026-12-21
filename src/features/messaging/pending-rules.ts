import { replyText, type ReplyTemplates, type SalonMessageOpts } from "@/features/reminders/text";
import type { Intent } from "./replies";

/**
 * Cancelar e remarcar não mexem no horário sozinhos: os dois viram `reschedule_requested` e a profissional
 * decide o melhor horário com a cliente pela conversa. O que distingue o pedido de cancelar é
 * `appointments.cancel_asked_at` (preenchido só no cancelar), lido por `currentIntent`.
 */
export const STATUS_FOR: Record<Intent, "confirmed" | "reschedule_requested"> = {
  confirm: "confirmed",
  cancel: "reschedule_requested",
  reschedule: "reschedule_requested",
};

/** O que a cliente pediu até agora, lendo status e cancel_asked_at (null = ainda sem resposta dela). */
export function currentIntent(a: { status: string; cancelAskedAt: Date | null }): Intent | null {
  if (a.status === "confirmed") return "confirm";
  if (a.status === "reschedule_requested") return a.cancelAskedAt ? "cancel" : "reschedule";
  return null;
}

const INTENTS = Object.keys(STATUS_FOR) as Intent[];

/** O que fica guardado à noite: só o pedido, nunca o texto pronto. */
export const pendingMarker = (intent: Intent) => `@${intent}`;

/**
 * Texto da resposta guardada, montado na hora de sair. null = não sai mais: o horário mudou de estado (a dona
 * cancelou, remarcou, a cliente trocou a resposta) ou já passou. Texto antigo (antes do marcador) sai como está.
 */
export function pendingText(
  stored: string,
  a: { status: string; startsAt: Date; client?: string },
  now: Date,
  salon: SalonMessageOpts & { replies?: ReplyTemplates; replyOn?: boolean } = {},
): string | null {
  // Respostas desligadas depois que a cliente escreveu à noite: não sai mais
  if (salon.replyOn === false) return null;
  if (!stored.startsWith("@")) return stored;
  const intent = stored.slice(1) as Intent;
  if (!INTENTS.includes(intent)) return null;
  if (a.status !== STATUS_FOR[intent] || a.startsAt <= now) return null;
  return replyText(intent, a, now, salon);
}
