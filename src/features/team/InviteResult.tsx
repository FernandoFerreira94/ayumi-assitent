"use client";

import { useEffect, useState } from "react";
import { Botao } from "@/components/ui/Botao";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import { deliveryView, type Delivery } from "@/features/messaging/delivery-state";
import { DeliveryTicks } from "@/features/messaging/ui/DeliveryTicks";
import { ERROR_MESSAGES, type ErrorCode } from "@/lib/errors";
import { maskPhone } from "@/lib/phone";
import { inviteDelivery, resendInvite, type InviteSendResult } from "./actions";
import { field, primary, quiet } from "./styles";
import { orOffline } from "@/lib/or-offline";

/** Consulta a entrega por ~30 s: o WhatsApp confirma em segundos ou só quando o celular voltar. */
const POLL_MS = 3_000;
const POLLS = 10;

/** Toast do resultado do envio (cadastro e reenvio). */
export function announceInvite(name: string, result: InviteSendResult) {
  if (result.status === "sent" || result.email?.status === "sent") notify.success(`Convite enviado para ${name}`);
  else notify.warning("O convite não chegou");
}

/** O que a folha mostra depois de enviar: entrega ao vivo ou os caminhos para resolver. */
export function InviteResult({
  professionalId,
  name,
  phone,
  result: first,
  onDone,
}: {
  professionalId: string;
  name: string;
  /** Já mascarado */
  phone: string;
  result: InviteSendResult;
  onDone: () => void;
}) {
  const [result, setResult] = useState(first);
  const [delivery, setDelivery] = useState<Delivery | null>(first.status === "sent" ? "sent" : "failed");
  const [number, setNumber] = useState(phone);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (result.status !== "sent" || result.channel === "email") return;
    let left = POLLS;
    const timer = setInterval(async () => {
      const res = await orOffline(inviteDelivery(result.inviteId));
      if (res?.ok && res.data.delivery) setDelivery(res.data.delivery);
      if (--left <= 0 || (res?.ok && res.data.delivery === "read")) clearInterval(timer);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [result]);

  async function resend() {
    setBusy(true);
    setError(null);
    const res = await orOffline(resendInvite(professionalId, number, result.channel));
    setBusy(false);
    if (!res.ok)
      return setError(res.code === "VALIDATION" ? "Confira o WhatsApp (com DDD)." : ERROR_MESSAGES[res.code as ErrorCode]);
    setResult(res.data);
    setDelivery(res.data.status === "sent" ? "sent" : "failed");
    announceInvite(name, res.data);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(result.url);
      notify.success("Link copiado");
    } catch {
      notify.error("CLIPBOARD");
    }
  }

  const waWanted = result.channel !== "email";
  const emailSent = result.email?.status === "sent";
  const waFailed = waWanted && (result.status === "failed" || delivery === "failed");
  // Os dois canais: só "não chegou" quando nenhum saiu
  const failed = waFailed && !emailSent;
  const offline = result.code === "WHATSAPP_OFFLINE";
  const view = deliveryView(delivery);
  const copyButton = (
    <button type="button" onClick={copy} className={quiet}>
      Copiar link
    </button>
  );
  const openWhatsapp = (
    <a href={result.whatsappUrl} target="_blank" rel="noopener noreferrer" className={offline ? primary : quiet}>
      Abrir WhatsApp
    </a>
  );

  return (
    <div className="grid gap-3 pb-2 text-center md:col-span-2" role="status">
      <span
        aria-hidden="true"
        className={`mx-auto grid size-20 place-items-center rounded-full text-white ${failed ? "bg-fail" : "bg-ok"}`}
      >
        <Icon name={failed ? "alert" : "message"} size={34} />
      </span>
      <p className="text-xl font-bold">{failed ? "Não chegou" : "Convite enviado"}</p>
      {!failed ? (
        <>
          {waWanted && !waFailed ? (
            <p className="flex items-center justify-center gap-2 text-sm font-semibold text-muted">
              <DeliveryTicks ticks={view.ticks} />
              {view.text} no WhatsApp de {name}
            </p>
          ) : null}
          {waFailed ? (
            <p className="text-sm font-semibold text-muted">O WhatsApp não chegou, mas o e-mail saiu.</p>
          ) : null}
          {emailSent ? (
            <p className="text-sm font-semibold text-muted">Convite enviado para {result.email!.masked}</p>
          ) : null}
          <Botao acao type="button" onClick={onDone} className={primary}>
            Pronto
          </Botao>
          {copyButton}
        </>
      ) : !waWanted ? (
        <>
          <p className="text-sm font-semibold text-muted">O e-mail não saiu. Tente de novo ou mande o link.</p>
          <Botao data-ajuda="reenviar-email" acao type="button" disabled={busy} onClick={resend} className={primary}>
            {busy ? "Enviando…" : "Reenviar e-mail"}
          </Botao>
          {copyButton}
        </>
      ) : offline ? (
        <>
          <p className="text-sm font-semibold text-muted">O WhatsApp do estabelecimento está desconectado</p>
          {openWhatsapp}
          {copyButton}
        </>
      ) : (
        <>
          <p className="text-sm font-semibold text-muted">Esse número não tem WhatsApp ou está errado. Confira:</p>
          <label className="grid gap-1.5 text-left text-xs font-bold uppercase tracking-wide text-muted">
            WhatsApp de {name}
            <input
              value={number}
              onChange={(e) => setNumber(maskPhone(e.target.value))}
              inputMode="tel"
              aria-invalid={error ? true : undefined}
              className={`${field} normal-case tracking-normal`}
            />
          </label>
          {error ? (
            <p role="alert" className="text-sm font-semibold text-fail">
              {error}
            </p>
          ) : null}
          <Botao acao type="button" disabled={busy} onClick={resend} className={primary}>
            {busy ? "Enviando…" : "Corrigir e reenviar"}
          </Botao>
          {openWhatsapp}
          {copyButton}
        </>
      )}
    </div>
  );
}

/** Folha do profissional que já tem WhatsApp: um toque manda o convite novo pelo número do estabelecimento. */
export function ProInvite({
  professionalId,
  name,
  phone,
  onChanged,
}: {
  professionalId: string;
  name: string;
  /** E.164 */
  phone: string;
  onChanged: () => void;
}) {
  const [result, setResult] = useState<InviteSendResult | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    const res = await orOffline(resendInvite(professionalId));
    setBusy(false);
    if (!res.ok) return notify.error(res.code);
    setResult(res.data);
    announceInvite(name, res.data);
    onChanged();
  }

  if (result)
    return (
      <InviteResult
        professionalId={professionalId}
        name={name}
        phone={maskPhone(phone.replace(/^\+55/, ""))}
        result={result}
        onDone={() => setResult(null)}
      />
    );
  return (
    <button type="button" disabled={busy} onClick={send} className={quiet}>
      {busy ? "Enviando…" : "Enviar convite"}
    </button>
  );
}
