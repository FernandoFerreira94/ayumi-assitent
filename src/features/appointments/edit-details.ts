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
 * Baixou o valor e ela já pagou mais que o novo total (01/12: nada trava): a diferença vira crédito da cliente,
 * para usar no próximo agendamento ou devolver. Vale para pago, concluído ou só o sinal.
 */
export const lowerCredit = (a: { paidCents: number; newPriceCents: number }) => Math.max(0, a.paidCents - a.newPriceCents);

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
 * - concluído: o dinheiro já entrou no caixa em nome da cliente, então ela fica.
 * Fora isso passa: o que a cliente antiga pagou vira crédito dela (`editDetails`).
 */
export function identityLock(a: {
  packaged: boolean;
  status: string;
  changesClient: boolean;
  changesServices: boolean;
}): ErrorCode | null {
  if ((a.changesClient || a.changesServices) && a.packaged) return "PACKAGE_LOCKED";
  if (a.changesClient && a.status === "done") return "CLIENT_LOCKED_DONE";
  return null;
}

/** Mesma lista de serviços, na mesma ordem? */
export const sameServices = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);
