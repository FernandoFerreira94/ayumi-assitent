import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { clientFichas, tenants } from "@/db/schema";
import { fichaKindsFor, parseFicha, sameData, type ColorData, type FichaKind, type LashData } from "./rules";

export type FichaVersion = {
  id: string;
  kind: FichaKind;
  data: LashData | ColorData;
  createdAt: Date;
  appointmentId: string | null;
};

export type InsertFichaInput = {
  tenantId: string;
  clientId: string;
  kind: FichaKind;
  data: LashData | ColorData;
  appointmentId: string | null;
  createdBy: string;
};

/** Duplo toque em "Salvar" dentro dessa janela, com o mesmo dado, não vira versão nova. */
const DUPLICATE_WINDOW_SECONDS = 60;

/** Quantas versões o cartão lê por cliente; só as válidas entram na conta. */
const CARD_FETCH_LIMIT = 50;

/**
 * Grava uma versão nova da ficha (o histórico nunca é editado). Se a última do mesmo tipo tem o mesmo
 * dado e foi criada há menos de 60 s, não grava e devolve `duplicate: true` com o id dela.
 */
export async function insertFicha(tx: Tx, input: InsertFichaInput): Promise<{ id: string; duplicate: boolean }> {
  const [latest] = await tx
    .select({
      id: clientFichas.id,
      data: clientFichas.data,
      recent: sql<boolean>`${clientFichas.createdAt} > now() - make_interval(secs => ${DUPLICATE_WINDOW_SECONDS})`,
    })
    .from(clientFichas)
    .where(and(eq(clientFichas.clientId, input.clientId), eq(clientFichas.kind, input.kind)))
    .orderBy(desc(clientFichas.createdAt))
    .limit(1);
  if (latest?.recent && sameData(latest.data, input.data)) return { id: latest.id, duplicate: true };

  const [row] = await tx
    .insert(clientFichas)
    .values({
      tenantId: input.tenantId,
      clientId: input.clientId,
      kind: input.kind,
      data: input.data,
      appointmentId: input.appointmentId,
      createdBy: input.createdBy,
    })
    .returning({ id: clientFichas.id });
  return { id: row.id, duplicate: false };
}

type FichaRow = { id: string; kind: FichaKind; data: unknown; createdAt: Date; appointmentId: string | null };

/** Versão pronta para a tela; null quando o jsonb não bate com o formato do tipo. */
function toVersion(row: FichaRow): FichaVersion | null {
  const data = parseFicha(row.kind, row.data);
  return data ? { id: row.id, kind: row.kind, data, createdAt: row.createdAt, appointmentId: row.appointmentId } : null;
}

/**
 * Dados do cartão da cliente: por tipo, a última versão válida e quantas versões válidas existem.
 * Uma consulta só (as mais novas de todos os tipos pedidos); o agrupamento é feito aqui.
 */
export async function fichaCardData(
  tx: Tx,
  clientId: string,
  kinds: FichaKind[],
): Promise<{ kind: FichaKind; last: FichaVersion | null; count: number }[]> {
  if (kinds.length === 0) return [];
  const rows = await tx
    .select({
      id: clientFichas.id,
      kind: clientFichas.kind,
      data: clientFichas.data,
      createdAt: clientFichas.createdAt,
      appointmentId: clientFichas.appointmentId,
    })
    .from(clientFichas)
    .where(and(eq(clientFichas.clientId, clientId), inArray(clientFichas.kind, kinds)))
    .orderBy(desc(clientFichas.createdAt))
    .limit(CARD_FETCH_LIMIT);

  return kinds.map((kind) => {
    const valid = rows.filter((r) => r.kind === kind).flatMap((r) => toVersion(r) ?? []);
    return { kind, last: valid[0] ?? null, count: valid.length };
  });
}

/** Histórico de um tipo, da mais nova para a mais antiga; versões inválidas ficam de fora. */
export async function listFichaVersions(tx: Tx, clientId: string, kind: FichaKind, limit = 20): Promise<FichaVersion[]> {
  const rows = await tx
    .select({
      id: clientFichas.id,
      kind: clientFichas.kind,
      data: clientFichas.data,
      createdAt: clientFichas.createdAt,
      appointmentId: clientFichas.appointmentId,
    })
    .from(clientFichas)
    .where(and(eq(clientFichas.clientId, clientId), eq(clientFichas.kind, kind)))
    .orderBy(desc(clientFichas.createdAt))
    .limit(limit);
  return rows.flatMap((r) => toVersion(r) ?? []);
}

/** Quais fichas o estúdio da sessão usa, conforme os segmentos (RLS já restringe `tenants` ao estúdio). */
export async function tenantFichaKinds(tx: Tx): Promise<FichaKind[]> {
  const [row] = await tx.select({ segments: tenants.segments }).from(tenants).limit(1);
  return fichaKindsFor(row?.segments ?? []);
}
