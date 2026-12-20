import { fail, ok, type ActionResult } from "@/lib/errors";
import type { Bond } from "./terms";

/**
 * "Como recebe": como a dona paga cada profissional (Pix, dinheiro, transferência, outro) e o detalhe (chave Pix,
 * dados da conta). Dado sensível: só a dona e a própria profissional leem. Função pura.
 */
export const PAYOUT_METHODS = ["pix", "cash", "transfer", "other"] as const;
export type PayoutMethod = (typeof PAYOUT_METHODS)[number];
export type Payout = { method: PayoutMethod; details: string | null };

/** Limite do detalhe (check da 0100) e, no Pix, da chave. */
export const PAYOUT_DETAILS_MAX = 200;
export const PIX_KEY_MAX = 140;

export function validatePayout(input: { method: PayoutMethod; details: string | null }): ActionResult<Payout> {
  if (!(PAYOUT_METHODS as readonly string[]).includes(input.method)) return fail("VALIDATION", "method");
  if (input.method === "cash") return ok({ method: "cash", details: null });
  const details = (input.details ?? "").trim();
  const max = input.method === "pix" ? PIX_KEY_MAX : PAYOUT_DETAILS_MAX;
  if (!details || details.length > max) return fail("VALIDATION", "details");
  return ok({ method: input.method, details });
}

/**
 * A chave que recebe o sinal no lugar do salão (R2): só quem aluga, com Pix em "Como recebe". Null = o cliente paga
 * ao salão. Uma regra só para o servidor (`receiverOf`) e para a folha da profissional.
 */
export const ownPixKey = (bond: Bond | null | undefined, p: Payout | null | undefined): string | null =>
  bond === "rent" && p?.method === "pix" ? p.details?.trim() || null : null;

export const PAYOUT_LABEL: Record<PayoutMethod, string> = {
  pix: "Pix",
  cash: "Dinheiro",
  transfer: "Transferência",
  other: "Outro",
};

/** "Pix · chave@x.com" / "Dinheiro", para a tabela da Equipe (só a dona vê). */
export const payoutLine = (p: Payout | null | undefined): string =>
  !p ? "—" : p.details ? `${PAYOUT_LABEL[p.method]} · ${p.details}` : PAYOUT_LABEL[p.method];
