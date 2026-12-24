// Conferências do salão de um chamado, sem IA. Roda no servidor como dono do banco, então toda consulta leva o
// `tenant_id` explícito; só `otherSalons` olha os demais e devolve um número. Nunca sai nome, telefone ou texto
// das clientes do salão.
import "server-only";
import { sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { hasCalendarScope } from "@/features/google/scope";
import type { WaState } from "@/features/messaging/evolution-admin";
import { adminForTenant, isWhatsAppConnected, loadWaTenant } from "@/features/messaging/provider";
import type { FailReason, SendKind } from "@/features/messaging/send-failures";
import { phoneKey } from "@/features/suporte-ia/identify";
import { dbToolDeps } from "@/features/suporte-ia/store";
import type { AccountSummary } from "@/features/suporte-ia/tools";
import { formatBRL, formatTime } from "@/lib/dates";
import { errCode, log } from "@/lib/log";
import type { TicketFacts } from "./rules";

/** Conferência que falhou é `{ ok: false }`: "não consegui conferir", nunca "está tudo certo". */
export type Check<T> = ({ ok: true } & T) | { ok: false };

type AccountCheck = AccountSummary & { readOnly: boolean; closed: boolean };
type NotOwner = { ok: true; skipped: "nao_e_a_dona" };

export type Findings = {
  whatsapp: Check<{ state: "conectado" | "conectando" | "desconectado" | "nunca_conectado" }>;
  reminders: Check<{ first: boolean; hours: number; secondHours: number | null; bookingNotice: boolean }>;
  messages48h: Check<{ sent: number; delivered: number; failed: number }>;
  failures: Check<{
    recordingSince: string;
    items: { kind: SendKind; reason: FailReason; count: number; lastAt: string }[];
  }>;
  resendable: Check<{ count: number }>;
  /** `of` = de quem é a agenda; `lastSyncAt` e `error` são do salão inteiro. */
  google: Check<{
    of: "quem_abriu" | "principal";
    connected: boolean;
    lastSyncAt: string | null;
    error: "reconnect" | "failed" | null;
  }>;
  account: Check<AccountCheck> | NotOwner;
  otherSalons: Check<{ failing24h: number }>;
};

export type FindingsDeps = {
  waState(tenantId: string): Promise<WaState>;
  account(tenantId: string): Promise<AccountSummary>;
};

export function dbFindingsDeps(): FindingsDeps {
  return {
    async waState(tenantId) {
      const wa = await loadWaTenant(getDb(), tenantId);
      if (!wa) throw new Error("tenant_not_found");
      // Gupshup ainda não tem como ser consultado: melhor não conferir do que dizer "nunca conectado"
      if (wa.provider === "gupshup") throw new Error("wa_state_unsupported");
      if (!isWhatsAppConnected(wa)) return "none";
      const admin = adminForTenant(wa);
      if (!admin) throw new Error("wa_admin_unavailable");
      const state = await admin.state();
      // Já foi conectado (há instância ou conta): se o provedor não a conhece, caiu
      return state === "none" ? "close" : state;
    },
    account: (tenantId) => dbToolDeps().account(tenantId),
  };
}

const HOUR_MS = 3_600_000;
const CHECK_TIMEOUT_MS = 5_000;
/** Teto do reenvio por vez. */
const RESEND_MAX = 10;

const at = (d: Date) => sql`${d.toISOString()}::timestamptz`;
const iso = (v: Date | string) => new Date(v).toISOString();

/** Cada conferência falha sozinha, com teto de tempo. */
async function guard<T>(ticket: number, run: () => Promise<T>): Promise<Check<T>> {
  let timer: NodeJS.Timeout | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("timeout")), CHECK_TIMEOUT_MS);
    });
    return { ok: true, ...(await Promise.race([run(), timeout])) };
  } catch (e) {
    log("warn", "ticket_finding_failed", { ticket, ...errCode(e) });
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A dona é quem abriu no app com o login `owner`. Sem `opened_by` (WhatsApp): o telefone do chamado é o do login
 * de uma `owner`, ou o contato desse telefone confirmou por código o e-mail de uma `owner` deste salão.
 * O telefone comercial (`business_phone`) nunca conta: pode ser o da recepção. Usado de novo na aprovação.
 */
export async function isProvenOwner(tenantId: string, t: Pick<TicketFacts, "openedBy" | "phone">): Promise<boolean> {
  if (t.openedBy) {
    const rows = await getDb().execute(sql`
      select 1 from memberships where user_id = ${t.openedBy} and tenant_id = ${tenantId} and role = 'owner'`);
    return rows.length > 0;
  }
  if (!t.phone) return false;
  const key = phoneKey(t.phone);
  const rows = await getDb().execute<{ phone: string }>(sql`
    select phone_e164 as phone from memberships
    where tenant_id = ${tenantId} and role = 'owner' and phone_e164 is not null
    union all
    select phone from bolha_contacts
    where tenant_id = ${tenantId} and verified_email_at is not null and right(phone, 8) = ${key.slice(-8)}`);
  return rows.some((r) => phoneKey(r.phone) === key);
}

async function reminderCheck(tenantId: string) {
  const [r] = await getDb().execute<{
    first_reminder: boolean;
    reminder_hours: number;
    second_reminder_hours: number | null;
    booking_notice: boolean;
  }>(sql`
    select first_reminder, reminder_hours, second_reminder_hours, booking_notice
    from tenants where id = ${tenantId}`);
  if (!r) throw new Error("tenant_not_found");
  return {
    first: r.first_reminder,
    hours: r.reminder_hours,
    secondHours: r.second_reminder_hours,
    bookingNotice: r.booking_notice,
  };
}

async function messageCheck(tenantId: string, now: Date) {
  // `sent` = o que saiu: a falha e o que o WhatsApp ainda não confirmou (`pending`) não contam
  const [r] = await getDb().execute<{ sent: number; delivered: number; failed: number }>(sql`
    select count(*) filter (where delivery is null or delivery not in ('failed', 'pending'))::int as sent,
      count(*) filter (where delivery in ('delivered', 'read'))::int as delivered,
      count(*) filter (where delivery = 'failed')::int as failed
    from messages
    where tenant_id = ${tenantId} and direction = 'out' and created_at >= ${at(new Date(now.getTime() - 48 * HOUR_MS))}`);
  return { sent: r!.sent, delivered: r!.delivered, failed: r!.failed };
}

/** Só a falha que ainda vale: o que saiu depois não conta, a não ser número recusado, que não tenta de novo. */
async function failureCheck(tenantId: string, now: Date) {
  const rows = await getDb().execute<{ kind: SendKind; reason: FailReason; count: number; last_at: Date | string }>(sql`
    select f.kind, f.reason, count(*)::int as count, max(f.last_at) as last_at
    from message_send_failures f
    join appointments a on a.id = f.appointment_id and a.tenant_id = f.tenant_id
    where f.tenant_id = ${tenantId} and f.last_at >= ${at(new Date(now.getTime() - 48 * HOUR_MS))}
      and case f.kind
        when 'booking' then a.booking_sent_at is null
        when 'reminder' then a.reminder_sent_at is null or f.reason = 'rejected'
        else a.nudge_sent_at is null or f.reason = 'rejected'
      end
    group by f.kind, f.reason
    order by max(f.last_at) desc, f.kind, f.reason`);
  const [since] = await getDb().execute<{ since: Date | string | null }>(sql`
    select coalesce(
      (select failures_since from platform_support_contact limit 1),
      (select min(first_at) from message_send_failures)) as since`);
  return {
    recordingSince: iso(since?.since ?? now),
    items: rows.map((r) => ({ kind: r.kind, reason: r.reason, count: r.count, lastAt: iso(r.last_at) })),
  };
}

/** Ids de horários que o reenvio aceita agora. Usado de novo na aprovação. */
export async function resendableBookings(tx: Pick<Tx, "execute">, tenantId: string, now: Date): Promise<string[]> {
  const rows = await tx.execute<{ id: string }>(sql`
    select a.id
    from message_send_failures f
    join appointments a on a.id = f.appointment_id and a.tenant_id = f.tenant_id
    join clients c on c.id = a.client_id and c.tenant_id = a.tenant_id
    join tenants t on t.id = a.tenant_id
    where f.tenant_id = ${tenantId} and f.kind = 'booking' and f.reason in ('offline', 'transient', 'quota')
      and a.starts_at > ${at(now)} and a.status in ('pending_confirmation', 'confirmed')
      and a.booking_sent_at is null and a.reminder_sent_at is null
      and c.phone_e164 is not null and c.opted_out_at is null
      and t.booking_notice and t.read_only_since is null and t.closed_at is null
    order by a.starts_at, a.id
    limit ${RESEND_MAX}`);
  return rows.map((r) => r.id);
}

/**
 * Agenda da profissional ligada a quem abriu; sem `opened_by`, a da profissional padrão. A conta é escolhida como
 * em `google/server.ts`. A última leitura e o erro são uma linha só por salão (`tenants.google_*`).
 */
async function googleCheck(tenantId: string, openedBy: string | null) {
  const of: "quem_abriu" | "principal" = openedBy ? "quem_abriu" : "principal";
  const professional = openedBy
    ? sql`(select coalesce(professional_id, case when role = 'owner' then first_professional_of(tenant_id) end)
           from memberships where user_id = ${openedBy} and tenant_id = ${tenantId})`
    : sql`first_professional_of(${tenantId}::uuid)`;
  const [account] = await getDb().execute<{ scope: string | null; has_token: boolean }>(sql`
    select a.scope, coalesce(a."refreshToken", a."accessToken") is not null as has_token
    from account a join memberships m on m.user_id = a."userId"
    where a."providerId" = 'google' and m.tenant_id = ${tenantId} and (
      m.professional_id = ${professional}
      or (m.professional_id is null and m.role = 'owner' and ${professional} = first_professional_of(m.tenant_id))
    )
    order by (m.professional_id is not null) desc
    limit 1`);
  if (!account?.has_token || !hasCalendarScope(account.scope))
    return { of, connected: false, lastSyncAt: null, error: null };
  const [t] = await getDb().execute<{ synced: Date | string | null; error: "reconnect" | "failed" | null }>(sql`
    select google_synced_at as synced, google_sync_error as error from tenants where id = ${tenantId}`);
  return { of, connected: true, lastSyncAt: t?.synced ? iso(t.synced) : null, error: t?.error ?? null };
}

async function accountCheck(tenantId: string, deps: FindingsDeps): Promise<AccountCheck> {
  const summary = await deps.account(tenantId);
  const [t] = await getDb().execute<{ read_only: boolean; closed: boolean }>(sql`
    select read_only_since is not null as read_only, closed_at is not null as closed
    from tenants where id = ${tenantId}`);
  if (!t) throw new Error("tenant_not_found");
  return { ...summary, readOnly: t.read_only, closed: t.closed };
}

async function otherSalonsCheck(tenantId: string, now: Date) {
  const [r] = await getDb().execute<{ n: number }>(sql`
    select count(distinct tenant_id)::int as n from message_send_failures
    where tenant_id <> ${tenantId} and reason in ('offline', 'transient')
      and last_at >= ${at(new Date(now.getTime() - 24 * HOUR_MS))}`);
  return { failing24h: r!.n };
}

/** `null` = chamado sem salão. Cada conferência falha sozinha, com teto de 5 s. */
export async function collectFindings(
  t: TicketFacts,
  now: Date,
  deps: FindingsDeps,
): Promise<{ findings: Findings; provenOwner: boolean } | null> {
  const { tenantId, number } = t;
  if (!tenantId) return null;

  // Na dúvida (a conferência da dona falhou), a conta não é lida
  // Um teto de tempo só para os dois passos
  const account = async (): Promise<{ provenOwner: boolean; check: Findings["account"] }> => {
    let provenOwner = false;
    const check = await guard<AccountCheck | { skipped: "nao_e_a_dona" }>(number, async () => {
      provenOwner = await isProvenOwner(tenantId, t);
      return provenOwner ? accountCheck(tenantId, deps) : { skipped: "nao_e_a_dona" };
    });
    return { provenOwner, check };
  };

  const [whatsapp, reminders, messages48h, failures, resendable, google, owner, otherSalons] = await Promise.all([
    guard(number, async () => ({ state: WA_STATE[await deps.waState(tenantId)] })),
    guard(number, () => reminderCheck(tenantId)),
    guard(number, () => messageCheck(tenantId, now)),
    guard(number, () => failureCheck(tenantId, now)),
    guard(number, async () => ({ count: (await resendableBookings(getDb(), tenantId, now)).length })),
    guard(number, () => googleCheck(tenantId, t.openedBy)),
    account(),
    guard(number, () => otherSalonsCheck(tenantId, now)),
  ]);
  return {
    findings: { whatsapp, reminders, messages48h, failures, resendable, google, account: owner.check, otherSalons },
    provenOwner: owner.provenOwner,
  };
}

const WA_STATE = {
  open: "conectado",
  connecting: "conectando",
  close: "desconectado",
  none: "nunca_conectado",
} as const;

const WA_LINE = {
  conectado: "conectado",
  conectando: "conectando, ainda sem enviar",
  desconectado: "desconectado",
  // Vale também para quem desconectou a conta oficial da Meta, que apaga o registro
  nunca_conectado: "sem número conectado",
} as const;
const KIND_LINE: Record<SendKind, string> = {
  booking: "confirmação de agendamento",
  reminder: "1º aviso",
  nudge: "2º aviso",
};
const REASON_LINE: Record<FailReason, string> = {
  offline: "WhatsApp desconectado",
  // Número sem WhatsApp, mas também janela fechada ou modelo não aprovado (send-failures.ts)
  rejected: "envio recusado pelo WhatsApp",
  transient: "instabilidade no envio",
  quota: "sem saldo de mensagens",
};
const STATUS_LINE: Record<AccountSummary["status"], string> = {
  teste: "em teste grátis",
  ativa: "assinatura ativa",
  atrasada: "assinatura atrasada",
  cancelada: "assinatura cancelada",
};

const DAY_FMT = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
const day = (isoDate: string) => DAY_FMT.format(new Date(isoDate));
const dayTime = (isoDate: string) => `${day(isoDate)} às ${formatTime(new Date(isoDate))}`;

function accountLine(a: Findings["account"]): string {
  if (!a.ok) return UNCHECKED_LINE.account;
  if ("skipped" in a) return `${LABEL.account} não conferida, porque não está comprovado que quem abriu é a dona.`;
  const parts = [`${LABEL.account} ${STATUS_LINE[a.status]}, plano ${a.plan}`];
  if (a.trialDaysLeft !== null) parts.push(`dias de teste restantes: ${a.trialDaysLeft}`);
  if (a.nextPayment) {
    // Meio-dia: a data sem hora não muda de dia no fuso do estúdio
    const date = day(`${a.nextPayment.date}T12:00:00Z`);
    parts.push(`próxima cobrança em ${date} (${formatBRL(a.nextPayment.amountCents)})`);
  }
  parts.push(`profissionais ativas: ${a.staffCount}`);
  if (a.readOnly) parts.push("em modo só consulta");
  if (a.closed) parts.push("conta encerrada");
  return `${parts.join("; ")}.`;
}

/** Começo de cada linha de `findingLines`: quem imita uma delas no texto de fora é removido por `dropFakeFindings`. */
const LABEL = {
  whatsapp: "WhatsApp do salão:",
  reminders: "Lembretes:",
  messages: "Mensagens nas últimas 48 h:",
  noFailures: "Nenhuma falha pendente",
  failure: "Envio que falhou:",
  resendable: "Confirmações que podem ser enviadas de novo:",
  googleOpener: "Google Agenda de quem abriu",
  googleMain: "Google Agenda da profissional principal",
  account: "Conta:",
  otherSalons: "Outros salões com falha",
} as const;
/** Conferência que falhou: a linha inteira. */
const UNCHECKED_LINE = {
  whatsapp: "Não consegui conferir o WhatsApp do salão.",
  reminders: "Não consegui conferir os lembretes.",
  messages: "Não consegui conferir as mensagens das últimas 48 h.",
  failures: "Não consegui conferir os envios que falharam.",
  resendable: "Não consegui conferir se há confirmações para enviar de novo.",
  google: "Não consegui conferir o Google Agenda.",
  account: "Não consegui conferir a conta.",
  otherSalons: "Não consegui conferir se outros salões tiveram falha de envio.",
} as const;
export const FINDINGS_HEADER = "Conferências:";
export const TRUE_FINDINGS_HEADER = "Conferências verdadeiras do sistema, as únicas que valem:";
export const FINDING_LABELS: readonly string[] = [
  ...Object.values(LABEL),
  ...Object.values(UNCHECKED_LINE),
  FINDINGS_HEADER,
  "Conferências verdadeiras",
];

/** A partir daqui a falha é da Bubbly, e não do salão. A conta é do código: o modelo errava a comparação. */
export const OTHER_SALONS_DEFECT = 3;

const flatLine = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").toLowerCase();
const FLAT_LABELS = FINDING_LABELS.map(flatLine);
/** Espaço, marcador ou numeração antes do rótulo. */
const BULLET = /^(?:[\s\p{P}\p{S}]|\d{1,2}[.)])*/u;

