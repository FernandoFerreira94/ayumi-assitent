/** Motivos da etapa 2 de cancelar (texto da prancha). A chave é o que vai para `billing_subscriptions.cancel_reason`. */
export const CANCEL_REASONS = [
  { id: "caro", label: "Está caro para mim agora" },
  { id: "pouco_movimento", label: "Estou com pouco movimento" },
  { id: "nao_consegui_usar", label: "Não consegui usar direito" },
  { id: "outro_sistema", label: "Vou usar outro sistema" },
  { id: "outro", label: "Outro motivo" },
] as const;

export type CancelReason = (typeof CANCEL_REASONS)[number]["id"];

export const CANCEL_REASON_IDS = CANCEL_REASONS.map((r) => r.id) as [CancelReason, ...CancelReason[]];

/** Texto do motivo para o admin; valor desconhecido passa como veio. */
export function cancelReasonLabel(id: string | null): string | null {
  if (!id) return null;
  return CANCEL_REASONS.find((r) => r.id === id)?.label ?? id;
}
