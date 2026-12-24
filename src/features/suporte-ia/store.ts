import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { dbTicketPort, linkPhoneTickets } from "@/features/chamados/whatsapp";
import { supportMessaging } from "@/features/support/messaging";
import { errCode, log } from "@/lib/log";
import type { SupportDeps } from "@/features/bolha/handle";
import { anthropicSupportModel, runSupportAgent, type AgentDeps, type RunLog } from "./agent";
import { APP_URL } from "./guia/tipos";
import { identifySender, phoneKey, type SenderLookup, type TenantRef } from "./identify";
import type { AccountSummary, PaymentRow, ToolDeps } from "./tools";
import { randomCode, type CodeStore, type EmailCodeDeps } from "./email-code";
import { sendEmail } from "@/lib/email";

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
  await getDb().transaction(async (tx) => {
    // O código do e-mail valeu para um salão só: trocar de salão derruba a verificação
    await tx.execute(sql`
      update bolha_contacts set tenant_id = ${tenantId},
        verified_email_at = case when tenant_id is not distinct from ${tenantId}::uuid then verified_email_at end
      where phone = ${phone}`);
    if (tenantId) await linkPhoneTickets(tx, phone, tenantId);
  });
}

export async function getContactTenant(phone: string): Promise<string | null> {
  const rows = await getDb().execute<{ tenant_id: string | null }>(
    sql`select tenant_id from bolha_contacts where phone = ${phone}`,
  );
  return rows[0]?.tenant_id ?? null;
}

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

/** Manda texto pelo WhatsApp da Bubbly (número de suporte). Nunca lança. */
async function sendFromBolha(phone: string, text: string): Promise<boolean> {
  try {
    const port = supportMessaging();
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

    sendAppLink: (phone) =>
      sendFromBolha(phone, `Aqui está o link do app da Bubbly: ${APP_URL} 💜\nÉ só abrir no celular e tocar em instalar.`),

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

/** Códigos de vínculo em `support_email_codes` (só o hash). Chave = `phoneKey` do número. */
export function dbCodeStore(): CodeStore {
  return {
    async get(key) {
      const [r] = await getDb().execute<{ email: string; code_hash: string; expires_at: Date; attempts: number }>(
        sql`select email, code_hash, expires_at, attempts from support_email_codes where phone = ${key}`,
      );
      return r ? { email: r.email, codeHash: r.code_hash, expiresAt: new Date(r.expires_at), attempts: r.attempts } : null;
    },
    async put(key, row) {
      await getDb().execute(sql`
        insert into support_email_codes (phone, email, code_hash, expires_at, attempts, created_at)
        values (${key}, ${row.email}, ${row.codeHash}, ${row.expiresAt.toISOString()}::timestamptz, ${row.attempts}, now())
        on conflict (phone) do update set email = excluded.email, code_hash = excluded.code_hash,
          expires_at = excluded.expires_at, attempts = excluded.attempts, created_at = now()`);
    },
    async addAttempt(key) {
      const [r] = await getDb().execute<{ attempts: number }>(
        sql`update support_email_codes set attempts = attempts + 1 where phone = ${key} returning attempts`,
      );
      return r?.attempts ?? 0;
    },
    async remove(key) {
      await getDb().execute(sql`delete from support_email_codes where phone = ${key}`);
    },
  };
}

/** Estúdio do dono com esse e-mail de login. Mais de um estúdio: o mais antigo (o agente pergunta se precisar). */
export async function findTenantByOwnerEmail(email: string): Promise<string | null> {
  const [r] = await getDb().execute<{ tenant_id: string }>(sql`
    select m.tenant_id from memberships m
    join "user" u on u.id = m.user_id
    join tenants t on t.id = m.tenant_id
    where m.role = 'owner' and lower(u.email) = ${email.trim().toLowerCase()}
    order by t.created_at limit 1`);
  return r?.tenant_id ?? null;
}

/** Vincula o número ao estúdio confirmado. Cria o contato se a conversa ainda não o gravou. */
export async function linkContactByEmail(phone: string, tenantId: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    await tx.execute(sql`
      insert into bolha_contacts (phone, tenant_id, verified_email_at) values (${phone}, ${tenantId}, now())
      on conflict (phone) do update set tenant_id = excluded.tenant_id, verified_email_at = excluded.verified_email_at`);
    await linkPhoneTickets(tx, phone, tenantId);
  });
}

function linkCodeEmail(code: string) {
  const text = `Seu código para vincular este WhatsApp à sua conta Bubbly é ${code}.\nEle vale por 10 minutos. Se não foi você que pediu, pode ignorar este e-mail.`;
  const html = `<p>Seu código para vincular este WhatsApp à sua conta Bubbly é:</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p><p>Ele vale por 10 minutos. Se não foi você que pediu, pode ignorar este e-mail.</p>`;
  return { subject: `Seu código Bubbly: ${code}`, text, html };
}

export function dbEmailCodeDeps(now = () => new Date()): EmailCodeDeps {
  return {
    findTenantByEmail: findTenantByOwnerEmail,
    sendEmail: (to, code) => sendEmail({ to, ...linkCodeEmail(code) }),
    linkContact: linkContactByEmail,
    codes: dbCodeStore(),
    now,
    random: randomCode,
  };
}

/** Estúdio salvo no contato e se o vínculo veio do código no e-mail. Contato novo = nada salvo. */
export async function getContactLink(phone: string): Promise<{ tenantId: string | null; verified: boolean }> {
  const [r] = await getDb().execute<{ tenant_id: string | null; verified_email_at: Date | null }>(
    sql`select tenant_id, verified_email_at from bolha_contacts where phone = ${phone}`,
  );
  return { tenantId: r?.tenant_id ?? null, verified: !!r?.verified_email_at };
}

/** Uma linha por resposta do agente: tokens, custo e latência, sem o texto da conversa. */
export async function logSupportRun(r: RunLog): Promise<void> {
  await getDb().execute(sql`
    insert into support_ai_runs
      (phone, tenant_id, output, tools, input_tokens, output_tokens, cache_read_tokens, cost_micros, latency_ms, prompt_version)
    values (${r.phone}, ${r.tenantId}, ${r.output}, array[${sql.join(r.tools.map((t) => sql`${t}`), sql`, `)}]::text[], ${r.inputTokens}, ${r.outputTokens},
      ${r.cacheReadTokens}, ${r.costMicros}, ${r.latencyMs}, ${r.promptVersion})`);
}

/** Peças reais da IA de suporte para a rota da Bolha. */
export function dbSupportDeps(now = () => new Date()): SupportDeps {
  const lookup = dbSenderLookup();
  const tickets = dbTicketPort();
  const deps: AgentDeps = {
    callModel: anthropicSupportModel(),
    tools: dbToolDeps(now),
    emailCode: dbEmailCodeDeps(now),
    setContactTenant,
    updateTicket: async (ctx, number, action, message) => {
      const result = await tickets.update(ctx.phone, number, action, message, now());
      return { ok: result === "ok", data: result === "ok" ? "registrado" : result };
    },
    logRun: logSupportRun,
    now,
  };
  return {
    identify: (phone) => identifySender(phone, lookup),
    contact: getContactLink,
    run: (input) => runSupportAgent(input, deps),
  };
}
