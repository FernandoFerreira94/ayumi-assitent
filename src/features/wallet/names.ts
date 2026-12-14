import type { Tx } from "@/db/client";
import { professionals } from "@/db/schema";

/** Nome de cada profissional do salão (inclusive desativada: o selo continua dizendo de quem era). */
export async function professionalNames(tx: Tx): Promise<Record<string, string>> {
  const rows = await tx.select({ id: professionals.id, name: professionals.displayName }).from(professionals);
  return Object.fromEntries(rows.map((r) => [r.id, r.name]));
}
