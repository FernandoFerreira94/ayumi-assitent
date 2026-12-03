"use client";

import { useEffect, useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import { onlineChargeAction, resendDepositLinkAction, type OnlineCharge } from "../charge-actions";

/**
 * Sinal pelo Mercado Pago no card do horário: quando o link saiu, se já pagou (Pix/cartão e quando) ou se venceu,
 * com "Mandar novo link" (o anterior deixa de abrir). Sem cobrança online, não mostra nada.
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

  if (c.state === "paid")
    return (
      <p className="flex items-center gap-2 rounded-xl bg-ok-bg px-3 py-2 text-sm font-semibold text-ok">
        <Icon name="checkCircle" size={18} />
        <span>
          Sinal pago no Mercado Pago{c.method ? (c.method === "pix" ? " · Pix" : " · Cartão") : ""}
          {c.paidLabel ? ` · ${c.paidLabel}` : ""}
        </span>
      </p>
    );

  const expired = c.state === "expired";
  return (
    <div className={`grid gap-2 rounded-xl px-3 py-2.5 text-sm ${expired ? "bg-fail-bg" : "bg-wait-bg"}`}>
      <p className={`flex items-center gap-2 font-bold ${expired ? "text-fail" : "text-wait"}`}>
        <Icon name={expired ? "alert" : "link"} size={18} />
        {expired ? "Link do sinal vencido" : "Link do sinal enviado"}
      </p>
      <p className="font-semibold text-muted">
        Enviado {c.sentLabel} · {expired ? "venceu" : "vence"} {c.expiresLabel}
        {expired ? ". O horário continua na agenda." : ""}
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={resend}
        className={`${expired ? "btn-tint" : "btn-glass"} flex min-h-11 items-center justify-center gap-2 rounded-full px-4 font-bold disabled:opacity-60`}
      >
        <Icon name="share" size={16} />
        {pending ? "Enviando…" : "Mandar novo link"}
      </button>
    </div>
  );
}
