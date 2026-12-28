import { paymentView, type PaymentMethod, type PaymentView } from "@/features/appointments/payment";

type Row = {
  id: string;
  startsAt: Date;
  status: string;
  priceCents: number;
  clientName: string;
  clientOptedOut?: boolean;
  serviceName: string;
  paidAt: Date | null;
  paymentMethod: PaymentMethod | null;
  /** Do extrato da carteira (sinal ou tudo) */
  paidCents?: number;
  /** Preço menos a sessão do pacote (sem pacote = o preço) */
  owedCents?: number;
  /** Sinal pedido à cliente (ainda não é dinheiro no caixa) */
  depositRequestedCents?: number | null;
};

export type PaymentItem = {
  id: string;
  startsAt: Date;
  clientName: string;
  /** Respondeu SAIR: a folha não oferece o aviso */
  optedOut?: boolean;
  serviceName: string;
  priceCents: number;
  payment: PaymentView;
};

/**
 * Pagamentos das clientes no mês: quem ainda vai pagar (atendimento em aberto, sem marcação ou só com sinal) e o que
 * já entrou adiantado (pago tudo antes, ou o sinal). Quem deu sinal aparece nas duas listas: o que falta em "A pagar"
 * e o sinal em "Adiantado". Falta e cancelado não entram; concluído conta como pago no atendimento.
 */
export function splitPayments(rows: Row[]) {
  const toPay: PaymentItem[] = [];
  const advance: PaymentItem[] = [];
  let toPayCents = 0;
  let advanceCents = 0;
  for (const r of rows) {
    if (r.status === "no_show" || r.status === "cancelled") continue;
    const item = {
      id: r.id,
      startsAt: r.startsAt,
      clientName: r.clientName,
      optedOut: r.clientOptedOut,
      serviceName: r.serviceName,
      priceCents: r.priceCents,
      payment: paymentView(r),
    };
    const { state, paidCents, remainingCents } = item.payment;
    if (state === "unpaid" || state === "deposit" || state === "deposit_requested") {
      toPay.push(item);
      toPayCents += remainingCents;
    }
    if (state === "advance" || state === "deposit" || (state === "deposit_requested" && paidCents > 0)) {
      advance.push(item);
      advanceCents += paidCents;
    }
  }
  return { toPay, advance, toPayCents, advanceCents };
}
