import "server-only";
// Lado do dono (painel /admin): lê os chamados de todos como dono do banco. Cada função confere o admin de novo.
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { requireAdmin } from "@/features/admin/guard";
import { inAppSql } from "./access";
import { latestSuggestion, type Suggestion } from "./agente/runs";
import type { TicketMessage } from "./core";
import type { TicketReason, TicketStatus } from "./rules";

export type AdminTab = "voce" | "cliente" | "resolvidos";
export type AdminTicket = {
  number: number;
  title: string;
  status: TicketStatus;
  reason: TicketReason | null;
  salonName: string | null;
  phone: string | null;
  waitingSince: Date | null;
  createdAt: Date;
  /** Algum aviso pelo WhatsApp falhou e ainda não foi reenviado. */
  unsent: boolean;
};
export type WaStatus = "none" | "pending" | "sending" | "sent" | "failed" | "skipped";
/** `noRetry`: pergunta (ou lembrete) de um chamado que já não espera resposta. */
export type AdminTicketMessage = TicketMessage & { waStatus: WaStatus; noRetry?: boolean };
/** `tenantId` é nulo para quem escreveu pelo WhatsApp sem conta. */
export type AdminTicketDetail = AdminTicket & {
  tenantId: string | null;
  summary: string;
  /** Responde no sistema; o WhatsApp só avisa. */
  inApp: boolean;
  messages: AdminTicketMessage[];
  /** Última investigação do agente; nula = nunca investigado. */
  suggestion: Suggestion | null;
};

type Row = {
  number: string | number;
  title: string;
  status: TicketStatus;
  reason: TicketReason | null;
  salon_name: string | null;
  phone: string | null;
  waiting_since: string | Date | null;
  created_at: string | Date;
  unsent: boolean;
};
const toTicket = (r: Row): AdminTicket => ({
  number: Number(r.number),
  title: r.title,
  status: r.status,
  reason: r.reason,
  salonName: r.salon_name,
  phone: r.phone,
  waitingSince: r.waiting_since ? new Date(r.waiting_since) : null,
  createdAt: new Date(r.created_at),
  unsent: r.unsent,
});

const ROW = sql`s.number, s.title, s.status, s.reason, t.name as salon_name, s.phone, s.waiting_since, s.created_at,
  exists (select 1 from support_ticket_messages f where f.ticket_id = s.id and f.wa_status = 'failed') as unsent`;
const FROM = sql`support_tickets s left join tenants t on t.id = s.tenant_id`;

const TABS = {
  voce: sql`where s.status in ('open', 'in_progress') order by s.waiting_since asc nulls last, s.created_at limit 200`,
  cliente: sql`where s.status = 'waiting' order by s.status_changed_at limit 200`,
  resolvidos: sql`where s.status = 'resolved' order by s.resolved_at desc limit 50`,
};

/** Em "Precisa de você", quem espera há mais tempo vem no topo. */
export async function listAdminTickets(tab: AdminTab): Promise<AdminTicket[]> {
  await requireAdmin();
  const rows = await getDb().execute<Row>(sql`select ${ROW} from ${FROM} ${TABS[tab]}`);
  return rows.map(toTicket);
}

export async function getAdminTicket(number: number): Promise<AdminTicketDetail | null> {
  await requireAdmin();
  const [t] = await getDb().execute<Row & { id: string; tenant_id: string | null; summary: string; in_app: boolean }>(
    sql`select s.id, s.tenant_id, s.summary, ${inAppSql("s")} as in_app, ${ROW} from ${FROM} where s.number = ${number}`,
  );
  if (!t) return null;
  // Mesma ordem do lado do salão: no empate de horário, a mensagem da pessoa vem antes
  const messages = await getDb().execute<{
    id: string;
    author: TicketMessage["author"];
    body: string;
    created_at: string | Date;
    wa_status: WaStatus;
    wa_kind: string | null;
  }>(sql`
    select * from (
      select id, author, body, created_at, wa_status, wa_kind from support_ticket_messages
      where ticket_id = ${t.id} order by created_at desc limit 200
    ) m order by created_at, (author <> 'customer'), id`);
  return {
    ...toTicket(t),
    tenantId: t.tenant_id,
    summary: t.summary,
    inApp: t.in_app,
    suggestion: await latestSuggestion(t.id),
    messages: messages.map((m) => ({
      id: m.id,
      author: m.author,
      body: m.body,
      createdAt: new Date(m.created_at),
      // Lembrete pulado é porque perdeu o sentido: o selo de "pulado" diria que a pessoa pediu para parar
      waStatus: m.wa_kind === "nudge" && m.wa_status === "skipped" ? "none" : m.wa_status,
      noRetry: ["ask", "check", "nudge"].includes(m.wa_kind ?? "") && t.status !== "waiting",
    })),
  };
}

/** Chamados não resolvidos em que o cliente espera a equipe (menu e subtítulo do painel). */
export async function countNeedsTeam(): Promise<number> {
  await requireAdmin();
  const [r] = await getDb().execute<{ n: number }>(
    sql`select count(*)::int as n from support_tickets where waiting_since is not null and status <> 'resolved'`,
  );
  return r?.n ?? 0;
}

/** Para o link antigo `?salao=<id>` de um push já entregue. */
export async function latestTicketOfSalon(tenantId: string): Promise<number | null> {
  await requireAdmin();
  const [r] = await getDb().execute<{ number: string | number }>(
    sql`select number from support_tickets where tenant_id = ${tenantId} order by created_at desc limit 1`,
  );
  return r ? Number(r.number) : null;
}
