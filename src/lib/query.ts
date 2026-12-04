/** `searchParams` de uma página (Next): cada chave pode vir sozinha, repetida ou ausente. */
export type SearchParams = Record<string, string | string[] | undefined>;

/** `path` com a query original. Usado pelas rotas que mudaram de lugar, para o link antigo não perder filtros. */
export function withQuery(path: string, params: SearchParams): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) q.append(key, v);
  }
  const qs = q.toString();
  return qs ? `${path}?${qs}` : path;
}
