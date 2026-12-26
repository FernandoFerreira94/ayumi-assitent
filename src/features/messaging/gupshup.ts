import { errCode, log } from "@/lib/log";
import { gupshupCall, GupshupError } from "./gupshup-api";
import { RATE_LIMIT_CODES, type OfficialTransport } from "./official-port";
import { MessagingOfflineError, MessagingRejectedError, MessagingTransientError } from "./port";

type Config = {
  appId: string;
  /** Token do app (`gupshup-token.ts`); null = não há como falar com a Gupshup. */
  token: () => Promise<string | null>;
  /** Depois de um 401: descarta o token guardado. */
  onUnauthorized: () => Promise<void>;
};

/** Código deles: limite de envio; volta a funcionar sozinho. */
const RATE_LIMIT_CODE = 4001;
/** Código deles: carteira da Bubbly sem saldo. */
const WALLET_LOW_CODE = 1003;

/** Envio pela Partner API da Gupshup, no formato da Cloud API. `fetch` injetável para teste. */
export function gupshupTransport(cfg: Config, fetchImpl: typeof fetch = fetch): OfficialTransport {
  const base = `/partner/app/${encodeURIComponent(cfg.appId)}`;

  async function request<T>(path: string, body: { json?: unknown; multipart?: FormData }): Promise<T | null> {
    const token = await cfg.token();
    if (!token) throw new MessagingOfflineError("no_token");
    try {
      return await gupshupCall<T | null>({ method: "POST", path: `${base}${path}`, token, ...body }, fetchImpl);
    } catch (e) {
      if (!(e instanceof GupshupError)) throw e;
      throw await translate(e);
    }
  }

  async function translate(e: GupshupError): Promise<Error> {
    const { status, code } = e;
    // A carteira é da Bubbly, não do salão: nada saiu, o saldo dele volta e a fila tenta de novo
    if (code === WALLET_LOW_CODE || e.walletLow) {
      log("error", "gupshup_wallet_empty", { appId: cfg.appId });
      return new MessagingTransientError("wallet_empty", true);
    }
    if (status === 401 || status === 403) {
      // Falhar ao descartar não pode esconder o motivo do envio
      if (status === 401) await cfg.onUnauthorized().catch((x) => log("warn", "gupshup_token_drop_failed", errCode(x)));
      return new MessagingOfflineError(String(status));
    }
    // Os códigos de limite da Meta chegam repassados, num 4xx: sem isto o aviso contaria como recusado
    if (status === 429 || code === RATE_LIMIT_CODE || (code !== undefined && RATE_LIMIT_CODES.has(code)))
      return new MessagingTransientError(String(code ?? status), true);
    // Rede, tempo esgotado ou 5xx: pode ter saído
    if (status === 0 || status >= 500) return new MessagingTransientError(e.message);
    // Só o código: official-port reconhece "131047" pela mensagem exata
    return new MessagingRejectedError(String(code ?? status));
  }

  return {
    async post(payload) {
      const reply = await request<{ messages?: { id?: string }[] }>("/v3/message", { json: payload });
      return { id: reply?.messages?.[0]?.id ?? null };
    },
    async uploadJpeg(base64) {
      const form = new FormData();
      form.set("file_type", "image/jpeg");
      form.set("file", new Blob([Buffer.from(base64, "base64")], { type: "image/jpeg" }), "foto.jpg");
      const media = await request<{ mediaId?: string }>("/media", { multipart: form });
      if (!media?.mediaId) throw new MessagingTransientError("media_without_id");
      return media.mediaId;
    },
  };
}
