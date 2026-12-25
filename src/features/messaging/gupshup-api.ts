import { SEND_TIMEOUT_MS } from "./evolution";

// Host único: o token nunca pode ir para outro servidor.
export const GUPSHUP_HOST = "partner.gupshup.io";

/**
 * Erro da Partner API. A mensagem só tem método, caminho sem query e códigos: o corpo da resposta ecoa o que enviamos
 * (inclusive telefone), então não entra aqui. `status` 0 = rede ou tempo esgotado.
 */
export class GupshupError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number,
    /** A resposta falava em saldo da carteira. Só o sim ou não: o texto nunca é guardado. */
    readonly walletLow = false,
  ) {
    super(message);
    this.name = "GupshupError";
  }
}

type Call = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  /** Vai como está no `Authorization`: o token do app é puro, o geral leva `Bearer` de quem chama. */
  token: string;
  query?: Record<string, string>;
  /** No máximo um entre `form`, `json` e `multipart`. */
  form?: Record<string, string>;
  json?: unknown;
  multipart?: FormData;
};

/** Uma chamada à Partner API. `fetch` injetável. */
export async function gupshupCall<T>(c: Call, fetchImpl: typeof fetch = fetch): Promise<T> {
  const label = `${c.method} ${c.path.split("?")[0]}`; // a query segue na URL, mas não na mensagem de erro
  const qs = c.query ? `${c.path.includes("?") ? "&" : "?"}${new URLSearchParams(c.query)}` : "";
  const headers: Record<string, string> = { Authorization: c.token };
  let body: string | FormData | undefined = c.multipart; // no multipart o fetch põe o Content-Type com o boundary
  if (c.form) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(c.form).toString();
  } else if (c.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(c.json);
  }
  let res: Response;
  try {
    res = await fetchImpl(`https://${GUPSHUP_HOST}${c.path}${qs}`, {
      method: c.method,
      headers,
      body,
      // Um 307/308 reenviaria telefone e texto a outro host: redirecionar vira falha de rede
      redirect: "error",
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch (e) {
    throw new GupshupError(`${label} network:${(e as Error)?.name === "TimeoutError" ? "timeout" : "fetch"}`, 0);
  }
  let reply: unknown = null;
  try {
    reply = await res.json();
  } catch {}
  const r = reply as ErrorReply | null;
  // Eles também recusam com 2xx e `status: "error"` (a carteira vazia só tem o código no corpo)
  if (!res.ok || r?.status === "error") {
    // Só número entra na mensagem: texto da resposta pode trazer dado pessoal
    const code = toCode(r?.error?.code ?? r?.code);
    const text = [r?.message, r?.error, r?.error?.message].filter((v) => typeof v === "string").join(" ");
    throw new GupshupError(
      `${label} ${res.status}${code === undefined ? "" : ` code=${code}`}`,
      res.status,
      code,
      /wallet balance/i.test(text),
    );
  }
  return reply as T;
}

type ErrorReply = { status?: unknown; code?: unknown; message?: unknown; error?: { code?: unknown; message?: unknown } };

/** O código vem como número ou como texto numérico. */
function toCode(raw: unknown): number | undefined {
  if (typeof raw === "number") return raw;
  return typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : undefined;
}
