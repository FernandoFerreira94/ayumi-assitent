import { and, inArray, isNull } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { clients } from "@/db/schema";
import type { Candidate } from "./parse";

export type Preview = (Candidate & { exists: boolean })[];

/** Marca quem já está cadastrada (mesmo telefone no estúdio). */
export async function markExisting(tx: Tx, list: Candidate[]): Promise<Preview> {
  if (list.length === 0) return [];
  const rows = await tx
    .select({ p: clients.phoneE164 })
    .from(clients)
    .where(
      inArray(
        clients.phoneE164,
        list.map((c) => c.phone),
      ),
    );
  const have = new Set(rows.map((r) => r.p));
  return list.map((c) => ({ ...c, exists: have.has(c.phone) }));
}

/**
 * Insere em lote; telefones repetidos são ignorados sem erro. `createdBy`: a profissional que importou (papel
 * professional), para as importadas entrarem no recorte dela; dona e gerente importam sem criadora (null).
 */
/** `source` só é gravado quando é a profissional trazendo (`createdBy`). */
export async function importClients(
  tx: Tx,
  tenantId: string,
  list: Candidate[],
  createdBy: string | null = null,
  source?: "device" | "google" | "file",
) {
  if (list.length === 0) return { created: 0, skipped: 0 };
  const rows = await tx
    .insert(clients)
    .values(
      list.map((c) => ({
        tenantId,
        name: c.name,
        phoneE164: c.phone,
        email: c.email,
        createdByProfessionalId: createdBy,
        broughtFrom: createdBy ? source : null,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: clients.id });
  await fillBirthdays(tx, list);
  return { created: rows.length, skipped: list.length - rows.length };
}

/** Grava o aniversário vindo do contato só em quem ainda não tem (nunca sobrescreve o que a dona digitou). */
async function fillBirthdays(tx: Tx, list: Candidate[]) {
  const byDate = new Map<string, { day: number; month: number; phones: string[] }>();
  for (const c of list) {
    if (!c.birthday) continue;
    const key = `${c.birthday.month}-${c.birthday.day}`;
    const g = byDate.get(key) ?? { ...c.birthday, phones: [] };
    g.phones.push(c.phone);
    byDate.set(key, g);
  }
  // Uma consulta por data distinta (no máximo 366), não uma por contato
  for (const g of byDate.values()) {
    await tx
      .update(clients)
      .set({ birthDay: g.day, birthMonth: g.month })
      .where(and(inArray(clients.phoneE164, g.phones), isNull(clients.birthDay)));
  }
}
