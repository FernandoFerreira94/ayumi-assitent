import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import * as schema from "./schema";
import type { ChangeAuthor } from "./author";

const url = process.env.DATABASE_URL;
const client = url ? postgres(url, { max: 10 }) : null;

export function getDb() {
  if (!client) throw new Error("DATABASE_URL não configurada");
  return drizzle(client, { schema });
}

type Db = ReturnType<typeof getDb>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Executa `fn` numa transação com o estúdio ativo (RLS isola os dados).
 * `author` é quem assina as mudanças de horário no histórico (0162); sem ele, "sistema".
 */
export async function withTenant<T>(tenantId: string, fn: (tx: Tx) => Promise<T>, author?: ChangeAuthor): Promise<T> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
    await tx.execute(sql`set local role app_user`);
    if (author) {
      // Local à transação, como o estúdio: não vaza para o próximo uso da conexão
      const staff = author.kind === "staff" ? author : null;
      await tx.execute(sql`select set_config('app.author_kind', ${author.kind}, true),
        set_config('app.author_user_id', ${staff?.userId ?? ""}, true),
        set_config('app.author_name', ${staff?.name ?? ""}, true)`);
    }
    return fn(tx);
  });
}
