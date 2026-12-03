"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import { Drawer } from "vaul";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { notify } from "@/components/feedback/toast";
import { Icon, IconTile } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import { messageFor, type ErrorCode } from "@/lib/errors";
import type { AppointmentMessages } from "./appointment-messages";
import { loadAppointmentMessagesAction, sendAppointmentMessageAction } from "./actions";

type Which = "booking" | "confirm";

/** Resumo da linha do cartão: o que falta chama atenção (amarelo); o resto fica em cinza. */
function summary(m: AppointmentMessages): { text: string; warn: boolean } {
  if (m.optedOut) return { text: "O cliente pediu para não receber (SAIR)", warn: true };
  if (m.whatsapp === "other") return { text: "WhatsApp desconectado", warn: true };
  if (!m.booking.sentLabel)
    return {
      text: m.booking.retryLabel ? "Agendamento falhou, tentando de novo" : "Agendamento não foi enviado",
      warn: true,
    };
  // Sinal pendente: o 2º item cobra o sinal, não pede confirmação
  if (m.confirm.deposit)
    return {
      text: `Agendamento enviado · ${
        m.confirm.sentLabel
          ? "cobrança do sinal enviada"
          : m.confirm.autoLabel
            ? `cobrança do sinal ${m.confirm.autoLabel}`
            : "sinal pendente"
      }`,
      warn: !m.confirm.sentLabel && !m.confirm.autoLabel,
    };
  const confirm = m.confirm.sentLabel
    ? m.confirm.confirmed
      ? "cliente confirmou"
      : "confirmação enviada"
    : m.confirm.autoLabel
      ? `confirmação ${m.confirm.autoLabel}`
      : m.confirm.confirmed
        ? "cliente confirmou"
        : "confirmação não sai sozinha";
  return { text: `Agendamento enviado · ${confirm}`, warn: false };
}

const chip = "inline-flex w-max items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-bold";

/**
 * "Mensagens ao cliente" no cartão do agendamento (03/12): mensagem de agendamento e pedido de confirmação (1º aviso)
 * com o texto da Central, dizendo o que já saiu, quando, se falhou e quando sai sozinho, e "Enviar agora"/"Reenviar"
 * (reenviar pede um 2º toque). WhatsApp desconectado, SAIR e limite diário explicam e não enviam.
 */
