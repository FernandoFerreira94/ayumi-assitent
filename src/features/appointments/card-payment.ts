import { formatBRL } from "@/lib/dates";
import { METHOD_LABEL, type PaymentView } from "./payment";

/**
 * Selo de pagamento do card na grade do dia (AgendaDay). Regra pura, a partir do PaymentView que já chega
 * na tela. Só pago (tudo) e sinal ganham selo; a pagar e sinal pedido seguem como hoje (preço simples).
 */
export type CardPayment = {
  kind: "paid" | "deposit";
  /** "R$ 80,00" (pago: o preço, não o pago) ou "R$ 30,00" (sinal) */
  amount: string;
  /** Só sinal: "de 120" */
  of: string | null;
  /** Rótulo forte da linha de baixo */
  strong: "Pago" | "Sinal pago";
  /** "Pix" | "falta R$ 90,00" | null */
  rest: string | null;
  /** Sufixo do aria-label do card */
  aria: string;
};

/** Total curto do "de 120": reais inteiros sem centavos; senão "120,50". Milhar com ponto. */
export function shortTotal(cents: number): string {
  const whole = cents % 100 === 0;
  return (cents / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  });
}

export function cardPayment(view: PaymentView, priceCents: number): CardPayment | null {
  const { state } = view;
  if (state === "advance" || state === "paid" || state === "on_service") {
    // on_service = concluído sem marcação: sem forma de pagamento
    const method = state === "on_service" || !view.method ? null : METHOD_LABEL[view.method];
    return { kind: "paid", amount: formatBRL(priceCents), of: null, strong: "Pago", rest: method, aria: ", pago" };
  }
  if (state === "deposit") {
    const paid = formatBRL(view.paidCents);
    const missing = formatBRL(view.remainingCents);
    return {
      kind: "deposit",
      amount: paid,
      of: `de ${shortTotal(priceCents)}`,
      strong: "Sinal pago",
      rest: `falta ${missing}`,
      aria: `, sinal de ${paid} pago, falta ${missing}`,
    };
  }
  return null;
}
