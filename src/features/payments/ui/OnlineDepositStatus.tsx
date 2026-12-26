"use client";

import { useEffect, useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import { deliveryView, type Delivery, type DeliveryView } from "@/features/messaging/delivery-state";
import { DeliveryTicks } from "@/features/messaging/ui/DeliveryTicks";
import {
  balanceOfferAction,
  onlineChargeAction,
  resendDepositLinkAction,
  sendBalanceLinkAction,
  type OnlineCharge,
} from "../charge-actions";
import { linkResentToast } from "../link-sent-text";
import { PayoutChip } from "./PayoutChip";

/**
 * Sinal pelo Mercado Pago no card do horário: selo (aguardando, pago, vencido) e a linha do tempo (link enviado,
 * cliente gerou o Pix, pago ou prazo), com "Reenviar link"/"Mandar novo link" (o anterior deixa de abrir).
 * Com o sinal já coberto e saldo a pagar, oferece "Enviar link do restante" (mesma página do sinal, só o saldo).
 * Sem cobrança online nem saldo a cobrar, não mostra nada.
 */
export function OnlineDepositStatus({
  appointmentId,
  canSend = true,
  onPaid,
}: {
  appointmentId: string;
  /** Falso em horário fechado (concluído etc.): só histórico, sem botão de mandar link */
  canSend?: boolean;
  onPaid?: () => void;
}) {
  const [c, setC] = useState<OnlineCharge | null>(null);
  const [offer, setOffer] = useState<{ amountCents: number } | null>(null);
  const [pending, start] = useTransition();

  const load = () =>
    Promise.all([onlineChargeAction(appointmentId), balanceOfferAction(appointmentId)]).then(([r, o]) => {
      setC(r);
      setOffer(o);
      return r;
    });

  useEffect(() => {
    let gone = false;
    Promise.all([onlineChargeAction(appointmentId), balanceOfferAction(appointmentId)])
      .then(([r, o]) => {
        if (gone) return;
        setC(r);
        setOffer(o);
        if (r?.state === "paid") onPaid?.();
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
    // onPaid só avisa o cartão: não precisa buscar de novo quando a função muda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appointmentId]);

  const balance = c?.kind === "balance";
  const send = () =>
    start(async () => {
      const r = await (balance || !c || c.state === "paid" ? sendBalanceLinkAction : resendDepositLinkAction)(
        appointmentId,
      );
      if (!r.ok) {
        notify.error(r.code, send);
        return;
      }
      notify.success("Link novo enviado no WhatsApp", linkResentToast(r.data.expiresLabel, { replacesOld: true }));
      await load().catch(() => {});
    });

  const view = c && c.state !== "closed" ? c : null;
  // Já existe link do restante no ar: o botão é o "Reenviar link" do próprio quadro; sem ele, o botão novo
  const showOffer = canSend && !!offer && !balance;
  if (!view && !showOffer) return null;

  return (
    <>
      {view ? <OnlineDepositView c={view} pending={pending} onResend={send} canSend={canSend} /> : null}
      {showOffer && !view ? <PayoutChip /> : null}
      {showOffer ? (
        <Botao
          type="button"
          disabled={pending}
          onClick={send}
          className="btn-tint flex min-h-11 items-center justify-center gap-2 rounded-full px-4 font-bold disabled:opacity-60"
        >
          <Icon name="share" size={16} />
          {pending ? "Enviando…" : `Enviar link do restante · ${formatBRL(offer!.amountCents)}`}
        </Botao>
      ) : null}
    </>
  );
}

/** Selo, linha do tempo e botão do sinal online (sem busca: recebe a situação pronta). */
export function OnlineDepositView({
  c,
  pending,
  onResend: resend,
  canSend = true,
}: {
  c: OnlineCharge;
  pending: boolean;
  onResend: () => void;
  canSend?: boolean;
}) {
  const paid = c.state === "paid";
  const expired = c.state === "expired";
  const what = c.kind === "balance" ? "Restante" : "Sinal";
  const how = c.method ? (c.method === "pix" ? "Pix" : "Cartão") : null;
  const steps: {
    label: string;
    at?: string | null;
    s: "done" | "ok" | "wait" | "fail";
    ticks?: DeliveryView["ticks"];
  }[] = [
    c.link
      ? {
          label: linkLabel(c.link.delivery),
          at: c.link.at,
          s: c.link.delivery === "failed" ? "fail" : "done",
          ticks: deliveryView(c.link.delivery).ticks,
        }
      : { label: "O link ainda não saiu no WhatsApp", s: "fail" },
  ];
  if (paid) steps.push({ label: `Pago no Mercado Pago${how ? ` · ${how}` : ""}`, at: c.paidLabel, s: "ok" });
  else {
    if (how)
      steps.push({ label: how === "Pix" ? "Cliente abriu e gerou o Pix" : "Cliente tentou no cartão", s: "done" });
    steps.push({
      label: expired ? "Prazo vencido" : "Pagamento vence",
      at: c.expiresLabel,
      s: expired ? "fail" : "wait",
    });
  }

  return (
    <section
      aria-label={`${what} pelo Mercado Pago`}
      className="pay-page grid gap-2.5 rounded-2xl border border-line bg-surface p-3"
    >
      <p
        className={`flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-bold ${
          paid ? "bg-ok-bg text-ok" : expired ? "bg-fail-bg text-fail" : "bg-wait-bg text-wait"
        }`}
      >
        <Icon name={paid ? "checkCircle" : expired ? "alert" : "clock"} size={16} />
        {paid
          ? `${what} pago · ${formatBRL(c.amountCents)}`
          : expired
            ? `${what} vencido`
            : `${what} ${formatBRL(c.amountCents)} · aguardando pagamento`}
      </p>
      <ol className="grid gap-1.5 text-sm">
        {steps.map((st) => (
          <li key={st.label} className="grid grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-2">
            {st.ticks ? (
              <span className={`grid place-content-center ${st.ticks === "read" ? "" : "text-muted"}`}>
                <DeliveryTicks ticks={st.ticks} size={18} />
              </span>
            ) : (
            <span
              aria-hidden="true"
              className={`mx-auto size-2.5 rounded-full ${
                st.s === "ok"
                  ? "bg-ok"
                  : st.s === "fail"
                    ? "bg-fail"
                    : st.s === "wait"
                      ? "border-2 border-line"
                      : "bg-primary"
              }`}
            />
            )}
            <span className={`font-semibold ${st.s === "wait" ? "text-muted" : ""}`}>{st.label}</span>
            {st.at ? <span className="text-xs font-semibold tabular-nums text-muted">{st.at}</span> : <span />}
          </li>
        ))}
      </ol>
      {!paid && c.link?.delivery === "sent" ? (
        <p className="text-sm font-semibold text-muted">
          Ainda não chegou no celular do cliente (pode estar sem internet). Quando chegar, aparecem os 2 tiques.
        </p>
      ) : null}
      {paid ? (
        <p className="text-sm font-semibold text-muted">Entrou no extrato do cliente e no Financeiro.</p>
      ) : (
        <>
          {expired && canSend ? (
            <p className="text-sm font-semibold text-muted">
              {c.kind === "balance"
                ? "O link venceu sem pagamento. Você pode mandar outro."
                : "O horário continua na agenda. Você decide: mandar outro link ou cancelar."}
            </p>
          ) : null}
          {canSend ? <PayoutChip /> : null}
          {canSend ? (
          <Botao
            type="button"
            disabled={pending}
            onClick={resend}
            className={`${expired ? "btn-tint" : "btn-glass"} flex min-h-11 items-center justify-center gap-2 rounded-full px-4 font-bold disabled:opacity-60`}
          >
            <Icon name="share" size={16} />
            {pending ? "Enviando…" : expired ? "Mandar novo link" : c.link ? "Reenviar link" : "Enviar link"}
          </Botao>
          ) : null}
        </>
      )}
    </section>
  );
}

/** Linha do link na linha do tempo, com a situação real no WhatsApp. */
function linkLabel(d: Delivery | null): string {
  switch (d) {
    case "pending":
      return "Enviando o link no WhatsApp";
    case "sent":
      return "Link enviado, ainda não entregue";
    case "delivered":
      return "Link entregue no WhatsApp";
    case "read":
      return "Cliente leu o link";
    case "failed":
      return "O link não chegou ao cliente";
    default:
      return "Link enviado no WhatsApp";
  }
}
