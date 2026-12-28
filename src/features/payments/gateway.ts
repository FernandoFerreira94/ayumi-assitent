/** Porta do provedor de pagamento do sinal. Hoje só o Mercado Pago, API de Orders (mercadopago.ts); trocar = novo adaptador. `MpPayment.id` = id da order. */
export type ProviderStatus =
  | "pending"
  | "approved"
  | "authorized"
  | "in_process"
  | "in_mediation"
  | "rejected"
  | "cancelled"
  | "refunded"
  | "charged_back";

export type MpPayment = {
  id: string;
  status: ProviderStatus;
  amountCents: number;
  currency: string;
  /** = id da nossa cobrança (payments_online.id) */
  externalReference: string | null;
  /**
   * Conta que recebe, quando a API informa. A order é sempre lida com o token do próprio estabelecimento, então
   * ela já é dele; se vier um recebedor diferente, o pagamento é ignorado.
   */
  collectorId?: string;
  method: "pix" | "cartao";
  pixQr?: string;
  pixQrBase64?: string;
  /** Motivo do Mercado Pago (ex.: cc_rejected_insufficient_amount), só código, sem dado pessoal */
  statusDetail?: string;
};

export type MpTokens = {
  accessToken: string;
  refreshToken: string | null;
  publicKey: string | null;
  userId: string;
  liveMode: boolean;
  expiresAt: Date;
};

export type PixInput = {
  chargeId: string;
  amountCents: number;
  description: string;
  payerEmail: string;
  expiresAt: Date;
};
export type CardInput = {
  chargeId: string;
  amountCents: number;
  description: string;
  cardToken: string;
  paymentMethodId: string;
  /** Tipo informado pelo Brick; padrão crédito */
  paymentType?: "credit_card" | "debit_card";
  payerEmail: string;
};

export interface PaymentGateway {
  authorizeUrl(p: { state: string; codeChallenge: string; redirectUri: string }): string;
  exchangeCode(p: { code: string; codeVerifier: string; redirectUri: string }): Promise<MpTokens>;
  refresh(refreshToken: string): Promise<MpTokens>;
  createPix(accessToken: string, p: PixInput): Promise<MpPayment>;
  createCard(accessToken: string, p: CardInput): Promise<MpPayment>;
  getPayment(accessToken: string, id: string): Promise<MpPayment>;
  /** Só order ainda não paga (`created` ou `action_required`); paga responde 409 */
  cancelOrder(accessToken: string, id: string): Promise<MpPayment>;
}

/** 401/403 da API: token vencido ou revogado pelo estabelecimento. */
export class MpAuthError extends Error {
  constructor(message = "mercadopago_auth") {
    super(message);
    this.name = "MpAuthError";
  }
}

/** Outra falha da API (4xx/5xx), só com o status, sem corpo (pode ter dado pessoal). */
export class MpApiError extends Error {
  constructor(
    public readonly status: number,
    /** Código do motivo que a API mandou (ex.: insufficient_amount), quando houver; nunca o corpo inteiro */
    public readonly detail?: string,
  ) {
    super(`mercadopago_http_${status}`);
    this.name = "MpApiError";
  }
}
