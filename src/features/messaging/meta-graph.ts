import { SEND_TIMEOUT_MS } from "./evolution";

const GRAPH_HOST = "graph.facebook.com";

/**
 * Erro da Graph API. A mensagem só tem método, caminho sem query e códigos: a query pode levar `client_secret` ou
 * `code`, e o corpo da resposta pode ecoar o que enviamos, então nenhum dos dois entra aqui.
 */
export class MetaGraphError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number,
    readonly subcode?: number,
  ) {
    super(message);
    this.name = "MetaGraphError";
  }
}

type GraphCall = {
  graphVersion: string;
  token?: string;
  method: "GET" | "POST" | "DELETE";
  path: string;
  query?: Record<string, string>;
  body?: unknown;
};

/** Uma chamada à Graph API. `fetch` injetável; o token vai só no cabeçalho. */
export async function graphCall<T>(p: GraphCall, fetchImpl: typeof fetch = fetch): Promise<T> {
  const path = p.path.split("?")[0];
  const label = `${p.method} ${path}`;
  const qs = p.query ? `?${new URLSearchParams(p.query)}` : "";
  let res: Response;
  try {
    res = await fetchImpl(`https://${GRAPH_HOST}/${p.graphVersion}${path}${qs}`, {
      method: p.method,
      headers: {
        ...(p.token ? { Authorization: `Bearer ${p.token}` } : {}),
        ...(p.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: p.body === undefined ? undefined : JSON.stringify(p.body),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch (e) {
    throw new MetaGraphError(`${label} network:${(e as Error)?.name === "TimeoutError" ? "timeout" : "fetch"}`, 0);
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {}
  if (!res.ok) {
    const err = (json as { error?: { code?: number; error_subcode?: number } } | null)?.error;
    const parts = [`${label} ${res.status}`];
    if (err?.code !== undefined) parts.push(`code=${err.code}`);
    if (err?.error_subcode !== undefined) parts.push(`subcode=${err.error_subcode}`);
    throw new MetaGraphError(parts.join(" "), res.status, err?.code, err?.error_subcode);
  }
  return json as T;
}

/**
 * Converte o `paging.next` devolvido pela Meta em caminho + query para `graphCall`, ou `null` se o endereço não for
 * da Graph API: seguir uma URL qualquer mandaria o token do salão para outro servidor.
 */
export function graphNext(next: string, graphVersion: string): { path: string; query: Record<string, string> } | null {
  let u: URL;
  try {
    u = new URL(next);
  } catch {
    return null;
  }
  const prefix = `/${graphVersion}`;
  if (u.protocol !== "https:" || u.hostname !== GRAPH_HOST || u.port || !u.pathname.startsWith(`${prefix}/`)) return null;
  const query: Record<string, string> = {};
  u.searchParams.forEach((v, k) => {
    // o token é reenviado no cabeçalho, nunca pela query
    if (k !== "access_token") query[k] = v;
  });
  return { path: u.pathname.slice(prefix.length), query };
}
