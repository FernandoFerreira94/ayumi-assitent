import "server-only";
import { MpApiError, MpAuthError } from "@/features/payments/gateway";
import type { BillingGateway, MpAuthorizedPayment, MpPackPayment, MpPreapproval, PackMethod } from "./gateway";
import type { BillingInterval } from "./plans";
import { getBillingToken, onBillingAuthRefused, type BillingToken } from "./receiver";

const API = "https://api.mercadopago.com";

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

const toCents = (reais: unknown) => Math.round(Number(reais) * 100);
/** O MP aceita o valor em reais; texto com 2 casas evita ruído de ponto flutuante. */
const toAmount = (cents: number) => (Math.round(cents) / 100).toFixed(2);
/** Id do MP (preapproval e authorized_payment): só letras, números e hífen, para nunca montar outro caminho na URL. */
const MP_ID = /^[A-Za-z0-9-]{1,64}$/;
const FREQUENCY: Record<BillingInterval, number> = { month: 1, year: 12 };
/** Meios que o checkout esconde em cada escolha. A documentação do MP não confirma a lista completa de ids. */
const EXCLUDED_TYPES: Record<PackMethod, readonly string[]> = {
  pix: ["credit_card", "debit_card", "prepaid_card", "ticket", "atm"],
  card: ["bank_transfer", "ticket", "atm"],
};

const safeCode = (v: unknown): string | undefined =>
  typeof v === "string" && /^[a-z][a-z0-9_]{2,60}$/.test(v) ? v : undefined;

