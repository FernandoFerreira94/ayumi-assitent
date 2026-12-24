import "server-only";
// Número do WhatsApp do suporte: linha única, lida e escrita só pelo servidor como dono do banco.
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { errCode, log } from "@/lib/log";
import { DEFAULT_SUPPORT_PHONE } from "./contact-rules";

/** Nunca lança: a ajuda precisa abrir mesmo sem a tabela (código no ar antes da migration). */
export async function getSupportPhone(): Promise<string> {
  try {
    const [row] = await getDb().execute<{ phone_e164: string }>(sql`select phone_e164 from platform_support_contact`);
    return row?.phone_e164 ?? DEFAULT_SUPPORT_PHONE;
  } catch (e) {
    log("warn", "support_phone_read_failed", errCode(e));
    return DEFAULT_SUPPORT_PHONE;
  }
}

export async function setSupportPhone(e164: string, userId: string): Promise<void> {
  await getDb().execute(sql`
    insert into platform_support_contact (phone_e164, updated_by) values (${e164}, ${userId})
    on conflict (id) do update
      set phone_e164 = excluded.phone_e164, updated_by = excluded.updated_by, updated_at = now()`);
}

/** Chave da IA de suporte no número da Bubbly. Nunca lança: erro de leitura conta como desligada. */
export async function getSupportAgentEnabled(): Promise<boolean> {
  try {
    const [row] = await getDb().execute<{ agent_enabled: boolean }>(sql`select agent_enabled from platform_support_contact`);
    return row?.agent_enabled === true;
  } catch (e) {
    log("warn", "support_agent_flag_read_failed", errCode(e));
    return false;
  }
}

/** Sem linha ainda: cria com o número padrão para poder guardar a chave. */
export async function setSupportAgentEnabled(on: boolean, userId: string): Promise<void> {
  await getDb().execute(sql`
    insert into platform_support_contact (phone_e164, updated_by, agent_enabled)
    values (${DEFAULT_SUPPORT_PHONE}, ${userId}, ${on})
    on conflict (id) do update
      set agent_enabled = excluded.agent_enabled, updated_by = excluded.updated_by, updated_at = now()`);
}

/** Desde quando o agente dos chamados está ligado; `null` = desligado. Nunca lança: erro de leitura conta como desligado. */
export async function getTicketAgentSince(): Promise<Date | null> {
  try {
    const [row] = await getDb().execute<{ since: string | Date | null }>(
      sql`select ticket_agent_since as since from platform_support_contact`,
    );
    return row?.since ? new Date(row.since) : null;
  } catch (e) {
    log("warn", "ticket_agent_flag_read_failed", errCode(e));
    return null;
  }
}

/**
 * Ligar grava a hora de agora: chamado aberto com o agente desligado fica de fora. Ligar o que já está ligado mantém
 * a data, senão os chamados em aberto seriam descartados.
 */
export async function setTicketAgent(on: boolean, userId: string): Promise<void> {
  const since = on ? sql`now()` : sql`null`;
  await getDb().execute(sql`
    insert into platform_support_contact (phone_e164, updated_by, ticket_agent_since)
    values (${DEFAULT_SUPPORT_PHONE}, ${userId}, ${since})
    on conflict (id) do update
      set ticket_agent_since = case when excluded.ticket_agent_since is not null
            then coalesce(platform_support_contact.ticket_agent_since, excluded.ticket_agent_since) end,
          updated_by = excluded.updated_by, updated_at = now()`);
}
