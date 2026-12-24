import "server-only";
import { eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { tenants, whatsappMetaAccounts, whatsappMetaTemplates } from "@/db/schema";
import { getPlan } from "@/features/billing/plans";
import { liveSubscription, loadSubscriptions } from "@/features/billing/view";
import { paidByBubbly, type WaTenant } from "@/features/messaging/provider";
import { IN_REVIEW } from "@/features/messaging/meta-events";
import type { TemplateKey } from "@/features/messaging/notice";
import { isSendable, TEMPLATES, UTILITY_KEYS } from "@/features/messaging/templates";

type Env = Record<string, string | undefined>;

const paysWithBalance = (provider: string | undefined) => !!provider && paidByBubbly(provider as WaTenant["provider"]);

/**
 * O salão fala pelo WhatsApp oficial: já migrou (Meta ou Gupshup) ou tem assinatura Empresa vigente.
 * O da Gupshup vale mesmo sem a chave da Meta, para a tela nunca oferecer o QR code a ele.
 */
export async function usesOfficialWhatsApp(tenantId: string, env: Env = process.env): Promise<boolean> {
  const [t] = await getDb().select({ provider: tenants.whatsappProvider }).from(tenants).where(eq(tenants.id, tenantId));
  if (paysWithBalance(t?.provider)) return true;
  if (env.WHATSAPP_META_ENABLED !== "1") return false;
  if (t?.provider === "meta") return true;
  const sub = liveSubscription(await withTenant(tenantId, (tx) => loadSubscriptions(tx, tenantId)));
  return !!sub && getPlan(sub.planId)?.kind === "empresa";
}

type NoticeState = "ok" | "pending" | "rejected";

export type OfficialView = {
  /** A Bubbly paga o envio: a tela mostra o saldo de mensagens */
  paidByBubbly: boolean;
  status: "off" | "connected" | "down";
  phone: string | null;
  name: string | null;
  approved: number;
  total: number;
  pending: boolean;
  quality: "Boa" | "Atenção" | "Ruim" | null;
  downReason: "inactive" | "removed" | null;
  notices: { key: TemplateKey; label: string; state: NoticeState }[];
  /** O que o navegador precisa para abrir a janela da Meta; null se o servidor não está configurado ou se a Bubbly paga o envio. */
  signup: { appId: string; configId: string; solutionId: string | null; graphVersion: string } | null;
};

const QUALITY: Record<string, OfficialView["quality"]> = { GREEN: "Boa", YELLOW: "Atenção", RED: "Ruim" };

function signupConfig(env: Env): OfficialView["signup"] {
  const { META_APP_ID: appId, META_ES_CONFIG_ID: configId, META_GRAPH_VERSION: graphVersion } = env;
  if (!appId || !configId || !graphVersion) return null;
  return { appId, configId, solutionId: env.META_ES_SOLUTION_ID || null, graphVersion };
}

/** Só do banco: a tela nunca espera a Meta (o webhook e o worker mantêm o estado). */
export async function loadOfficialView(tenantId: string, env: Env = process.env): Promise<OfficialView> {
  const [tenant] = await getDb()
    .select({ birthday: tenants.birthdayAutoSend, provider: tenants.whatsappProvider })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  const { account, rows } = await withTenant(tenantId, async (tx) => ({
    account: (await tx.select().from(whatsappMetaAccounts).where(eq(whatsappMetaAccounts.tenantId, tenantId)))[0],
    rows: await tx.select().from(whatsappMetaTemplates).where(eq(whatsappMetaTemplates.tenantId, tenantId)),
  }));
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const state = (key: TemplateKey): NoticeState => {
    const row = byKey.get(key);
    if (isSendable(key, row)) return "ok";
    return !row || IN_REVIEW.has(row.status) ? "pending" : "rejected";
  };
  const keys: TemplateKey[] = tenant?.birthday ? [...UTILITY_KEYS, "aniversario"] : UTILITY_KEYS;
  const notices = keys.map((key) => ({ key, label: TEMPLATES[key].label, state: state(key) }));
  const utility = notices.filter((n) => n.key !== "aniversario");
  const down = !!account?.disconnectedAt;
  const paid = paysWithBalance(tenant?.provider);
  return {
    paidByBubbly: paid,
    status: !account ? "off" : down ? "down" : "connected",
    phone: account?.displayPhone ?? null,
    name: account?.verifiedName ?? null,
    approved: utility.filter((n) => n.state === "ok").length,
    total: UTILITY_KEYS.length,
    pending: utility.some((n) => n.state === "pending"),
    quality: QUALITY[account?.quality ?? ""] ?? null,
    downReason: !down ? null : account?.disconnectReason === "PRIMARY_INACTIVITY" ? "inactive" : "removed",
    notices,
    // Conectar pela Meta trocaria o provedor, e o saldo comprado deixaria de valer
    signup: paid ? null : signupConfig(env),
  };
}
