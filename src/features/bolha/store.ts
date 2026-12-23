import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { randomUUID } from "node:crypto";
import type { BolhaContact, BolhaStore } from "./types";

/** Guarda das conversas da Bolha (LGPD: contato de potencial cliente, sem motivo para ficar mais). */
export const BOLHA_DAYS = 90;

type ContactRow = {
  phone: string;
  first_seen_at: Date;
  opted_out_at: Date | null;
  human_until: Date | null;
};

const toContact = (r: ContactRow): BolhaContact => ({
  phone: r.phone,
  firstSeenAt: new Date(r.first_seen_at),
  optedOutAt: r.opted_out_at ? new Date(r.opted_out_at) : null,
  humanUntil: r.human_until ? new Date(r.human_until) : null,
});

/**
 * Store da Bolha no Postgres. Tabelas da plataforma (sem estúdio): roda como dono do banco, como os avisos do
 * painel do dono. Todo valor vai parametrizado.
 */
export function dbBolhaStore(): BolhaStore {
  const db = () => getDb();
  return {
    async saveIncoming(m, now) {
      return db().transaction(async (tx) => {
        // Novo = nunca escreveu: quem só recebeu aviso nosso já tem contato, mas ainda não viu a apresentação
        const [c] = await tx.execute<ContactRow & { is_new: boolean }>(sql`
          insert into bolha_contacts (phone, first_seen_at, last_message_at)
          values (${m.phone}, ${now.toISOString()}, ${now.toISOString()})
          on conflict (phone) do update set last_message_at = excluded.last_message_at
          returning phone, first_seen_at, opted_out_at, human_until, 
            not exists (select 1 from bolha_messages m where m.phone = bolha_contacts.phone and m.role = 'in') as is_new`);
        const ins = await tx.execute(sql`
          insert into bolha_messages (id, phone, role, kind, text, created_at)
          values (${m.id}, ${m.phone}, 'in', ${m.kind}, ${m.text}, ${now.toISOString()})
          on conflict (id) do nothing
          returning id`);
        return { inserted: ins.length > 0, contact: toContact(c), isNew: c.is_new };
      });
    },
    async saveOutgoing(m, now) {
      await db().execute(sql`
        insert into bolha_messages (id, phone, role, kind, text, created_at)
        values (${`out:${randomUUID()}`}, ${m.phone}, 'out', ${m.kind}, ${m.text}, ${now.toISOString()})`);
    },
    async history(phone, limit) {
      const rows = await db().execute<{ role: "in" | "out"; text: string; kind: string }>(sql`
        select role, text, kind from (
          select role, text, kind, created_at, id from bolha_messages where phone = ${phone}
          order by created_at desc, id desc limit ${limit}
        ) t order by created_at, id`);
      return rows.map((r) => ({ role: r.role, text: r.text, kind: r.kind }));
    },
    async saveOwnerMessage(m, until, now) {
      await db().transaction(async (tx) => {
        await tx.execute(sql`
          insert into bolha_contacts (phone, first_seen_at, last_message_at, human_until)
          values (${m.phone}, ${now.toISOString()}, ${now.toISOString()}, ${until.toISOString()})
          on conflict (phone) do update set last_message_at = excluded.last_message_at, human_until = excluded.human_until`);
        await tx.execute(sql`
          insert into bolha_messages (id, phone, role, kind, text, created_at)
          values (${m.id}, ${m.phone}, 'out', 'person', ${m.text}, ${now.toISOString()})
          on conflict (id) do nothing`);
      });
    },
    async setOptOut(phone, at) {
      await db().execute(sql`update bolha_contacts set opted_out_at = ${at?.toISOString() ?? null} where phone = ${phone}`);
    },
    async setHumanUntil(phone, until) {
      // Nunca encurta: o dono pode ter escrito (12 h) enquanto a IA ainda decidia passar a conversa (30 min)
      await db().execute(
        until
          ? sql`update bolha_contacts set human_until = greatest(human_until, ${until.toISOString()}::timestamptz) where phone = ${phone}`
          : sql`update bolha_contacts set human_until = null where phone = ${phone}`,
      );
    },
    async aiCountToday(phone, now) {
      // Dia de São Paulo (UTC-3 fixo, sem horário de verão)
      const [r] = await db().execute<{ n: number }>(sql`
        select count(*)::int as n from bolha_messages
        where role = 'out' and kind = 'ai'
          and created_at >= (date_trunc('day', ${now.toISOString()}::timestamptz at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')
          and (${phone}::text is null or phone = ${phone})`);
      return r?.n ?? 0;
    },
  };
}

/** Apaga conversas com mais de `days` dias e contatos que ficaram sem mensagem. Devolve mensagens apagadas. */
export async function purgeBolha(now: Date, days = BOLHA_DAYS): Promise<number> {
  const cutoff = new Date(now.getTime() - days * 86_400_000);
  const del = await getDb().execute(sql`delete from bolha_messages where created_at < ${cutoff.toISOString()} returning id`);
  await getDb().execute(sql`
    delete from bolha_contacts c where c.last_message_at < ${cutoff.toISOString()}
      and not exists (select 1 from bolha_messages m where m.phone = c.phone)`);
  return del.length;
}
