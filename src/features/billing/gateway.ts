import type { BillingInterval } from "./plans";

/** Erros compartilhados com o gateway de sinal: 401/403 = MpAuthError, demais = MpApiError (sem corpo). */
export { MpApiError, MpAuthError } from "@/features/payments/gateway";

/** Assinatura recorrente (preapproval) lida na API do Mercado Pago. */
export type MpPreapproval = {
  id: string;
  status: "pending" | "authorized" | "paused" | "cancelled";
  /** = id da nossa linha em billing_subscriptions */
  externalReference: string | null;
  amountCents: number;
  currency: string;
  interval: BillingInterval;
  nextPaymentAt: Date | null;
  /** Início das cobranças (auto_recurring.start_date) */
  startAt?: Date | null;
  /** Conta que recebe (collector_id); o webhook confere com MP_BILLING_COLLECTOR_ID quando definido */
  collectorId?: string;
  initPoint?: string;
};

/** Uma cobrança do ciclo (authorized_payment) com o resultado do pagamento. */
export type MpAuthorizedPayment = {
  id: string;
  preapprovalId: string;
  /** Status da cobrança no MP (scheduled, processed, recycling, cancelled) */
  status: string;
  paymentStatus: "approved" | "pending" | "rejected" | "refunded" | "charged_back" | "cancelled";
  /** Só código, sem texto livre */
  statusDetail?: string;
  paymentId: string | null;
  amountCents: number;
  paidAt: Date | null;
};

export type PackMethod = "pix" | "card";

/** Pagamento único (pacote de mensagens) lido na API do Mercado Pago. */
export type MpPackPayment = {
  id: string;
  status: MpAuthorizedPayment["paymentStatus"];
  /** = id da nossa linha em billing_message_packs */
  externalReference: string | null;
  amountCents: number;
  currency: string;
  collectorId: string | null;
  approvedAt: Date | null;
};

/** Porta da cobrança de assinatura da própria plataforma (hoje só Mercado Pago; trocar = novo adaptador). */
export interface BillingGateway {
  createPreapproval(i: {
    subscriptionId: string;
    reason: string;
    payerEmail: string;
    amountCents: number;
    interval: BillingInterval;
    backUrl: string;
    startAt?: Date;
  }): Promise<{ id: string; initPoint: string }>;
  getPreapproval(id: string): Promise<MpPreapproval>;
  getAuthorizedPayment(id: string): Promise<MpAuthorizedPayment>;
  /** Cobranças de uma assinatura, para quando o aviso se perde. */
  listAuthorizedPayments(preapprovalId: string): Promise<MpAuthorizedPayment[]>;
  cancelPreapproval(id: string): Promise<void>;
  /** Muda o valor das próximas cobranças da assinatura (vale na hora). */
  updatePreapprovalAmount(id: string, amountCents: number): Promise<void>;
  /** Pausa a cobrança (cortesia por período). */
  pausePreapproval(id: string): Promise<void>;
  /** Retoma a cobrança pausada (fim da cortesia). */
  resumePreapproval(id: string): Promise<void>;
  /** O mesmo gateway com o token já lido. */
  pinToken?(): Promise<BillingGateway>;
  /** Checkout Pro de um pacote; `packRowId` é a referência externa e a chave de idempotência. */
  createPackCheckout(i: {
    packRowId: string;
    title: string;
    amountCents: number;
    method: PackMethod;
    returnUrl: string;
    failureUrl: string;
    notificationUrl: string;
    expiresAt: Date;
  }): Promise<{ url: string }>;
  getPayment(id: string): Promise<MpPackPayment>;
  /** Devolve o pagamento inteiro. Repetir com o mesmo id não devolve duas vezes. */
  refundPayment(id: string): Promise<void>;
  /** Pagamentos de uma referência externa, do mais novo para o mais antigo. */
  findPayments(externalReference: string): Promise<MpPackPayment[]>;
}

/**
 * Chame antes de abrir uma transação que fale com o MP: sem isso cada chamada lê o token por uma segunda
 * conexão enquanto a transação segura a primeira, e o pool (10) pode travar.
 */
export const forTransaction = async (gw: BillingGateway): Promise<BillingGateway> => (gw.pinToken ? gw.pinToken() : gw);
