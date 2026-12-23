/** Mudanças que o cliente pode fazer pelo link, por telefone e salão, em uma hora. */
export const MAX_CHANGES_PER_HOUR = 5;

export type ChangeFacts = {
  status: "pending_confirmation" | "confirmed" | "reschedule_requested";
  awaitingOwner: boolean;
  onHold: boolean;
  cancelAsked: boolean;
  startsAt: Date;
  noticeHours: number;
  needsOk: boolean;
  paidCents: number;
  depositRequested: boolean;
  packaged: boolean;
  serviceCount: number;
  adjusted: boolean; // desconto, adicional ou promoção
  otherServices: number;
  hasPhone: boolean;
};

export type ClientActions = {
  reschedule: "now" | "request" | null;
  swap: "now" | "whatsapp" | null;
  cancel: boolean;
};

/**
 * Tabela "Regras" do desenho: o que vale na hora, o que vira pedido e o que vai para o WhatsApp.
 * Pressupõe um horário futuro (`startsAt > now`): quem chama filtra antes, como `findNext`.
 */
export function clientActions(f: ChangeFacts, now: Date): ClientActions {
  // esperando o salão ou o pagamento, o horário ainda não é do cliente para mexer
  if (f.awaitingOwner || f.onHold) return { reschedule: null, swap: null, cancel: false };

  // com pedido em aberto, o novo substitui o anterior e nunca vale na hora
  const onTime =
    !f.needsOk &&
    f.status !== "reschedule_requested" &&
    f.startsAt.getTime() - now.getTime() >= f.noticeHours * 3_600_000;

  // trocar o serviço mexeria em dinheiro ou no que foi combinado: aí quem acerta é o salão
  const settled =
    f.paidCents > 0 || f.depositRequested || f.packaged || f.serviceCount > 1 || f.adjusted;
  const swapNow = onTime && !settled;

  return {
    reschedule: onTime ? "now" : "request",
    swap: f.otherServices === 0 ? null : swapNow ? "now" : f.hasPhone ? "whatsapp" : null,
    cancel: !f.cancelAsked,
  };
}
