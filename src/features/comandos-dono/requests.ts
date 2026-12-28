import "server-only";
// Pedido do dono esperando resposta: um aberto por vez, válido por 15 minutos e usado uma vez só.
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Form, Order } from "./rules";

export const REQUEST_MINUTES = 15;

/** `order` e `tenantId` só no pedido esperando o "sim": é exatamente o que foi mostrado na confirmação. */
export type Payload = { form: Form; order?: Order; tenantId?: string | null };
export type OpenRequest = { id: string; status: "draft" | "pending"; payload: Payload; expiresAt: Date };

export type Requests = {
  /** `{ expired: true }` uma vez, quando o pedido aberto acabou de vencer. */
  current(phone: string, now: Date): Promise<OpenRequest | { expired: true } | null>;
  /** Fecha o que estava aberto e cria outro; devolve o id. */
  open(i: { messageId: string; phone: string; status: "draft" | "pending"; payload: Payload; now: Date }): Promise<string>;
  close(id: string, status: "canceled"): Promise<void>;
};

type Db = Pick<ReturnType<typeof getDb>, "execute">;

/** pending → done, atômico: dois "sim" juntos passam uma vez só. */
export async function takePending(tx: Db, id: string, now: Date): Promise<boolean> {
  const rows = await tx.execute(sql`
    update owner_wa_requests set status = 'done', decided_at = ${now.toISOString()}
    where id = ${id} and status = 'pending' and expires_at > ${now.toISOString()} returning id`);
  return rows.length > 0;
}

export const dbRequests: Requests = {
  async current(phone, now) {
    const [r] = await getDb().execute<{ id: string; status: "draft" | "pending"; payload: Payload; expires_at: string | Date }>(sql`
      select id, status, payload, expires_at from owner_wa_requests where phone = ${phone} and status in ('draft', 'pending')`);
    if (!r) return null;
    const expiresAt = new Date(r.expires_at);
    if (expiresAt <= now) {
      await getDb().execute(sql`update owner_wa_requests set status = 'expired', decided_at = ${now.toISOString()} where id = ${r.id}`);
      return { expired: true };
    }
    return { id: r.id, status: r.status, payload: r.payload, expiresAt };
  },
  async open(i) {
    return getDb().transaction(async (tx) => {
      await tx.execute(sql`
        update owner_wa_requests set status = 'canceled', decided_at = ${i.now.toISOString()}
        where phone = ${i.phone} and status in ('draft', 'pending')`);
      const expires = new Date(i.now.getTime() + REQUEST_MINUTES * 60_000);
      const [r] = await tx.execute<{ id: string }>(sql`
        insert into owner_wa_requests (message_id, phone, payload, status, expires_at, created_at)
        values (${i.messageId}, ${i.phone}, ${JSON.stringify(i.payload)}::jsonb, ${i.status}, ${expires.toISOString()}, ${i.now.toISOString()})
        returning id`);
      return r!.id;
    });
  },
  async close(id, status) {
    await getDb().execute(sql`update owner_wa_requests set status = ${status}, decided_at = now() where id = ${id}`);
  },
};

/** Liberações e boas-vindas feitas hoje (dia de São Paulo). */
export async function usedToday(now: Date): Promise<{ grants: number; welcomes: number }> {
  const [r] = await getDb().execute<{ grants: number; welcomes: number }>(sql`
    select count(*) filter (where payload->'order'->>'days' is not null)::int as grants,
           count(*) filter (where (payload->'order'->>'welcome')::boolean)::int as welcomes
    from owner_wa_requests
    where status = 'done'
      and decided_at >= (date_trunc('day', ${now.toISOString()}::timestamptz at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')`);
  return { grants: r?.grants ?? 0, welcomes: r?.welcomes ?? 0 };
}
