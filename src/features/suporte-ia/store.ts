import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { messagingForInstance } from "@/features/messaging/evolution";
import { sendAppLink } from "@/features/bolha/app-link";
import { errCode, log } from "@/lib/log";
import { phoneKey, type SenderLookup, type TenantRef } from "./identify";
import { searchArticles } from "./articles";
import type { AccountSummary, PaymentRow, ToolDeps } from "./tools";

type Row = { id: string; name: string; phone: string | null };

/** Pré-filtra no banco pelos 8 últimos dígitos e confirma a chave completa (com DDD) aqui. */
function matching(rows: Row[], phone: string): TenantRef[] {
  const key = phoneKey(phone);
  const seen = new Set<string>();
  const out: TenantRef[] = [];
  for (const r of rows) {
    if (!r.phone || phoneKey(r.phone) !== key || seen.has(r.id)) continue;
    seen.add(r.id);
    out.push({ id: r.id, name: r.name });
  }
  return out;
}

const last8 = (phone: string) => phoneKey(phone).slice(-8);

/**
 * Telefone do dono = `tenants.business_phone` (comercial) ou `memberships.phone_e164` com role 'owner'
 * (o pessoal, do primeiro acesso). Da profissional = `professionals.phone_e164` ou a membership 'professional'.
 * Estúdio fechado ou só leitura continua aparecendo: a pessoa ainda pode pedir ajuda.
 */
export function dbSenderLookup(): SenderLookup {
  return {
    async owners(phone) {
      const tail = last8(phone);
      if (tail.length < 8) return [];
      const rows = await getDb().execute<Row>(sql`
        select id, name, business_phone as phone from tenants
        where right(regexp_replace(coalesce(business_phone, ''), '\D', '', 'g'), 8) = ${tail}
        union all
        select t.id, t.name, m.phone_e164 from memberships m join tenants t on t.id = m.tenant_id
        where m.role = 'owner'
          and right(regexp_replace(coalesce(m.phone_e164, ''), '\D', '', 'g'), 8) = ${tail}
        order by name`);
      return matching(rows, phone);
    },
    async staff(phone) {
      const tail = last8(phone);
      if (tail.length < 8) return [];
      const rows = await getDb().execute<Row>(sql`
        select t.id, t.name, p.phone_e164 as phone
        from professionals p join tenants t on t.id = p.tenant_id
        where right(regexp_replace(coalesce(p.phone_e164, ''), '\D', '', 'g'), 8) = ${tail}
        union all
        select t.id, t.name, m.phone_e164 from memberships m join tenants t on t.id = m.tenant_id
        where m.role = 'professional'
          and right(regexp_replace(coalesce(m.phone_e164, ''), '\D', '', 'g'), 8) = ${tail}
        order by name`);
      return matching(rows, phone);
    },
  };
}

/** Estúdio escolhido para a conversa (quando o número tem mais de um); null limpa. */
export async function setContactTenant(phone: string, tenantId: string | null): Promise<void> {
  await getDb().execute(sql`update bolha_contacts set tenant_id = ${tenantId} where phone = ${phone}`);
}

export async function getContactTenant(phone: string): Promise<string | null> {
  const rows = await getDb().execute<{ tenant_id: string | null }>(
    sql`select tenant_id from bolha_contacts where phone = ${phone}`,
  );
  return rows[0]?.tenant_id ?? null;
}

const APP_URL = "https://app.bubbly.app.br";
const DAY_MS = 86_400_000;

const SUB_STATUS: Record<string, AccountSummary["status"]> = {
  active: "ativa",
  past_due: "atrasada",
  canceled: "cancelada",
  expired: "cancelada",
};
const PAY_STATUS: Record<string, PaymentRow["status"]> = {
  approved: "pago",
  pending: "pendente",
  rejected: "recusado",
  cancelled: "recusado",
  refunded: "estornado",
  charged_back: "estornado",
};

/** Manda texto pelo WhatsApp da Bubbly (BOLHA_INSTANCE). Nunca lança. */
async function sendFromBolha(phone: string, text: string, env = process.env): Promise<boolean> {
  if (!env.BOLHA_INSTANCE) return false;
  try {
    const port = messagingForInstance(env.BOLHA_INSTANCE, env);
    if (!port) return false;
    await port.sendText(phone, text);
    return true;
  } catch (e) {
    log("error", "suporte_ia.send_failed", errCode(e));
    return false;
  }
}