const toDate = (v: unknown): Date | null => {
  if (typeof v !== "string") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

function preapprovalStatus(v: unknown): MpPreapproval["status"] {
  return v === "authorized" || v === "paused" || v === "cancelled" ? v : "pending";
}

/** Status do pagamento do MP no vocabulário da porta; o que não conhecemos fica pendente. */
function paymentStatus(v: unknown): MpAuthorizedPayment["paymentStatus"] {
  switch (v) {
    case "approved":
    case "authorized":
      return "approved";
    case "rejected":
      return "rejected";
    case "refunded":
      return "refunded";
    case "charged_back":
      return "charged_back";
    case "cancelled":
      return "cancelled";
    default:
      return "pending";
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any -- respostas da API externa são lidas campo a campo */
function readPreapproval(j: any): MpPreapproval {
  const rec = j?.auto_recurring;
  // 12 meses (ou 1 ano) é o plano anual; qualquer outra frequência é tratada como mensal
  const yearly = (rec?.frequency_type === "months" && Number(rec?.frequency) === 12) ||
    (rec?.frequency_type === "years" && Number(rec?.frequency) === 1);
  return {
    id: String(j.id),
    status: preapprovalStatus(j.status),
    externalReference: j.external_reference ? String(j.external_reference) : null,
    amountCents: toCents(rec?.transaction_amount),
    currency: String(rec?.currency_id ?? "BRL"),
    interval: yearly ? "year" : "month",
    nextPaymentAt: toDate(j.next_payment_date),
    startAt: toDate(rec?.start_date),
    ...(j.collector_id != null ? { collectorId: String(j.collector_id) } : {}),
    ...(j.init_point ? { initPoint: String(j.init_point) } : {}),
  };
}

function readAuthorizedPayment(j: any): MpAuthorizedPayment {
  const pay = j?.payment;
  const detail = safeCode(pay?.status_detail);
  return {
    id: String(j.id),
    preapprovalId: String(j.preapproval_id),
    status: String(j.status ?? ""),
    paymentStatus: paymentStatus(pay?.status),
    ...(detail ? { statusDetail: detail } : {}),
    paymentId: pay?.id != null ? String(pay.id) : null,
    amountCents: toCents(j.transaction_amount),
    paidAt: toDate(j.debit_date),
  };
}
function readPayment(j: any): MpPackPayment {
  return {
    id: String(j.id),
    status: paymentStatus(j.status),
    externalReference: j.external_reference ? String(j.external_reference) : null,
    amountCents: toCents(j.transaction_amount),
    currency: String(j.currency_id ?? ""),
    collectorId: j.collector_id != null ? String(j.collector_id) : null,
    approvedAt: toDate(j.date_approved),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

type TokenSource = {
  get: () => Promise<BillingToken | null>;
  /** O MP recusou (401/403) o token que `get` devolveu. */
  refused: (used: BillingToken) => Promise<void>;
};

/** Token da conta conectada em /admin/recebimento; sem ela, `MP_BILLING_ACCESS_TOKEN` (reserva). */
const receiverTokens = (env: Env): TokenSource => ({
  get: () => getBillingToken(env),
  refused: async (used) => {
    if (used.source === "receiver") await onBillingAuthRefused(env);
  },
});

/** Adaptador de assinaturas do Mercado Pago, com o token da própria plataforma. `env`, `fetchImpl` e a fonte do token são injetáveis para teste. */
export function createMercadoPagoBilling(
  env: Env = process.env,
  fetchImpl: Fetch = fetch,
  tokens: TokenSource = receiverTokens(env),
): BillingGateway {
  async function call(path: string, init: { method: string; body?: unknown; idempotency?: string }) {
    const used = await tokens.get();
    if (!used) throw new MpAuthError();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${used.token}`,
    };
    if (init.idempotency) headers["X-Idempotency-Key"] = init.idempotency;
    const res = await fetchImpl(`${API}${path}`, {
      method: init.method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 401 || res.status === 403) {
      await tokens.refused(used).catch(() => {});
      throw new MpAuthError();
    }
    // Sem corpo no erro: pode trazer e-mail ou outro dado pessoal
    if (!res.ok) throw new MpApiError(res.status);
    return res.json();
  }

  const checkId = (id: string) => {
    if (!MP_ID.test(id)) throw new MpApiError(400);
  };

  return {
    async pinToken() {
      const token = tokens.get();
      // A falha na leitura aparece na chamada, como sem o token fixado
      await token.catch(() => {});
      return createMercadoPagoBilling(env, fetchImpl, {
        get: () => token,
        // Sem esperar: o registro pede outra conexão enquanto a transação segura a dela
        refused: async (used) => {
          void tokens.refused(used).catch(() => {});
        },
      });
    },

    async createPreapproval(i) {
      const j = await call("/preapproval", {
        method: "POST",
        // A mesma assinatura repetida (duplo clique, retry) devolve a mesma preapproval
        idempotency: i.subscriptionId,
        body: {
          reason: i.reason,
          external_reference: i.subscriptionId,
          payer_email: i.payerEmail,
          back_url: i.backUrl,
          status: "pending",
          auto_recurring: {
            frequency: FREQUENCY[i.interval],
            frequency_type: "months",
            transaction_amount: toAmount(i.amountCents),
            currency_id: "BRL",
            ...(i.startAt ? { start_date: i.startAt.toISOString() } : {}),
          },
        },
      });
      return { id: String(j.id), initPoint: String(j.init_point) };
    },

    async getPreapproval(id) {
      checkId(id);
      return readPreapproval(await call(`/preapproval/${id}`, { method: "GET" }));
    },

    async getAuthorizedPayment(id) {
      checkId(id);
      return readAuthorizedPayment(await call(`/authorized_payments/${id}`, { method: "GET" }));
    },

    async listAuthorizedPayments(preapprovalId) {
      checkId(preapprovalId);
      const j = await call(`/authorized_payments/search?preapproval_id=${preapprovalId}&limit=15`, { method: "GET" });
      return (j.results as unknown[]).map(readAuthorizedPayment);
    },

    async cancelPreapproval(id) {
      checkId(id);
      await call(`/preapproval/${id}`, { method: "PUT", body: { status: "cancelled" } });
    },

    async pausePreapproval(id) {
      checkId(id);
      await call(`/preapproval/${id}`, { method: "PUT", body: { status: "paused" } });
    },

    async resumePreapproval(id) {
      checkId(id);
      await call(`/preapproval/${id}`, { method: "PUT", body: { status: "authorized" } });
    },

    async createPackCheckout(i) {
      const j = await call("/checkout/preferences", {
        method: "POST",
        idempotency: i.packRowId,
        body: {
          // A preferência exige `unit_price` numérico, ao contrário da preapproval
          items: [{ title: i.title, quantity: 1, currency_id: "BRL", unit_price: Number(toAmount(i.amountCents)) }],
          external_reference: i.packRowId,
          notification_url: i.notificationUrl,
          back_urls: { success: i.returnUrl, pending: i.returnUrl, failure: i.failureUrl },
          auto_return: "approved",
          expires: true,
          expiration_date_to: i.expiresAt.toISOString(),
          payment_methods: {
            excluded_payment_types: EXCLUDED_TYPES[i.method].map((id) => ({ id })),
            installments: 1,
          },
        },
      });
      return { url: String(j.init_point) };
    },

    async getPayment(id) {
      checkId(id);
      return readPayment(await call(`/v1/payments/${id}`, { method: "GET" }));
    },

    async refundPayment(id) {
      checkId(id);
      // Sem corpo = valor inteiro
      await call(`/v1/payments/${id}/refunds`, { method: "POST", idempotency: `refund-${id}` });
    },

    async findPayments(externalReference) {
      const ref = encodeURIComponent(externalReference);
      const j = await call(`/v1/payments/search?external_reference=${ref}&sort=date_created&criteria=desc`, {
        method: "GET",
      });
      return (j.results as unknown[]).map(readPayment);
    },

    async updatePreapprovalAmount(id, amountCents) {
      checkId(id);
      await call(`/preapproval/${id}`, {
        method: "PUT",
        body: { auto_recurring: { transaction_amount: toAmount(amountCents), currency_id: "BRL" } },
      });
    },
  };
}
