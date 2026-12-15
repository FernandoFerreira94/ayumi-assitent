// Estrito: "-"*36 passaria num regex frouxo (`[0-9a-f-]{36}`) e o Postgres devolveria 22P02 (500).
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Id vindo do navegador (URL, formulário, cursor) que pode ir a uma coluna uuid sem estourar no banco. */
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);
