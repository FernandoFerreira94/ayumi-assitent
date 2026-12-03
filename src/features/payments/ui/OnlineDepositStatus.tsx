"use client";

import { useEffect, useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import { onlineChargeAction, resendDepositLinkAction, type OnlineCharge } from "../charge-actions";

/**
 * Sinal pelo Mercado Pago no card do horário: selo (aguardando, pago, vencido) e a linha do tempo (link enviado,
 * cliente gerou o Pix, pago ou prazo), com "Reenviar link"/"Mandar novo link" (o anterior deixa de abrir).
 * Sem cobrança online, não mostra nada.
 */
export function OnlineDepositStatus({ appointmentId }: { appointmentId: string }) {
  const [c, setC] = useState<OnlineCharge | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let gone = false;
    onlineChargeAction(appointmentId)
      .then((r) => {
        if (!gone) setC(r);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [appointmentId]);

  if (!c || c.state === "closed") return null;

  const resend = () =>
    start(async () => {
      const r = await resendDepositLinkAction(appointmentId);
      if (!r.ok) {
        notify.error(r.code, resend);
        return;
      }
      notify.success("Link novo enviado no WhatsApp", `Vale até ${r.data.expiresLabel}. O anterior não abre mais.`);
      setC(await onlineChargeAction(appointmentId).catch(() => c));
    });

  return <OnlineDepositView c={c} pending={pending} onResend={resend} />;
}

/** Selo, linha do tempo e botão do sinal online (sem busca: recebe a situação pronta). */
export function OnlineDepositView({
  c,
  pending,
  onResend: resend,
}: {
  c: OnlineCharge;
  pending: boolean;
  onResend: () => void;
}) {
  const paid = c.state === "paid";
  const expired = c.state === "expired";
  const how = c.method ? (c.method === "pix" ? "Pix" : "Cartão") : null;
  const steps: { label: string; at?: string | null; s: "done" | "ok" | "wait" | "fail" }[] = [
    { label: "Link enviado no WhatsApp", at: c.sentLabel, s: "done" },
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
      aria-label="Sinal pelo Mercado Pago"
      className="pay-page grid gap-2.5 rounded-2xl border border-line bg-surface p-3"
    >
      <p
        className={`flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-bold ${
          paid ? "bg-ok-bg text-ok" : expired ? "bg-fail-bg text-fail" : "bg-wait-bg text-wait"
        }`}
      >
        <Icon name={paid ? "checkCircle" : expired ? "alert" : "clock"} size={16} />
        {paid
          ? `Sinal pago · ${formatBRL(c.amountCents)}`
          : expired
            ? "Sinal vencido"
            : `Sinal ${formatBRL(c.amountCents)} · aguardando pagamento`}
      </p>
      <ol className="grid gap-1.5 text-sm">
        {steps.map((st) => (
          <li key={st.label} className="grid grid-cols-[10px_1fr_auto] items-center gap-2.5">
            <span
              aria-hidden="true"
              className={`size-2.5 rounded-full ${
                st.s === "ok"
                  ? "bg-ok"
                  : st.s === "fail"
                    ? "bg-fail"
                    : st.s === "wait"
                      ? "border-2 border-line"
                      : "bg-primary"
              }`}
            />
            <span className={`font-semibold ${st.s === "wait" ? "text-muted" : ""}`}>{st.label}</span>
            {st.at ? <span className="text-xs font-semibold tabular-nums text-muted">{st.at}</span> : <span />}
          </li>
        ))}
      </ol>
      {paid ? (
        <p className="text-sm font-semibold text-muted">Entrou no extrato do cliente e no Financeiro.</p>
      ) : (
        <>
          {expired ? (
            <p className="text-sm font-semibold text-muted">
              O horário continua na agenda. Você decide: mandar outro link ou cancelar.
            </p>
          ) : null}
          <button
            type="button"
            disabled={pending}
            onClick={resend}
            className={`${expired ? "btn-tint" : "btn-glass"} flex min-h-11 items-center justify-center gap-2 rounded-full px-4 font-bold disabled:opacity-60`}
          >
            <Icon name="share" size={16} />
            {pending ? "Enviando…" : expired ? "Mandar novo link" : "Reenviar link"}
          </button>
        </>
      )}
    </section>
  );
}
