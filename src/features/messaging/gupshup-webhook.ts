import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { tenants, whatsappGupshupAccounts, whatsappGupshupIds } from "@/db/schema";
import { readToken } from "@/features/google/token-crypto";

/** Cabeçalhos que a inscrição do webhook manda a Gupshup repetir em cada evento. */
export const SALON_HEADER = "x-bubbly-salon"; // tenant_id
export const SECRET_HEADER = "x-bubbly-secret"; // segredo do salão

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Tempo constante também com tamanhos diferentes: compara os resumos. */
const same = (a: string, b: string) =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/**
 * Confere o segredo antes de o corpo ser lido. Conta desconectada ou salão que trocou de provedor vale: entrega atrasada
 * ainda acerta o saldo (`provider` diz à rota se o que chega deve ser tratado).
 */
export async function authGupshup(headers: Headers): Promise<{ tenantId: string; appId: string; provider: string } | null> {
  const tenantId = headers.get(SALON_HEADER) ?? "";
  const given = headers.get(SECRET_HEADER) ?? "";
  const [account] = UUID.test(tenantId)
    ? await withTenant(tenantId, (tx) =>
        tx
          .select({
            appId: whatsappGupshupAccounts.appId,
            webhookSecret: whatsappGupshupAccounts.webhookSecret,
            provider: tenants.whatsappProvider,
          })
          .from(whatsappGupshupAccounts)
          .innerJoin(tenants, eq(tenants.id, whatsappGupshupAccounts.tenantId))
          .where(eq(whatsappGupshupAccounts.tenantId, tenantId)),
      )
    : [];
  const secret = account ? await readToken(account.webhookSecret).catch(() => null) : null;
  // Compara mesmo sem segredo: a resposta não conta qual conferência falhou
  const match = same(given, secret ?? "");
  return account && secret && match ? { tenantId, appId: account.appId, provider: account.provider } : null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export type IdPair = { wamid: string; gsId: string };

/** Pares wamid/gs_id que vierem em `statuses`. */
export function idPairs(body: unknown): IdPair[] {
  return arr(obj(body)?.entry)
    .flatMap((entry) => arr(obj(entry)?.changes))
    .flatMap((change) => arr(obj(obj(change)?.value)?.statuses))
    .flatMap((raw) => {
      const wamid = str(obj(raw)?.id);
      const gsId = str(obj(raw)?.gs_id);
      return wamid && gsId && wamid !== gsId ? [{ wamid, gsId }] : [];
    });
}

/** Aviso repetido não muda o que já foi gravado. */
export async function saveIdPairs(tenantId: string, pairs: IdPair[]): Promise<void> {
  if (!pairs.length) return;
  await withTenant(tenantId, (tx) =>
    tx
      .insert(whatsappGupshupIds)
      .values(pairs.map((p) => ({ tenantId, ...p })))
      .onConflictDoNothing(),
  );
}

/** O id que gravamos no envio (`gs_id`) da mensagem que a cliente citou; null = sem tradução. */
export async function gsIdOf(tenantId: string, wamid: string): Promise<string | null> {
  const [row] = await withTenant(tenantId, (tx) =>
    tx
      .select({ gsId: whatsappGupshupIds.gsId })
      .from(whatsappGupshupIds)
      .where(and(eq(whatsappGupshupIds.tenantId, tenantId), eq(whatsappGupshupIds.wamid, wamid))),
  );
  return row?.gsId ?? null;
}

/** A conta da Meta (WABA) do salão: evento de conta só vale para ela. */
export async function wabaIdOf(tenantId: string): Promise<string | null> {
  const [row] = await withTenant(tenantId, (tx) =>
    tx
      .select({ wabaId: whatsappGupshupAccounts.wabaId })
      .from(whatsappGupshupAccounts)
      .where(eq(whatsappGupshupAccounts.tenantId, tenantId)),
  );
  return row?.wabaId ?? null;
}
