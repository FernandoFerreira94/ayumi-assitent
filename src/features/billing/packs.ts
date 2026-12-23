import { toInstant } from "@/lib/dates";
import { PACKS } from "./plans";
import { waMonth } from "./wa-balance";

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

/** Fim (exclusivo) do mês civil de Brasília seguinte ao do pagamento. */
export function packValidUntil(paidAt: Date): Date {
  const [year, month] = waMonth(paidAt).split("-").map(Number);
  // `month` vai de 1 a 12 e o Date.UTC conta do zero: `month + 1` já é o segundo mês à frente
  const end = new Date(Date.UTC(year, month + 1, 1)).toISOString().slice(0, 10);
  return toInstant(end, "00:00");
}
