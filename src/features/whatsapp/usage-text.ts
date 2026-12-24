// Textos do saldo de mensagens, sem `server-only`: o cartão de Ajustes e a faixa do app dizem o mesmo.
export type UsagePause = "past_due" | "no_plan" | "individual";

export const PAUSED_TEXT: Readonly<Record<UsagePause, string>> = {
  past_due: "Seu plano está com o pagamento atrasado. As mensagens estão paradas.",
  no_plan: "Sem plano ativo, as mensagens ficam paradas.",
  individual: "O plano Individual não inclui o WhatsApp oficial.",
};
