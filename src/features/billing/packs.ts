import { PACKS } from "./plans";

export type PackId = "msgs_500" | "msgs_1000";
export type MessagePack = { id: PackId; cents: number; messages: number };

// Preço e quantidade vivem só no plans.json; o id é derivado da quantidade.
export const packs: readonly MessagePack[] = PACKS.map((p) => ({
  id: `msgs_${p.messages}` as PackId,
  cents: p.cents,
  messages: p.messages,
}));

/** Só o id escolhe o pacote: valor nunca vem do input. */
export function getPack(id: unknown): MessagePack | null {
  return typeof id === "string" ? (packs.find((p) => p.id === id) ?? null) : null;
}

/** Mensagens que ainda podem ser usadas no ciclo: franquia + pacotes válidos − usadas (nunca negativo). */
export function remainingMessages(franchise: number, used: number, packsBought: number[]): number {
  const total = franchise + packsBought.reduce((a, b) => a + b, 0);
  return Math.max(0, total - used);
}

/** Pacote comprado no ciclo vale até o fim do ciclo seguinte (um mês depois do fim do período atual). */
export function packValidUntil(periodEnd: Date): Date {
  const d = new Date(periodEnd);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}

/** Mensagens dos pacotes ainda válidos em `now` (vencido no instante exato do fim não conta). */
export function activePackMessages(
  list: { messages: number; validUntil: Date }[],
  now: Date,
): number[] {
  return list.filter((p) => p.validUntil.getTime() > now.getTime()).map((p) => p.messages);
}