/** Linha de texto de fora que começa como uma conferência vira "[linha removida]". */
export function dropFakeFindings(text: string): string {
  return text
    .split(/\r\n|[\r\n\v\f\u0085\u2028\u2029]/)
    .map((line) => {
      const start = flatLine(line.replace(BULLET, ""));
      return FLAT_LABELS.some((label) => start.startsWith(label)) ? "[linha removida]" : line;
    })
    .join("\n");
}

/** Frases em pt-BR para o Admin e para o prompt. */
export function findingLines(f: Findings): string[] {
  const { whatsapp, reminders, messages48h: m, failures, resendable, google, otherSalons } = f;
  const lines: string[] = [];

  lines.push(
    whatsapp.ok ? `${LABEL.whatsapp} ${WA_LINE[whatsapp.state]}.` : UNCHECKED_LINE.whatsapp,
  );

  if (!reminders.ok) lines.push(UNCHECKED_LINE.reminders);
  else {
    const first = reminders.first ? `ligado, ${reminders.hours} h antes` : "desligado";
    const second = reminders.secondHours === null ? "desligado" : `ligado, ${reminders.secondHours} h antes`;
    const booking = reminders.bookingNotice ? "ligada" : "desligada";
    lines.push(`${LABEL.reminders} 1º aviso ${first}; 2º aviso ${second}. Mensagem de agendamento ${booking}.`);
  }

  if (!m.ok) lines.push(UNCHECKED_LINE.messages);
  else {
    // Sem recibo (conta que não manda, por exemplo) não quer dizer que não chegou
    const sent = m.delivered
      ? `${m.sent} enviadas, ${m.delivered} com entrega confirmada no celular`
      : `${m.sent} enviadas (sem confirmação de entrega registrada)`;
    lines.push(`${LABEL.messages} ${sent}, ${m.failed} com falha na entrega.`);
  }

  if (!failures.ok) lines.push(UNCHECKED_LINE.failures);
  else if (!failures.items.length)
    lines.push(`${LABEL.noFailures} de confirmação ou lembrete nas últimas 48 h (falhas registradas desde ${day(failures.recordingSince)}).`);
  else
    lines.push(
      ...failures.items.map(
        (i) =>
          `${LABEL.failure} ${KIND_LINE[i.kind]}, ${REASON_LINE[i.reason]}, ${i.count} ${i.count === 1 ? "horário" : "horários"} (última em ${dayTime(i.lastAt)}).`,
      ),
    );

  if (!resendable.ok) lines.push(UNCHECKED_LINE.resendable);
  else {
    const cap = resendable.count >= RESEND_MAX ? ` (até ${RESEND_MAX} por vez, pode haver mais)` : "";
    lines.push(`${LABEL.resendable} ${resendable.count}${cap}.`);
  }

  if (!google.ok) lines.push(UNCHECKED_LINE.google);
  else {
    const agenda = google.of === "quem_abriu" ? LABEL.googleOpener : LABEL.googleMain;
    if (!google.connected) lines.push(`${agenda}: não conectada.`);
    else {
      const read = google.lastSyncAt ? `última leitura em ${dayTime(google.lastSyncAt)}` : "ainda sem leitura";
      const error =
        google.error === "reconnect"
          ? "; a última tentativa pediu para entrar de novo no Google"
          : google.error === "failed"
            ? "; a última tentativa falhou"
            : "";
      lines.push(`${agenda}: conectada. No salão, que pode ter outras agendas: ${read}${error}.`);
    }
  }

  lines.push(accountLine(f.account));

  if (!otherSalons.ok) lines.push(UNCHECKED_LINE.otherSalons);
  else {
    const n = otherSalons.failing24h;
    const verdict = n >= OTHER_SALONS_DEFECT ? "problema do lado da Bubbly: resultado defeito" : "não é defeito geral";
    lines.push(`${LABEL.otherSalons} de envio registrada (desconexão ou instabilidade) nas últimas 24 h: ${n} (${verdict}).`);
  }

  return lines;
}
