import { SEND_TIMEOUT_MS } from "./evolution";

// Host único: o token nunca pode ir para outro servidor.
const GUPSHUP_HOST = "partner.gupshup.io";

/**
 * Erro da Partner API. A mensagem só tem método, caminho sem query e códigos: o corpo da resposta ecoa o que enviamos
 * (inclusive telefone), então não entra aqui. `status` 0 = rede ou tempo esgotado.
 */
export class GupshupError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number,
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
  const path = c.path.split("?")[0];
  const label = `${c.method} ${path}`;
  const qs = c.query ? `?${new URLSearchParams(c.query)}` : "";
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
    res = await fetchImpl(`https://${GUPSHUP_HOST}${path}${qs}`, {
      method: c.method,
      headers,
      body,
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch (e) {
    throw new GupshupError(`${label} network:${(e as Error)?.name === "TimeoutError" ? "timeout" : "fetch"}`, 0);
  }
  let reply: unknown = null;
  try {
    reply = await res.json();
  } catch {}
  if (!res.ok) {
    // Só número entra na mensagem: texto da resposta pode trazer dado pessoal
    const r = reply as { code?: unknown; error?: { code?: unknown } } | null;
    const raw = r?.error?.code ?? r?.code;
    const code = typeof raw === "number" ? raw : undefined;
    throw new GupshupError(`${label} ${res.status}${code === undefined ? "" : ` code=${code}`}`, res.status, code);
  }
  return reply as T;
}
