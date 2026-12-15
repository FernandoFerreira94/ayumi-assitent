/** Filtros da lista de Clientes no desktop. Puro, para teste. */
import type { ProInfo, Serve } from "./serves";

export const CLIENT_FILTERS = {
  sumidas: "Sumidos",
  fieis: "Mais fiéis",
  novas: "Novos",
} as const;
export type ClientFilter = keyof typeof CLIENT_FILTERS;
export const isClientFilter = (v: unknown): v is ClientFilter => typeof v === "string" && v in CLIENT_FILTERS;

/** Sem vir há pelo menos isto (e sem horário marcado) = sumida. */
export const GONE_DAYS = 60;
/** Cadastrada há no máximo isto = nova. */
export const NEW_DAYS = 30;
/** "Mais fiéis" mostra até este tanto, quem mais veio primeiro. */
export const LOYAL_TOP = 20;

export type Stats = { visits: number; lastVisit: Date | null; spentCents: number; hasNext: boolean };
type Row = { id: string; createdAt: Date };

const DAY = 86_400_000;
export const daysSince = (d: Date, now: Date) => Math.floor((now.getTime() - d.getTime()) / DAY);

export function applyClientFilter<T extends Row>(rows: T[], stats: Map<string, Stats>, f: ClientFilter, now: Date): T[] {
  const st = (id: string) => stats.get(id);
  if (f === "sumidas")
    return rows
      .filter((r) => {
        const s = st(r.id);
        return !!s?.lastVisit && !s.hasNext && daysSince(s.lastVisit, now) >= GONE_DAYS;
      })
      .sort((a, b) => st(a.id)!.lastVisit!.getTime() - st(b.id)!.lastVisit!.getTime());
  if (f === "novas")
    return rows
      .filter((r) => daysSince(r.createdAt, now) <= NEW_DAYS)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return rows
    .filter((r) => (st(r.id)?.visits ?? 0) > 0)
    .sort((a, b) => (st(b.id)!.visits - st(a.id)!.visits) || st(b.id)!.spentCents - st(a.id)!.spentCents)
    .slice(0, LOYAL_TOP);
}

/** `?p=`: "sem" ou o id de uma profissional ativa do salão; qualquer outra coisa é ignorada. */
export const parseProFilter = (raw: unknown, pros: ProInfo[]): string | null =>
  raw === "sem" || pros.some((p) => p.active && p.id === raw) ? (raw as string) : null;

/** `p`: id da profissional, ou "sem" para quem ainda não tem ninguém. */
export const applyProFilter = <T extends { id: string }>(rows: T[], serves: Map<string, Serve[]>, p: string): T[] =>
  rows.filter((r) => {
    const list = serves.get(r.id) ?? [];
    return p === "sem" ? list.length === 0 : list.some((s) => s.professionalId === p);
  });

/** Endereço da lista mantendo os dois filtros. */
export function clientsHref(f: ClientFilter | null, p: string | null): string {
  const query = new URLSearchParams({ ...(f ? { f } : {}), ...(p ? { p } : {}) }).toString();
  return query ? `/clientes?${query}` : "/clientes";
}

/** "8 visitas · última há 45 dias" para a linha da cliente no desktop. */
export function statsLine(s: Stats | undefined, now: Date): string {
  if (!s || s.visits === 0) return s?.hasNext ? "Primeira visita marcada" : "Ainda não veio";
  const n = s.visits === 1 ? "1 visita" : `${s.visits} visitas`;
  const d = s.lastVisit ? daysSince(s.lastVisit, now) : null;
  const last = d === null ? "" : d === 0 ? " · veio hoje" : d === 1 ? " · última ontem" : ` · última há ${d} dias`;
  return n + last;
}

/**
 * Texto de Clientes sem ninguém (sem busca nem filtro). A profissional que vê só as clientes dela acabou de entrar:
 * recebe o convite para agendar a primeira (decisão b da prancha do segmento 1).
 */
export function emptyClientsCopy(scoped: boolean): { title: string; description: string; book: boolean } {
  return scoped
    ? {
        title: "Nenhum cliente seu ainda",
        description: "Os clientes que você atender ou cadastrar aparecem aqui. Agende o primeiro.",
        book: true,
      }
    : { title: "Nenhum cliente ainda", description: "Cadastre o primeiro cliente para começar a agendar.", book: false };
}
