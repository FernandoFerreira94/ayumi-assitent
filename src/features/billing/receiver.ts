import "server-only";
import { and, eq, inArray, isNotNull, max, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { billingPayments, billingReceiver, billingSubscriptions } from "@/db/schema";
import { readToken, writeToken } from "@/features/google/token-crypto";
import { MpAuthError, type MpTokens, type PaymentGateway } from "@/features/payments/gateway";
import { createMercadoPago } from "@/features/payments/mercadopago";
import type { PushPayload } from "@/features/push/port";
import { errCode, log } from "@/lib/log";

/**
 * Conta do Mercado Pago que recebe as assinaturas do Bubbly. Com uma conta conectada em /admin/recebimento vale o
 * token dela (renovado antes de vencer); sem conta conectada vale `MP_BILLING_ACCESS_TOKEN`, como sempre foi.
 * Quem fala com o MP pede o token aqui (`mercadopago-billing.ts`); nada mais lê a variável.
 */

type Env = Record<string, string | undefined>;

/** O acesso do Mercado Pago dura 180 dias; renovar com 30 dias de sobra dá uma renovação a cada ~5 meses. */
const RENEW_BEFORE_MS = 30 * 86_400_000;

export const RECEIVER_AUTH_REFUSED = "auth_refused";

export type ReceiverRow = {
  mpUserId: string;
  displayName: string | null;
  /** Últimos 4 dígitos do id da conta, o que a tela mostra (`…4821`). */
  accountHint: string;
  /** Cifrados com `writeToken`. */
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date;
  liveMode: boolean;
  connectedAt: Date;
  lastError: string | null;
  lastErrorAt: Date | null;
};

export interface ReceiverStore {
  get(): Promise<ReceiverRow | null>;
  /** Grava (ou troca) a única linha. */
  save(row: ReceiverRow): Promise<void>;
  markError(code: string, at: Date): Promise<void>;
  /** Assinaturas no cartão que nasceram na conta atual: o MP não as move para outra conta. */
  countCardSubscriptions(): Promise<number>;
}

export type ReceiverDeps = {
  store: ReceiverStore;
  env: Env;
  /** Troca o refresh_token por tokens novos (aplicação "Bubbly Assinaturas"). */
  refresh: (refreshToken: string) => Promise<MpTokens>;
  /** Avisa o admin (push e ntfy). Nunca deve lançar. */
  notify: (payload: PushPayload) => Promise<void>;
  now?: () => Date;
  /** Uma renovação por vez (o refresh_token do MP é de uso único). Sem isto, roda direto. */
  lock?: <T>(fn: () => Promise<T>) => Promise<T>;
};

export type BillingToken = { token: string; source: "receiver" | "env" };

const envToken = (env: Env): BillingToken | null =>
  env.MP_BILLING_ACCESS_TOKEN ? { token: env.MP_BILLING_ACCESS_TOKEN, source: "env" } : null;

export function receiverRefusedAlert(): PushPayload {
  return {
    title: "Bubbly Admin · atenção",
    body: "O Mercado Pago recusou o acesso da conta que recebe as assinaturas. Conecte de novo no painel.",
    url: "/admin/recebimento",
    tag: "admin-receiver-refused",
  };
}

/** Marca o acesso como recusado e avisa o admin uma vez só (enquanto o erro estiver marcado não repete). */
async function refuse(d: ReceiverDeps, row: ReceiverRow): Promise<void> {
  const now = (d.now ?? (() => new Date()))();
  const first = row.lastError === null;
  await d.store.markError(RECEIVER_AUTH_REFUSED, now);
  if (first) await d.notify(receiverRefusedAlert()).catch(() => {});
}

/**
 * Token para falar com o MP em nome da Bubbly. Com conta conectada nunca cai na variável: se o acesso foi
 * recusado, devolve null (novas assinaturas e Pix param até reconectar; as que existem seguem cobrando no MP).
 */
export async function resolveBillingToken(d: ReceiverDeps): Promise<BillingToken | null> {
  const row = await d.store.get();
  if (!row) return envToken(d.env);
  if (row.lastError) return null;
  const now = (d.now ?? (() => new Date()))();
  if (row.expiresAt.getTime() - now.getTime() >= RENEW_BEFORE_MS) {
    const token = await readToken(row.accessToken);
    return token ? { token, source: "receiver" } : null;
  }
  const run = d.lock ?? (<T>(fn: () => Promise<T>) => fn());
  return run(async () => {
    // Quem esperou a vez já encontra a renovação feita por outro
    const cur = (await d.store.get()) ?? row;
    if (cur.lastError) return null;
    if (cur.expiresAt.getTime() - now.getTime() >= RENEW_BEFORE_MS) {
      const token = await readToken(cur.accessToken);
      return token ? { token, source: "receiver" as const } : null;
    }
    try {
      const refresh = await readToken(cur.refreshToken);
      if (!refresh) throw new MpAuthError("sem refresh_token");
      const t = await d.refresh(refresh);
      await d.store.save({
        ...cur,
        accessToken: await writeToken(t.accessToken),
        refreshToken: t.refreshToken ? await writeToken(t.refreshToken) : cur.refreshToken,
        expiresAt: t.expiresAt,
        liveMode: t.liveMode,
      });
      return { token: t.accessToken, source: "receiver" as const };
    } catch (e) {
      if (!(e instanceof MpAuthError)) throw e;
      await refuse(d, cur);
      return null;
    }
  });
}

/** O MP devolveu 401/403 com o token da conta conectada: grava `last_error`, avisa o admin. Sem conta conectada, nada. */
export async function reportReceiverRefusal(d: ReceiverDeps): Promise<void> {
  const row = await d.store.get();
  if (row) await refuse(d, row);
}

export type SaveResult =
  | { ok: true; kind: "connected" | "changed" }
  | { ok: false; code: "BILLING_RECEIVER_LOCKED"; cards: number };

/**
 * Grava a conta que voltou do OAuth. Trocar para outra conta é recusado enquanto houver assinatura no cartão
 * (cada uma pertence à conta em que nasceu). Reconectar a mesma conta (acesso recusado) sempre vale.
 * Sem linha ainda, a conta "atual" é a da variável; só dá para comparar se `MP_BILLING_COLLECTOR_ID` existir.
 */
export async function saveReceiver(
  d: ReceiverDeps,
  t: MpTokens,
  profile: { name: string | null },
): Promise<SaveResult> {
  const now = (d.now ?? (() => new Date()))();
  const cur = await d.store.get();
  const sameAccount = cur ? cur.mpUserId === t.userId : d.env.MP_BILLING_COLLECTOR_ID?.trim() === t.userId;
  if (!sameAccount) {
    const cards = await d.store.countCardSubscriptions();
    if (cards > 0) return { ok: false, code: "BILLING_RECEIVER_LOCKED", cards };
  }
  await d.store.save({
    mpUserId: t.userId,
    displayName: profile.name,
    accountHint: t.userId.slice(-4),
    accessToken: await writeToken(t.accessToken),
    refreshToken: t.refreshToken ? await writeToken(t.refreshToken) : null,
    expiresAt: t.expiresAt,
    liveMode: t.liveMode,
    connectedAt: cur && cur.mpUserId === t.userId ? cur.connectedAt : now,
    lastError: null,
    lastErrorAt: null,
  });
  return { ok: true, kind: cur && cur.mpUserId !== t.userId ? "changed" : "connected" };
}

// ---- Banco ----

type Db = ReturnType<typeof getDb>;

const undefinedTable = (e: unknown) =>
  [e, (e as { cause?: unknown })?.cause].some((x) => (x as { code?: string } | undefined)?.code === "42P01");

/** Store no Postgres. Tabela ainda não criada (código no ar antes da migration) = sem conta conectada. */
export function drizzleReceiverStore(db: Db = getDb()): ReceiverStore {
  return {
    async get() {
      try {
        const [r] = await db.select().from(billingReceiver);
        if (!r) return null;
        return {
          mpUserId: r.mpUserId,
          displayName: r.displayName,
          accountHint: r.accountHint,
          accessToken: r.accessToken,
          refreshToken: r.refreshToken,
          expiresAt: r.expiresAt,
          liveMode: r.liveMode,
          connectedAt: r.connectedAt,
          lastError: r.lastError,
          lastErrorAt: r.lastErrorAt,
        };
      } catch (e) {
        if (undefinedTable(e)) return null;
        throw e;
      }
    },
    async save(row) {
      const values = { ...row, id: true as const, updatedAt: new Date() };
      await db.insert(billingReceiver).values(values).onConflictDoUpdate({ target: billingReceiver.id, set: values });
    },
    async markError(code, at) {
      await db.update(billingReceiver).set({ lastError: code, lastErrorAt: at, updatedAt: at });
    },
    async countCardSubscriptions() {
      const [r] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(billingSubscriptions)
        .where(
          and(
            eq(billingSubscriptions.paymentMethod, "card"),
            isNotNull(billingSubscriptions.mpPreapprovalId),
            inArray(billingSubscriptions.status, ["active", "past_due", "pending"]),
          ),
        );
      return r?.n ?? 0;
    },
  };
}

/** Gateway OAuth da aplicação "Bubbly Assinaturas" (não é a do sinal dos salões: outro client_id e secret). */
export function billingOAuthGateway(env: Env = process.env): PaymentGateway {
  return createMercadoPago(fetch, {
    ...env,
    MP_CLIENT_ID: env.MP_BILLING_CLIENT_ID,
    MP_CLIENT_SECRET: env.MP_BILLING_CLIENT_SECRET,
  });
}

export const billingOAuthEnabled = (env: Env = process.env) =>
  Boolean(env.MP_BILLING_CLIENT_ID && env.MP_BILLING_CLIENT_SECRET);

async function defaultNotify(payload: PushPayload): Promise<void> {
  try {
    const [{ pushFromEnv }, { notifyAdmins }, { sendNtfy }] = await Promise.all([
      import("@/features/push/webpush"),
      import("@/features/admin/alerts"),
      import("@/features/admin/ntfy"),
    ]);
    const push = pushFromEnv();
    await Promise.allSettled([push ? notifyAdmins(push, payload) : null, sendNtfy(payload)]);
  } catch (e) {
    log("warn", "receiver_notify_failed", errCode(e));
  }
}

/** Dependências de produção. */
export function receiverDeps(env: Env = process.env): ReceiverDeps {
  const db = getDb();
  return {
    store: drizzleReceiverStore(db),
    env,
    refresh: (rt) => billingOAuthGateway(env).refresh(rt),
    notify: defaultNotify,
    // Trava de sessão do Postgres: a renovação de uma instância espera a da outra (web e worker)
    lock: (fn) =>
      db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('billing_receiver_refresh'))`);
        return fn();
      }),
  };
}

/** Token de cobrança para o adaptador do MP. */
export const getBillingToken = (env: Env = process.env) => resolveBillingToken(receiverDeps(env));
/** O MP recusou o token em uso: só importa se era o da conta conectada. */
export const onBillingAuthRefused = (env: Env = process.env) => reportReceiverRefusal(receiverDeps(env));

/**
 * Conta que deve aparecer como recebedora nos avisos do MP: a conectada em /admin/recebimento; sem ela,
 * `MP_BILLING_COLLECTOR_ID` (ausente = não confere).
 */
export async function billingCollectorId(env: Env = process.env): Promise<string | null> {
  const row = await drizzleReceiverStore().get();
  return row?.mpUserId ?? (env.MP_BILLING_COLLECTOR_ID?.trim() || null);
}

/** Nome da conta no MP (apelido), só para a tela. Falha = sem nome; nunca bloqueia a conexão. */
export async function fetchMpAccountName(accessToken: string, fetchFn: typeof fetch = fetch): Promise<string | null> {
  try {
    const res = await fetchFn("https://api.mercadopago.com/users/me", {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { nickname?: unknown; first_name?: unknown };
    const name = typeof j.nickname === "string" && j.nickname ? j.nickname : typeof j.first_name === "string" ? j.first_name : null;
    return name ? name.slice(0, 80) : null;
  } catch {
    return null;
  }
}

export type ReceiverView = {
  status: "env" | "connected" | "refused";
  displayName: string | null;
  hint: string | null;
  connectedAt: Date | null;
  cards: number;
  pix: number;
  lastPaymentAt: Date | null;
  expiresAt: Date | null;
};

/** O que a tela Recebimento mostra (sem token). */
export async function loadReceiverView(store: ReceiverStore = drizzleReceiverStore(), db: Db = getDb()): Promise<ReceiverView> {
  const row = await store.get();
  const [subs] = await db
    .select({
      cards: sql<number>`count(*) filter (where ${billingSubscriptions.paymentMethod} = 'card' and ${billingSubscriptions.mpPreapprovalId} is not null)::int`,
      pix: sql<number>`count(*) filter (where ${billingSubscriptions.paymentMethod} = 'pix')::int`,
    })
    .from(billingSubscriptions)
    .where(inArray(billingSubscriptions.status, ["active", "past_due", "pending"]));
  const [pay] = await db
    .select({ at: max(billingPayments.paidAt) })
    .from(billingPayments)
    .where(eq(billingPayments.status, "approved"));
  return {
    status: !row ? "env" : row.lastError ? "refused" : "connected",
    displayName: row?.displayName ?? null,
    hint: row?.accountHint ?? null,
    connectedAt: row?.connectedAt ?? null,
    cards: subs?.cards ?? 0,
    pix: subs?.pix ?? 0,
    lastPaymentAt: pay?.at ?? null,
    expiresAt: row?.expiresAt ?? null,
  };
}