export function ClientMessagesSheet({
  id,
  clientName,
  when,
  nested,
}: {
  id: string;
  clientName: string;
  /** "Quinta, 4 de dez. · 10:00 · Escova" */
  when: string;
  nested: boolean;
}) {
  const side = useSheetSide();
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  const first = clientName.split(/\s+/)[0];
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<AppointmentMessages | null>(null);
  const [loadError, setLoadError] = useState<ErrorCode | null>(null);
  const [busy, setBusy] = useState<Which | null>(null);
  const [asking, setAsking] = useState<Which | null>(null);
  const [preview, setPreview] = useState<Which | null>(null);
  const [, start] = useTransition();

  const load = useCallback(() => {
    setLoadError(null);
    loadAppointmentMessagesAction(id)
      .then((r) => (r.ok ? setData(r.data) : setLoadError(r.code)))
      .catch(() => setLoadError("NETWORK"));
  }, [id]);

  // Só o cartão aberto numa folha carrega o resumo na hora (consulta o WhatsApp); na lista, só ao abrir
  useEffect(() => {
    if (!nested) return;
    let gone = false;
    loadAppointmentMessagesAction(id)
      .then((r) => {
        if (!gone && r.ok) setData(r.data);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [nested, id]);

  function onOpenChange(next: boolean) {
    setOpen(next);
    setAsking(null);
    if (next) load();
  }

  function send(which: Which) {
    setAsking(null);
    setBusy(which);
    start(async () => {
      const r = await sendAppointmentMessageAction(id, which).catch(() => null);
      setBusy(null);
      if (!r || !r.ok) {
        const code = r ? r.code : "NETWORK";
        notify.error(code, code === "WHATSAPP_UNAVAILABLE" || code === "NETWORK" ? () => send(which) : undefined);
        if (code === "WHATSAPP_OFFLINE" || code === "CLIENT_OPTED_OUT" || code === "MESSAGE_JUST_SENT") load();
        return;
      }
      notify.success(
        which === "booking"
          ? `Mensagem de agendamento enviada para ${first}`
          : data?.confirm.deposit
            ? `Cobrança do sinal enviada para ${first}`
            : `Pedido de confirmação enviado para ${first}`,
      );
      load();
    });
  }

  const s = data ? summary(data) : null;
  const blocked = !!data && (data.optedOut || data.whatsapp === "other");

  return (
    <Root direction={side} open={open} onOpenChange={onOpenChange}>
      <Drawer.Trigger className="btn-glass action-tile flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 text-left">
        <IconTile name="message" tint="lavender" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold">Mensagens ao cliente</span>
          <span className={`block truncate text-sm font-semibold ${s?.warn ? "text-wait" : "text-muted"}`}>
            {s ? s.text : "Agendamento e pedido de confirmação"}
          </span>
        </span>
        <Icon name="arrowRight" size={18} className="text-muted" />
      </Drawer.Trigger>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <header className="px-5 pb-3 md:px-0">
            <Drawer.Title className="text-xl font-bold">Mensagens para {first}</Drawer.Title>
            <Drawer.Description className="text-[15px] font-semibold text-muted">{when}</Drawer.Description>
          </header>
          <div className={`${SHEET_SCROLL} grid content-start gap-3`}>
            {loadError ? (
              <div role="alert" className="grid gap-3 rounded-2xl bg-fail-bg p-4 text-base font-semibold text-fail">
                {messageFor(loadError)}
                <button type="button" onClick={load} className="btn-glass min-h-11 rounded-full px-4 font-bold text-fg">
                  Tentar de novo
                </button>
              </div>
            ) : !data ? (
              <div className="grid gap-3" aria-busy="true" aria-label="Carregando as mensagens">
                <div className="skel h-36 rounded-2xl" />
                <div className="skel h-36 rounded-2xl" />
              </div>
            ) : (
              <>
                {data.whatsapp === "other" ? (
                  <div role="alert" className="grid gap-2 rounded-2xl bg-fail-bg p-4 text-base font-semibold">
                    <b className="text-fail">O WhatsApp do estabelecimento está desconectado</b>
                    <span>Nenhuma mensagem sai até reconectar.</span>
                    <Link
                      href="/ajustes/whatsapp"
                      className="inline-flex min-h-11 items-center justify-center rounded-full bg-fail px-4 font-bold text-white"
                    >
                      Reconectar WhatsApp
                    </Link>
                  </div>
                ) : null}
                {data.optedOut ? (
                  <div role="status" className="grid gap-1 rounded-2xl bg-wait-bg p-4 text-base font-semibold">
                    <b className="text-wait">{first} pediu para não receber mensagens automáticas</b>
                    <span>Respondeu SAIR. Se precisar, fale direto pelo WhatsApp.</span>
                  </div>
                ) : null}
                <Item
                  which="booking"
                  icon="calendar"
                  tint="lavender"
                  title="Agendamento"
                  hint="“Seu horário está agendado”"
                  status={
                    data.booking.sentLabel
                      ? { tone: "ok", text: `Enviada ${data.booking.sentLabel}` }
                      : data.booking.retryLabel
                        ? { tone: "wait", text: `Falhou, nova tentativa ${data.booking.retryLabel}` }
                        : { tone: "wait", text: "Não foi enviada" }
                  }
                  sent={!!data.booking.sentLabel}
                  sentLabel={data.booking.sentLabel}
                  first={first}
                  {...{ busy, asking, blocked, preview: data.booking.preview, showPreview: preview === "booking" }}
                  onTogglePreview={() => setPreview(preview === "booking" ? null : "booking")}
                  onAsk={setAsking}
                  onSend={send}
                />
                <Item
                  which="confirm"
                  icon={data.confirm.deposit ? "pix" : "bell"}
                  tint="orange"
                  title={
                    data.confirm.deposit
                      ? "Cobrar sinal"
                      : data.confirm.confirmed
                        ? "Lembrete do horário"
                        : "Pedir confirmação"
                  }
                  hint={
                    data.confirm.deposit
                      ? `Horário só reservado: falta o sinal de ${formatBRL(data.confirm.deposit.cents)}. Vai ${data.confirm.deposit.online ? "um link novo para pagar" : "a chave Pix"}.`
                      : data.confirm.confirmed
                        ? `${first} já confirmou: vai só o lembrete`
                        : "1º aviso, com 1 Confirmado · 2 Reagendar · 3 Cancelar"
                  }
                  status={
                    data.confirm.sentLabel
                      ? { tone: "ok", text: `Enviada ${data.confirm.sentLabel}` }
                      : data.confirm.autoLabel
                        ? { tone: "soft", text: `Sai sozinha ${data.confirm.autoLabel}` }
                        : data.confirm.confirmed
                          ? { tone: "ok", text: `${first} já confirmou` }
                          : { tone: "wait", text: "Não sai sozinha" }
                  }
                  sent={!!data.confirm.sentLabel}
                  sentLabel={data.confirm.sentLabel}
                  first={first}
                  {...{ busy, asking, blocked, preview: data.confirm.preview, showPreview: preview === "confirm" }}
                  onTogglePreview={() => setPreview(preview === "confirm" ? null : "confirm")}
                  onAsk={setAsking}
                  onSend={send}
                />
                <p className="text-center text-sm font-semibold text-muted">
                  Textos editáveis em{" "}
                  <Link href="/ajustes/mensagens" className="font-bold text-primary-text underline">
                    Ajustes › Mensagens
                  </Link>
                </p>
              </>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}

const TONE = {
  ok: "bg-ok-bg text-ok",
  wait: "bg-wait-bg text-wait",
  soft: "bg-soft text-primary-text",
} as const;

function Item({
  which,
  icon,
  tint,
  title,
  hint,
  status,
  sent,
  sentLabel,
  first,
  preview,
  showPreview,
  busy,
  asking,
  blocked,
  onTogglePreview,
  onAsk,
  onSend,
}: {
  which: Which;
  icon: "calendar" | "bell" | "pix";
  tint: "lavender" | "orange";
  title: string;
  hint: string;
  status: { tone: keyof typeof TONE; text: string };
  sent: boolean;
  sentLabel: string | null;
  first: string;
  preview: string | null;
  showPreview: boolean;
  busy: Which | null;
  asking: Which | null;
  blocked: boolean;
  onTogglePreview: () => void;
  onAsk: (w: Which | null) => void;
  onSend: (w: Which) => void;
}) {
  const sending = busy === which;
  const btn =
    "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-4 text-base font-bold disabled:opacity-60";
  return (
    <section className="glass grid gap-2.5 rounded-2xl p-4" aria-labelledby={`msg-${which}`}>
      <div className="flex items-center gap-3">
        <IconTile name={icon} tint={tint} />
        <div className="min-w-0">
          <h3 id={`msg-${which}`} className="text-base font-bold">
            {title}
          </h3>
          <p className="text-sm font-semibold text-muted">{hint}</p>
        </div>
      </div>
      <span className={`${chip} ${TONE[status.tone]}`}>
        <Icon name={status.tone === "ok" ? "check" : status.tone === "soft" ? "clock" : "alert"} size={16} />
        {status.text}
      </span>
      {preview ? (
        <>
          <button
            type="button"
            aria-expanded={showPreview}
            onClick={onTogglePreview}
            className="w-max min-h-11 text-left text-base font-bold text-primary-text"
          >
            {showPreview ? "Esconder mensagem" : "Ver mensagem"}
          </button>
          {showPreview ? (
            <p className="whitespace-pre-line rounded-xl bg-soft px-3 py-2.5 text-[15px] font-semibold leading-snug">
              {preview}
            </p>
          ) : null}
        </>
      ) : null}
      {asking === which ? (
        <div role="alertdialog" aria-labelledby={`ask-${which}`} className="grid gap-2 rounded-2xl bg-soft p-3">
          <p id={`ask-${which}`} className="text-base font-semibold">
            Mandar de novo? {first} já recebeu {sentLabel}.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => onSend(which)} className={`${btn} btn-tint`}>
              Reenviar
            </button>
            <button type="button" autoFocus onClick={() => onAsk(null)} className={`${btn} btn-glass`}>
              Voltar
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={blocked || !!busy}
          onClick={() => (sent ? onAsk(which) : onSend(which))}
          className={`${btn} ${sent ? "btn-glass" : "btn-tint"}`}
        >
          <Icon name={sent ? "refresh" : "message"} size={18} />
          {sending ? "Enviando…" : sent ? "Reenviar" : "Enviar agora"}
        </button>
      )}
    </section>
  );
}
