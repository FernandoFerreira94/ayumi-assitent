/** Porta do provedor de pagamento do sinal. Hoje só o Mercado Pago (mercadopago.ts); trocar = novo adaptador. */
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
  /** Conta que recebe (payment_accounts.mp_user_id) */
  collectorId: string;
  method: "pix" | "cartao";
  pixQr?: string;
  pixQrBase64?: string;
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
  payerEmail: string;
};

export interface PaymentGateway {
  authorizeUrl(p: { state: string; codeChallenge: string; redirectUri: string }): string;
  exchangeCode(p: { code: string; codeVerifier: string; redirectUri: string }): Promise<MpTokens>;
  refresh(refreshToken: string): Promise<MpTokens>;
  createPix(accessToken: string, p: PixInput): Promise<MpPayment>;
  createCard(accessToken: string, p: CardInput): Promise<MpPayment>;
  getPayment(accessToken: string, id: string): Promise<MpPayment>;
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
  constructor(public readonly status: number) {
    super(`mercadopago_http_${status}`);
    this.name = "MpApiError";
  }
}
