/** O que sai no WhatsApp ao confirmar o agendamento. Puro; o bloco do último passo só mostra o que sai daqui. */
import { linkWhenLabel } from "@/features/payments/link-schedule";
import type { PackageSalePlan } from "@/features/wallet/package-sale";
import { formatBRL, toInstant } from "@/lib/dates";

type Input = {
  connected: boolean;
  /** Conectado e com a mensagem de agendamento ligada em Ajustes. */
  sends: boolean;
  /** O começo ainda não passou. */
  future: boolean;
  /** Evento de fora (Google/iPhone) virando agendamento: só avisa se marcarem. */
  fromBlock: boolean;
  tellNow: boolean;
  /** Só "Pedir ao cliente"; `full` = o pedido cobre tudo o que falta. */
  deposit: { cents: number; full: boolean } | null;
  linkAt: { date: string; time: string } | null;
  /** Pacote vendido junto. */
  plan: PackageSalePlan | null;
};

const when = (date: string, time: string) => linkWhenLabel(toInstant(date, time));

/**
 * Espelha o servidor (`messaging/booking-send` e o link do pacote em `createAppointment`): se mudar lá, mude aqui.
 * `confirmation` = a mensagem de agendamento sai agora; `now` = o que chega agora (null = nada).
 */
export function bookingNotice(a: Input): { confirmation: boolean; now: string | null; later: string[] } {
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

  const later = [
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