/**
 * Dependências reais das ferramentas. Assinatura vigente = a mais nova que nenhuma outra substitui (`replaces_id`).
 * Link de senha: o mesmo "esqueci a senha" da tela de login (`auth.api.requestPasswordReset` → /redefinir-senha).
 * Link de conectar: a tela `src/app/(app)/ajustes/whatsapp`.
 */
export function dbToolDeps(now = () => new Date()): ToolDeps {
  return {
    search: (q, audience) => searchArticles(q, audience),

    async account(tenantId) {
      const [t] = await getDb().execute<{
        trial_ends_at: Date | null;
        whatsapp_instance: string | null;
        whatsapp_provider: string;
        meta: boolean;
        staff: number;
      }>(sql`
        select t.trial_ends_at, t.whatsapp_instance, t.whatsapp_provider,
          exists (select 1 from whatsapp_meta_accounts w where w.tenant_id = t.id) as meta,
          (select count(*)::int from professionals p where p.tenant_id = t.id and p.active) as staff
        from tenants t where t.id = ${tenantId}`);
      const [sub] = await getDb().execute<{
        plan_id: string;
        status: string;
        amount_cents: number;
        next_payment_at: Date | null;
      }>(sql`
        select s.plan_id, s.status, s.amount_cents, s.next_payment_at from billing_subscriptions s
        where s.tenant_id = ${tenantId}
          and not exists (select 1 from billing_subscriptions n where n.replaces_id = s.id)
        order by s.created_at desc limit 1`);
      const trialEnd = t?.trial_ends_at ? new Date(t.trial_ends_at) : null;
      const inTrial = !!trialEnd && trialEnd.getTime() > now().getTime();
      const status: AccountSummary["status"] = sub && SUB_STATUS[sub.status] ? SUB_STATUS[sub.status] : inTrial ? "teste" : "cancelada";
      return {
        plan: sub?.plan_id ?? "teste",
        status,
        trialDaysLeft: status === "teste" && trialEnd ? Math.ceil((trialEnd.getTime() - now().getTime()) / DAY_MS) : null,
        nextPayment:
          sub?.next_payment_at && status !== "cancelada"
            ? { date: new Date(sub.next_payment_at).toISOString().slice(0, 10), amountCents: sub.amount_cents }
            : null,
        whatsappConnected: t ? (t.whatsapp_provider === "meta" ? t.meta : !!t.whatsapp_instance) : false,
        staffCount: t?.staff ?? 0,
      };
    },

    async payments(tenantId) {
      const rows = await getDb().execute<{ at: Date; amount_cents: number; status: string; payment_method: string }>(sql`
        select coalesce(paid_at, created_at) as at, amount_cents, status, payment_method from billing_payments
        where tenant_id = ${tenantId} order by coalesce(paid_at, created_at) desc limit 3`);
      return rows.map((r) => ({
        date: new Date(r.at).toISOString().slice(0, 10),
        amountCents: r.amount_cents,
        status: PAY_STATUS[r.status] ?? "pendente",
        method: r.payment_method === "pix" ? "pix" : "cartao",
      }));
    },

    sendAppLink: (phone) => sendAppLink(phone, ""),

    async sendPasswordReset(tenantId) {
      const [u] = await getDb().execute<{ email: string }>(sql`
        select u.email from memberships m join "user" u on u.id = m.user_id
        where m.tenant_id = ${tenantId} and m.role = 'owner' order by u."createdAt" limit 1`);
      if (!u) return false;
      try {
        const { auth } = await import("@/lib/auth");
        await auth.api.requestPasswordReset({ body: { email: u.email, redirectTo: "/redefinir-senha" } });
        return true;
      } catch (e) {
        log("error", "suporte_ia.reset_failed", errCode(e));
        return false;
      }
    },

    sendConnectLink: (_tenantId, phone) =>
      sendFromBolha(
        phone,
        `Para conectar o WhatsApp do estúdio, abra no celular onde está o app: ${APP_URL}/ajustes/whatsapp 📲\nDepois é só seguir os passos da tela.`,
      ),
  };
}
