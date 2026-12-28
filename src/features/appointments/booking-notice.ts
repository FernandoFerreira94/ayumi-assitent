/** O que sai no WhatsApp ao confirmar o agendamento. Puro; o bloco do último passo só mostra o que sai daqui. */
import { linkWhenLabel } from "@/features/payments/link-schedule";
import type { PackageSalePlan } from "@/features/wallet/package-sale";
import { formatBRL, toInstant } from "@/lib/dates";
import { isFullRequest } from "./reservation";

type Input = {
  connected: boolean;
  /** Conectado e com a mensagem de agendamento ligada em Ajustes. */
  sends: boolean;
  /** O começo ainda não passou. */
  future: boolean;
  /** Evento de fora (Google/iPhone) virando agendamento: só avisa se marcarem. */
  fromBlock: boolean;
  tellNow: boolean;
  /** Respondeu SAIR: o servidor não manda nada, nem agora nem depois. */
  optedOut: boolean;
  /** Só o que ainda falta pedir (`bookingMoney`); `full` = o pedido cobre tudo o que falta. */
  deposit: { cents: number; full: boolean } | null;
  linkAt: { date: string; time: string } | null;
  /** Pacote vendido junto. */
  plan: PackageSalePlan | null;
};

/**
 * O que o servidor vai considerar pago ao gravar e o que ainda pede. `insertAppointment` usa o crédito do cliente
 * no que falta (`useCredit`), e `paidCentsSql` soma isso com o pagamento e com o valor da sessão do pacote; o pedido
 * da mensagem é o que passar desse pago (`depositLeft` em `messaging/booking-send`).
 */
export function bookingMoney(a: {
  /** "Pedir ao cliente"; null = sem pedido. */
  request: number | null;
  /** "Já recebi" ou "pagou tudo". */
  paidNow: number;
  totalCents: number;
  /** Total menos a sessão do pacote. */
  owedCents: number;
  creditCents: number;
}): { deposit: { cents: number; full: boolean } | null; paid: { cents: number; full: boolean } | null } {
  const credit = Math.max(0, Math.min(a.owedCents - a.paidNow, a.creditCents));
  const paid = a.totalCents - a.owedCents + a.paidNow + credit;
  const left = a.request && a.owedCents > 0 ? Math.max(0, a.request - paid) : 0;
  return {
    deposit: left ? { cents: left, full: isFullRequest(a.request, a.owedCents) } : null,
    paid: !left && paid > 0 ? { cents: paid, full: paid >= a.totalCents } : null,
  };
}

const when = (date: string, time: string) => linkWhenLabel(toInstant(date, time));

/**
 * Espelha o servidor (`messaging/booking-send` e o link do pacote em `createAppointment`): se mudar lá, mude aqui.
 * `confirmation` = a mensagem de agendamento sai agora; `now` = o que chega agora (null = nada).
 */
export function bookingNotice(a: Input): { confirmation: boolean; now: string | null; later: string[] } {
  if (a.optedOut) return { confirmation: false, now: null, later: [] };
  const word = a.deposit?.full ? "pagamento" : "sinal";
  // Pedido sem link agendado sai mesmo com a mensagem desligada e sem marcar o aviso: senão não há como pagar
  const askNow = a.deposit && !a.linkAt;
  const confirmation = a.connected && a.future && (askNow ? true : a.sends && (!!a.deposit || !a.fromBlock || a.tellNow));
  const plan = a.plan;
  // O link do pacote é outra mensagem: não depende do Ajustes nem da caixa
  const packageNow =
    a.connected && plan && plan.via === "link" && plan.mode !== "later"
      ? `O link do pacote, de ${formatBRL(plan.mode === "split" ? plan.depositCents! : plan.priceCents)}`
      : null;
  const parts = [
    confirmation
      ? askNow
        ? `A confirmação do horário com o pedido do ${word} de ${formatBRL(a.deposit!.cents)}.`
        : "A confirmação do horário."
      : null,
    packageNow ? `${packageNow}${confirmation ? ", vai em outra mensagem" : ""}.` : null,
  ].filter(Boolean);

  // Sem WhatsApp ligado não há o que prometer para depois
  const later = !a.connected ? [] : [
    a.deposit && a.linkAt
      ? `O link do ${word} de ${formatBRL(a.deposit.cents)} sai ${when(a.linkAt.date, a.linkAt.time)}.`
      : null,
    plan?.mode === "later" && plan.linkDate && plan.linkTime
      ? `O link do pacote, de ${formatBRL(plan.priceCents)}, sai ${when(plan.linkDate, plan.linkTime)}.`
      : null,
    plan?.restDate && plan.restTime
      ? `O link do restante do pacote, de ${formatBRL(plan.priceCents - (plan.depositCents ?? 0))}, sai ${when(plan.restDate, plan.restTime)}.`
      : null,
  ].filter((x) => x !== null);

  return { confirmation, now: parts.length ? parts.join(" ") : null, later };
}
