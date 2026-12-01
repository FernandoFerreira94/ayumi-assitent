import type { ErrorCode } from "@/lib/errors";
import { applyDiscount, type Discount } from "./pricing";

/**
 * "Editar" do agendamento (30/11): duração, desconto, valor adicional e observação, sem mexer no horário de início.
 * Regras puras (sem banco). Horário e serviço continuam no Remarcar, que é quem avisa a cliente.
 */
export type EditMoney = { priceCents: number; discountCents: number; extraCents: number };

/**
 * Valor dos serviços antes do desconto (o que o desconto em % usa): total − adicional + desconto.
 * Com pacote o total já vem com a sessão; o desconto fica travado e esta conta só serve para mostrar.
 */
export const servicesSubtotal = (cur: EditMoney) => cur.priceCents - cur.extraCents + cur.discountCents;

/**
 * Novo total: tira o desconto e o adicional antigos e põe os novos. Com pacote o desconto não muda
 * (a sessão já mexeu no valor); só o adicional entra ou sai.
 */
export function priceAfterEdit(
  cur: EditMoney,
  next: { discount: Discount | null; extraCents: number },
  packaged: boolean,
  /** Serviços trocados: valor cheio dos novos (do catálogo). Sem = os mesmos de antes. */
  newSubtotal: number | null = null,
): { priceCents: number; discountCents: number } {
  const subtotal = newSubtotal ?? servicesSubtotal(cur);
  const discountCents = packaged ? cur.discountCents : applyDiscount(subtotal, next.discount).discountCents;
  return { discountCents, priceCents: subtotal - discountCents + next.extraCents };
}

/**
 * O valor pode mudar? Nunca fica abaixo do que já entrou no caixa (01/12: subir sempre pode, até pago ou concluído):
 * - concluído ou marcado como pago: o piso é o total de antes (o "Pago" e a baixa ao concluir cobriram tudo);
 * - sinal: o piso é o que ela já pagou.
 * Valor igual sempre pode (só observação ou duração). O que acontece ao subir: `raiseEffect`.
 */
export function moneyLock(a: {
  status: string;
  oldPriceCents: number;
  newPriceCents: number;
  paidAt: Date | null;
  paidCents: number;
}): ErrorCode | null {
  if (a.newPriceCents === a.oldPriceCents) return null;
  const settled = a.status === "done" || !!a.paidAt;
  const floor = settled ? Math.max(a.paidCents, a.oldPriceCents) : a.paidCents;
  if (a.newPriceCents >= floor) return null;
  if (a.status === "done") return "PRICE_LOCKED_DONE";
  return a.paidAt ? "PRICE_LOCKED_PAID" : "PRICE_BELOW_PAID";
}

/**
 * Subiu o valor (ex.: valor adicional) num atendimento já acertado (decisão 01/12):
 * - concluído: concluir = recebido, então a diferença entra no caixa como "Recebido ao concluir" (sair de concluído anula);
 * - marcado como pago: sai de "Pago" e a diferença fica a receber (o que ela pagou continua no extrato).
 * Nos outros casos nada muda no pagamento: o "a receber" já é total − pago.
 */
export function raiseEffect(a: {
  status: string;
  paidAt: Date | null;
  oldPriceCents: number;
  newPriceCents: number;
}): "receive" | "unmark" | null {
  if (a.newPriceCents <= a.oldPriceCents) return null;
  if (a.status === "done") return "receive";
  return a.paidAt ? "unmark" : null;
}

/** Status que ainda dá para editar (cancelado e faltou ficam como estão). */
export const canEditDetails = (status: string) => status !== "cancelled" && status !== "no_show";

/**
 * Trocar a cliente ou os serviços mexe no que já está amarrado ao atendimento:
 * - pacote: a sessão é da cliente e do serviço do pacote;
 * - cliente: qualquer lançamento no extrato (sinal, pagamento, crédito usado) é da cliente antiga.
 * Trocar só o serviço com pagamento passa; o valor novo ainda confere `moneyLock`.
 */
export function identityLock(a: {
  packaged: boolean;
  ledgerRows: number;
  paidAt: Date | null;
  changesClient: boolean;
  changesServices: boolean;
}): ErrorCode | null {
  if ((a.changesClient || a.changesServices) && a.packaged) return "PACKAGE_LOCKED";
  if (a.changesClient && (a.ledgerRows > 0 || a.paidAt)) return "CLIENT_LOCKED_PAID";
  return null;
}

/** Mesma lista de serviços, na mesma ordem? */
export const sameServices = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);
