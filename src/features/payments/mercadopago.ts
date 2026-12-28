import "server-only";
import { createHash } from "node:crypto";
import {
  MpApiError,
  MpAuthError,
  type CardInput,
  type MpPayment,
  type MpTokens,
  type PaymentGateway,
  type PixInput,
  type ProviderStatus,
} from "./gateway";

const API = "https://api.mercadopago.com";
const AUTH = "https://auth.mercadopago.com/authorization";
const DAY_MS = 86_400_000;

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

const toCents = (reais: unknown) => Math.round(Number(reais) * 100);
/** A API de Orders recebe valores como texto com 2 casas ("30.00"). */
const toAmount = (cents: number) => (Math.round(cents) / 100).toFixed(2);
/** Id de order do Mercado Pago (ORD01...): só letras e números, para nunca montar outro caminho na URL. */
const ORDER_ID = /^[A-Za-z0-9]{1,64}$/;

/** Status da order (API de Orders) no vocabulário da porta. */
function orderStatus(status: string, detail: string): ProviderStatus {
  switch (status) {
    case "processed":
      // Estorno parcial: o dinheiro do sinal ficou em parte; quem decide é o estabelecimento no painel
      return detail === "accredited" || detail === "partially_refunded" ? "approved" : "in_process";
    case "refunded":
      return "refunded";
    case "charged_back":
      return "charged_back";
    case "canceled":
      return "cancelled";
    case "failed":
      return "rejected";
    default:
      // created, processing, action_required (Pix esperando a transferência)
      return "pending";
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any -- respostas da API externa são lidas campo a campo */
function readOrder(j: any): MpPayment {
  const pay = j?.transactions?.payments?.[0];
  const pm = pay?.payment_method;
  const status = orderStatus(String(j.status ?? ""), String(j.status_detail ?? ""));
  return {
    id: String(j.id),
    status,
    // Aprovado: vale o que entrou de fato; antes disso, o valor pedido
    amountCents: toCents(status === "approved" ? (j.total_paid_amount ?? j.total_amount) : j.total_amount),
    currency: String(j.currency_id ?? (j.country_code === "BRA" || !j.country_code ? "BRL" : j.country_code)),
    externalReference: j.external_reference ? String(j.external_reference) : null,
    method: pm?.id === "pix" ? "pix" : "cartao",
    ...(pm?.qr_code ? { pixQr: String(pm.qr_code) } : {}),
    ...(pm?.qr_code_base64 ? { pixQrBase64: String(pm.qr_code_base64) } : {}),
    ...(safeCode(pay?.status_detail ?? j.status_detail)
      ? { statusDetail: safeCode(pay?.status_detail ?? j.status_detail) }
      : {}),
  };
}

/** Só códigos (letras e _), para nunca carregar texto livre da API (pode ter dado pessoal). */
const safeCode = (v: unknown): string | undefined =>
  typeof v === "string" && /^[a-z][a-z0-9_]{2,60}$/.test(v) ? v : undefined;

/** Motivo de uma resposta de erro (cartão recusado vem como 4xx com o detalhe em errors[].details). */
function errorDetail(j: any): string | undefined {
  const errs = Array.isArray(j?.errors) ? j.errors : [];
  for (const e of errs) {
    for (const d of Array.isArray(e?.details) ? e.details : []) if (safeCode(d)) return safeCode(d);
    if (safeCode(e?.code)) return safeCode(e.code);
  }
  const pay = j?.data?.transactions?.payments?.[0] ?? j?.transactions?.payments?.[0];
  return safeCode(pay?.status_detail) ?? safeCode(j?.status_detail) ?? safeCode(j?.cause?.[0]?.code);
}

function readTokens(j: any, now: Date): MpTokens {
  const secs = Number(j.expires_in);
  return {
    accessToken: String(j.access_token),
    refreshToken: j.refresh_token ? String(j.refresh_token) : null,
    publicKey: j.public_key ? String(j.public_key) : null,
    userId: String(j.user_id),
    liveMode: j.live_mode === true,
    expiresAt: new Date(now.getTime() + (Number.isFinite(secs) && secs > 0 ? secs * 1000 : 180 * DAY_MS)),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Adaptador Mercado Pago. `fetchFn` e `env` injetáveis para teste. */
export function createMercadoPago(
  fetchFn: Fetch = fetch,
  env: Env = process.env,
  clock = () => new Date(),
): PaymentGateway {
  const clientId = () => env.MP_CLIENT_ID ?? "";
  const clientSecret = () => env.MP_CLIENT_SECRET ?? "";
  const sandbox = () => env.MP_SANDBOX === "true";

  async function call(path: string, init: { method: string; token?: string; body?: unknown; idempotency?: string }) {
    const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
    if (init.token) headers.Authorization = `Bearer ${init.token}`;
    if (init.idempotency) headers["X-Idempotency-Key"] = init.idempotency;
    const res = await fetchFn(`${API}${path}`, {
      method: init.method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 401 || res.status === 403) throw new MpAuthError();
    if (!res.ok) throw new MpApiError(res.status, errorDetail(await res.json().catch(() => null)));
    return res.json();
  }

  const oauth = (body: Record<string, string>) =>
    call("/oauth/token", {
      method: "POST",
      body: {
        client_id: clientId(),
        client_secret: clientSecret(),
        ...body,
        ...(sandbox() ? { test_token: "true" } : {}),
      },
    }).then((j) => readTokens(j, clock()));

  return {
    authorizeUrl({ state, codeChallenge, redirectUri }) {
      const q = new URLSearchParams({
        client_id: clientId(),
        response_type: "code",
        platform_id: "mp",
        state,
        redirect_uri: redirectUri,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
      });
      return `${AUTH}?${q}`;
    },
    exchangeCode: ({ code, codeVerifier, redirectUri }) =>
      oauth({ grant_type: "authorization_code", code, code_verifier: codeVerifier, redirect_uri: redirectUri }),
    refresh: (refreshToken) => oauth({ grant_type: "refresh_token", refresh_token: refreshToken }),

    async createPix(token, p: PixInput) {
      // Validade do Pix: duração ISO 8601, mínimo 30 min e máximo 30 dias (regra do Mercado Pago)
      const minutes = Math.min(
        30 * 24 * 60,
        Math.max(30, Math.ceil((p.expiresAt.getTime() - clock().getTime()) / 60_000)),
      );
      const j = await call("/v1/orders", {
        method: "POST",
        token,
        // Mesma chave só para o mesmo pedido (e-mail e validade): o Mercado Pago recusa a chave reusada com outro corpo
        idempotency: `${p.chargeId}:pix:${createHash("sha256").update(p.payerEmail.toLowerCase()).digest("hex").slice(0, 10)}:${minutes}`,
        body: {
          type: "online",
          processing_mode: "automatic",
          total_amount: toAmount(p.amountCents),
          external_reference: p.chargeId,
          description: p.description,
          payer: { email: p.payerEmail },
          transactions: {
            payments: [
              {
                amount: toAmount(p.amountCents),
                payment_method: { id: "pix", type: "bank_transfer" },
                expiration_time: `PT${minutes}M`,
              },
            ],
          },
        },
      });
      return readOrder(j);
    },

    async createCard(token, p: CardInput) {
      const j = await call("/v1/orders", {
        method: "POST",
        token,
        idempotency: `${p.chargeId}:card:${p.cardToken.slice(0, 12)}`,
        body: {
          type: "online",
          processing_mode: "automatic",
          total_amount: toAmount(p.amountCents),
          external_reference: p.chargeId,
          description: p.description,
          payer: { email: p.payerEmail },
          transactions: {
            payments: [
              {
                amount: toAmount(p.amountCents),
                payment_method: {
                  id: p.paymentMethodId,
                  type: p.paymentType ?? "credit_card",
                  token: p.cardToken,
                  installments: 1,
                },
              },
            ],
          },
        },
      });
      return readOrder(j);
    },

    async getPayment(token, id) {
      if (!ORDER_ID.test(id)) throw new MpApiError(400);
      return readOrder(await call(`/v1/orders/${id}`, { method: "GET", token }));
    },

    async cancelOrder(token, id) {
      if (!ORDER_ID.test(id)) throw new MpApiError(400);
      return readOrder(await call(`/v1/orders/${id}/cancel`, { method: "POST", token, idempotency: `${id}:cancel` }));
    },
  };
}
