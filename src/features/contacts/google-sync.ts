import { and, eq, isNotNull, isNull, ne } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { clients } from "@/db/schema";
import { clientScope } from "@/features/clients/scope";
import { diffGoogle, type GPerson, type Warning } from "./google-sync-rules";

/**
 * Compara as clientes do estúdio (RLS do `tx`) com os contatos do Google e aplica o que é seguro.
 * `write: false` (conta só leitura) só calcula: não liga, não atualiza.
 * `scopeId` (profissional): só liga, atualiza e avisa as clientes do recorte dela.
 */
export async function syncGoogleContacts(
  tx: Tx,
  people: GPerson[],
  write: boolean,
  scopeId?: string,
): Promise<{ warnings: Warning[]; autoUpdated: number }> {
  const local = await tx
    .select({
      id: clients.id,
      name: clients.name,
      phone: clients.phoneE164,
      googleId: clients.googleContactId,
      googleName: clients.googleName,
      googlePhone: clients.googlePhone,
    })
    .from(clients)
    .where(isNull(clients.anonymizedAt));
  // A comparação olha o salão todo (telefone e contato são únicos por estúdio); o recorte vale para o que sai dela
  const diff = diffGoogle(local, people);
  if (!write) return { warnings: [], autoUpdated: 0 };
  let { patches, warnings, autoUpdated } = diff;
  if (scopeId) {
    const rows = await tx.select({ id: clients.id }).from(clients).where(clientScope(scopeId));
    const mine = new Set(rows.map((r) => r.id));
    patches = patches.filter((p) => mine.has(p.clientId));
    warnings = warnings.filter((w) => mine.has(w.clientId));
    // Atualização automática é a que troca nome ou telefone (só ligar o contato não conta)
    autoUpdated = patches.filter((p) => p.set.name !== undefined || p.set.phone !== undefined).length;
  }
  // Normalmente poucas por checagem (só quem mudou); a primeira checagem liga as antigas de uma vez
  for (const p of patches) {
    const s = p.set;
    await tx
      .update(clients)
      .set({
        ...(s.name !== undefined && { name: s.name }),
        ...(s.phone !== undefined && { phoneE164: s.phone }),
        ...(s.googleId !== undefined && { googleContactId: s.googleId }),
        ...(s.googleName !== undefined && { googleName: s.googleName }),
        ...(s.googlePhone !== undefined && { googlePhone: s.googlePhone }),
      })
      .where(eq(clients.id, p.clientId));
  }
  return { warnings, autoUpdated };
}

export type GoogleChoice = { clientId: string; accept: boolean; name?: string; phone?: string };

/**
 * Resposta da dona a um aviso. `name`/`phone` são os valores do Google mostrados no aviso.
 * Atualizar grava os dois; Manter só guarda como "visto" para o aviso não voltar até nova mudança.
 * Telefone que já é de outra cliente não é trocado. Retorna false se a cliente não existe (ou foi anonimizada).
 */
export async function applyGoogleChoice(tx: Tx, c: GoogleChoice): Promise<boolean> {
  let phone = c.phone;
  if (c.accept && phone) {
    const [other] = await tx
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.phoneE164, phone), ne(clients.id, c.clientId)))
      .limit(1);
    if (other) phone = undefined;
  }
  const rows = await tx
    .update(clients)
    .set({
      ...(c.name !== undefined && { googleName: c.name, ...(c.accept && { name: c.name }) }),
      ...(c.phone !== undefined && { googlePhone: c.phone }),
      ...(c.accept && phone !== undefined && { phoneE164: phone }),
    })
    .where(and(eq(clients.id, c.clientId), isNull(clients.anonymizedAt)))
    .returning({ id: clients.id });
  return rows.length > 0;
}

/** Desligar o Google apaga o que veio de lá (Uso Limitado): o vínculo e os últimos valores vistos. */
export async function forgetGoogleLinks(tx: Tx): Promise<void> {
  await tx
    .update(clients)
    .set({ googleContactId: null, googleName: null, googlePhone: null })
    .where(isNotNull(clients.googleContactId));
}
