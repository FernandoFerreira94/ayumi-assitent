"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { notify } from "@/components/feedback/toast";
import { Icon, IconTile } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import { messageFor, type ErrorCode } from "@/lib/errors";
import type { AppointmentMessages } from "./appointment-messages";
import { loadAppointmentMessagesAction, sendAppointmentMessageAction } from "./actions";
import { READ_RECEIPT_NOTE, deliveryView, type Delivery, type DeliveryView } from "./delivery-state";
import { ChatSheet } from "./ChatSheet";
import { DeliveryTicks } from "./ui/DeliveryTicks";
import { PayoutChip } from "@/features/payments/ui/PayoutChip";
import { PixKeyLine } from "@/features/payments/ui/PixKeyLine";
import { RequestDepositItem } from "./ui/RequestDepositItem";
import { SendButton, sentToast, type SendState } from "./ui/SendButton";

type Which = "booking" | "confirm" | "deposit";

/** Fim do último envio, escrito embaixo do botão: o toast some e o botão volta ao normal em 2,5 s. */
type Outcome = { which: Which; ok: boolean; text: string };

/**
 * O WhatsApp confirma a entrega cerca de 1 s depois do envio, quando a folha já leu o status. Ela relê nestes
 * intervalos enquanto houver mensagem a caminho, e para (celular do cliente sem internet).
 */
const RECHECK_MS = [1500, 3000, 6000, 12000];

/** "entregue", "lida", "enviada, ainda não entregue"... para o resumo da linha (depois do assunto). */
function short(d: Delivery | null, g: "o" | "a"): string {
  switch (d) {
    case "pending":
      return "enviando";
    case "sent":
      return `enviad${g}, ainda não entregue`;
    case "delivered":
      return "entregue";
    case "read":
      return `lid${g}`;
    case "failed":
      return "não chegou";
    default:
      return `enviad${g}`;
  }
}

/**
 * Resumo da linha do cartão: o que falta chama atenção (amarelo); o resto fica em cinza. Os tiques são os da
 * mensagem mais nova que saiu (o pedido de confirmação, se já saiu; senão o agendamento).
 */
export function summary(m: AppointmentMessages): { text: string; warn: boolean; ticks: DeliveryView["ticks"] | null } {
  if (m.optedOut) return { text: "O cliente pediu para não receber (SAIR)", warn: true, ticks: null };
  if (m.whatsapp === "other") return { text: "WhatsApp desconectado", warn: true, ticks: null };
  if (!m.booking.sentLabel)
    return {
      text: m.booking.retryLabel ? "Agendamento falhou, tentando de novo" : "Agendamento não foi enviado",
      warn: true,
      ticks: null,
    };
  const booking = `Agendamento ${short(m.booking.delivery, "o")}`;
  if (m.booking.delivery === "failed") return { text: `${booking} ao cliente`, warn: true, ticks: "fail" };
  // Sinal pendente: o 2º item cobra o sinal, não pede confirmação
  const dep = m.confirm.deposit;
  const confirm = dep
    ? m.confirm.sentLabel
      ? `cobrança do sinal ${short(m.confirm.delivery, "a")}`
      : m.confirm.autoLabel
        ? `cobrança do sinal ${m.confirm.autoLabel}`
        : "sinal pendente"
    : m.confirm.confirmed
      ? "cliente confirmou"
      : m.confirm.sentLabel
        ? `confirmação ${short(m.confirm.delivery, "a")}`
        : m.confirm.autoLabel
          ? `confirmação ${m.confirm.autoLabel}`
          : "confirmação não sai sozinha";
  const last = m.confirm.sentLabel ? m.confirm.delivery : m.booking.delivery;
  return {
    text: `${booking} · ${confirm}`,
    warn: m.confirm.sentLabel ? m.confirm.delivery === "failed" : !!dep && !m.confirm.autoLabel,
    ticks: deliveryView(last).ticks,
  };
}

const chip = "inline-flex w-fit max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-bold";

/**
 * "Mensagens ao cliente" no cartão do agendamento (03/12): mensagem de agendamento e pedido de confirmação (1º aviso)
 * com o texto da Central, dizendo o que já saiu, quando, se falhou e quando sai sozinho, e "Enviar agora"/"Reenviar"
 * (reenviar pede um 2º toque). WhatsApp desconectado, SAIR e limite diário explicam e não enviam. "Pedir sinal" (21/12) quando o horário pendente não tem sinal pedido nem nada pago.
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
  const [result, setResult] = useState<{ which: Which; ok: boolean } | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [, start] = useTransition();
  const rechecks = useRef(0);

  useEffect(() => {
    if (!open || !data) return;
    const onTheWay = [data.booking.delivery, data.confirm.delivery].some((d) => d === "pending" || d === "sent");
    if (!onTheWay || rechecks.current >= RECHECK_MS.length) return;
    let gone = false;
    const t = setTimeout(() => {
      rechecks.current += 1;
      // Releitura silenciosa: se falhar, fica o que já está na tela
      loadAppointmentMessagesAction(id)
        .then((r) => {
          if (!gone && r.ok) setData(r.data);
        })
        .catch(() => {});
    }, RECHECK_MS[rechecks.current]);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [open, data, id]);

  // O resultado fica ~2,5 s no botão; o cleanup evita setState depois de fechar a folha
  useEffect(() => {
    if (!result) return;
    const t = setTimeout(() => setResult(null), 2500);
    return () => clearTimeout(t);
  }, [result]);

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
    setOutcome(null);
    rechecks.current = 0;
    if (next) load();
  }

  function send(which: Which, depositCents?: number) {
    const resend =
      which === "booking" ? !!data?.booking.sentLabel : which === "confirm" ? !!data?.confirm.sentLabel : false;
    setAsking(null);
    setResult(null);
    setOutcome(null);
    setBusy(which);
    start(async () => {
      const r = await sendAppointmentMessageAction(id, which, depositCents).catch(() => null);
      setBusy(null);
      if (!r || !r.ok) {
        const code = r ? r.code : "NETWORK";
        setResult({ which, ok: false });
        setOutcome({ which, ok: false, text: messageFor(code) });
        notify.error(
          code,
          code === "WHATSAPP_UNAVAILABLE" || code === "NETWORK" ? () => send(which, depositCents) : undefined,
        );
        if (
          code === "WHATSAPP_OFFLINE" ||
          code === "CLIENT_OPTED_OUT" ||
          code === "MESSAGE_JUST_SENT" ||
          code === "DEPOSIT_ALREADY_REQUESTED"
        )
          load();
        return;
      }
      setResult({ which, ok: true });
      const text = sentToast(which, resend, first, !!data?.confirm.deposit);
      setOutcome({ which, ok: true, text });
      notify.success(text);
      rechecks.current = 0;
      load();
    });
  }

  const s = data ? summary(data) : null;
  const blocked = !!data && (data.optedOut || data.whatsapp === "other");

  return (
    <Root direction={side} open={open} onOpenChange={onOpenChange}>
      <Botao como={Drawer.Trigger} className="btn-glass action-tile flex min-h-14 w-full min-w-0 items-center gap-3 rounded-2xl px-3 py-2 text-left">
        <IconTile name="message" tint="lavender" />
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold text-fg">Mensagens ao cliente</span>
          <span
            className={`flex min-w-0 items-start gap-1.5 text-sm font-semibold ${s?.warn ? "text-wait" : "text-muted"}`}
          >
            {s?.ticks ? (
              <span className={`mt-0.5 ${s.ticks === "read" ? "text-read" : ""}`}>
                <DeliveryTicks ticks={s.ticks} />
              </span>
            ) : null}
            <span className="min-w-0 break-words">{s ? s.text : "Agendamento e pedido de confirmação"}</span>
          </span>
        </span>
        <Icon name="arrowRight" size={18} className="text-muted" />
      </Botao>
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
                <Botao type="button" onClick={load} className="btn-glass min-h-11 rounded-full px-4 font-bold text-fg">
                  Tentar de novo
                </Botao>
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
                      ? sentStatus(data.booking.delivery, data.booking.sentLabel)
                      : data.booking.retryLabel
                        ? { tone: "wait", text: `Falhou, nova tentativa ${data.booking.retryLabel}` }
                        : { tone: "wait", text: "Não foi enviada" }
                  }
                  sent={!!data.booking.sentLabel}
                  sentLabel={data.booking.sentLabel}
                  first={first}
                  {...{
                    busy,
                    result,
                    outcome,
                    asking,
                    blocked,
                    preview: data.booking.preview,
                    showPreview: preview === "booking",
                  }}
                  onTogglePreview={() => setPreview(preview === "booking" ? null : "booking")}
                  onAsk={setAsking}
                  onSend={send}
                />
                <Item
                  which="confirm"
                  extra={
                    data.confirm.deposit ? (
                      <div className="grid gap-1">
                        {data.confirm.deposit.online ? <PayoutChip /> : null}
                        <PixKeyLine has={data.pixKey} />
                      </div>
                    ) : null
                  }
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
                      ? `${data.confirm.confirmed ? "Horário confirmado" : "Horário só reservado"}: falta o sinal de ${formatBRL(data.confirm.deposit.cents)}. Vai ${data.confirm.deposit.online ? "um link novo para pagar" : "a chave Pix"}.`
                      : data.confirm.confirmed
                        ? `${first} já confirmou: vai só o lembrete`
                        : "1º aviso, com 1 Confirmado · 2 Reagendar · 3 Cancelar"
                  }
                  status={
                    data.confirm.sentLabel
                      ? sentStatus(data.confirm.delivery, data.confirm.sentLabel)
                      : data.confirm.autoLabel
                        ? { tone: "soft", text: `Sai sozinha ${data.confirm.autoLabel}` }
                        : data.confirm.confirmed
                          ? { tone: "ok", text: `${first} já confirmou` }
                          : { tone: "wait", text: "Não sai sozinha" }
                  }
                  sent={!!data.confirm.sentLabel}
                  sentLabel={data.confirm.sentLabel}
                  first={first}
                  {...{
                    busy,
                    result,
                    outcome,
                    asking,
                    blocked,
                    preview: data.confirm.preview,
                    showPreview: preview === "confirm",
                  }}
                  onTogglePreview={() => setPreview(preview === "confirm" ? null : "confirm")}
                  onAsk={setAsking}
                  onSend={send}
                />
                {data.request ? (
                  <RequestDepositItem
                    suggestedCents={data.request.suggestedCents}
                    maxCents={data.request.maxCents}
                    canSend={data.request.canSend}
                    pixKey={data.pixKey}
                    blocked={blocked}
                    state={
                      busy === "deposit" ? "sending" : result?.which === "deposit" ? (result.ok ? "done" : "failed") : "idle"
                    }
                    onSend={(cents) => send("deposit", cents)}
                  />
                ) : null}
                {data.balance ? (
                  <div className="glass flex items-center gap-3 rounded-2xl px-4 py-3">
                    <p className="min-w-0 flex-1">
                      <span className="block font-bold">Saldo do pacote</span>
                      <span className="block text-sm font-semibold text-muted">
                        Abre a conversa com o texto pronto para você revisar
                      </span>
                    </p>
                    <ChatSheet
                      clientId={data.balance.clientId}
                      clientName={clientName}
                      phone={data.balance.phone}
                      nested
                      initialText={data.balance.text}
                      triggerClassName="btn-tint inline-flex min-h-11 shrink-0 items-center justify-center rounded-full px-4 text-sm font-bold"
                    >
                      Enviar saldo
                    </ChatSheet>
                  </div>
                ) : null}
                <p className="flex items-start gap-2 rounded-2xl bg-soft px-3 py-2.5 text-sm font-semibold text-muted">
                  <span className="mt-0.5 text-read">
                    <DeliveryTicks ticks="read" />
                  </span>
                  <span>
                    1 tique: o WhatsApp recebeu · 2 tiques: chegou no celular do cliente · azul: lida.{" "}
                    {READ_RECEIPT_NOTE}
                  </span>
                </p>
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
  read: "bg-read-bg text-read",
  wait: "bg-wait-bg text-wait",
  fail: "bg-fail-bg text-fail",
  soft: "bg-soft text-primary-text",
} as const;

type Status = { tone: keyof typeof TONE; text: string; ticks?: DeliveryView["ticks"] };

/** Chip de mensagem que saiu: situação real no WhatsApp + quando. */
function sentStatus(d: Delivery | null, when: string): Status {
  const v = deliveryView(d);
  return { tone: v.tone, text: `${v.text} · ${when}`, ticks: v.ticks };
}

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
  result,
  outcome,
  asking,
  blocked,
  onTogglePreview,
  onAsk,
  onSend,
  extra,
}: {
  which: Exclude<Which, "deposit">;
  icon: "calendar" | "bell" | "pix";
  tint: "lavender" | "orange";
  title: string;
  hint: string;
  status: Status;
  sent: boolean;
  sentLabel: string | null;
  first: string;
  preview: string | null;
  showPreview: boolean;
  busy: Which | null;
  result: { which: Which; ok: boolean } | null;
  outcome: Outcome | null;
  asking: Which | null;
  blocked: boolean;
  onTogglePreview: () => void;
  onAsk: (w: Which | null) => void;
  onSend: (w: Exclude<Which, "deposit">) => void;
  /** Linha a mais abaixo do título (ex.: por onde o sinal é recebido) */
  extra?: ReactNode;
}) {
  const state: SendState =
    busy === which ? "sending" : result?.which === which ? (result.ok ? "done" : "failed") : "idle";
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
      {extra}
      <span className={`${chip} ${TONE[status.tone]}`}>
        {status.ticks ? (
          <DeliveryTicks ticks={status.ticks} />
        ) : (
          <Icon name={status.tone === "ok" ? "check" : status.tone === "soft" ? "clock" : "alert"} size={16} />
        )}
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
            Mandar de novo? Já foi enviada para {first} {sentLabel}.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Botao type="button" onClick={() => onSend(which)} className={`${btn} btn-tint`}>
              Reenviar
            </Botao>
            <Botao type="button" autoFocus onClick={() => onAsk(null)} className={`${btn} btn-glass`}>
              Voltar
            </Botao>
          </div>
        </div>
      ) : (
        <SendButton
          state={state}
          sent={sent}
          disabled={blocked || !!busy}
          onClick={() => (sent ? onAsk(which) : onSend(which))}
        />
      )}
      {outcome?.which === which ? (
        <p
          data-testid={`msg-resultado-${which}`}
          className={`flex items-start justify-center gap-1.5 text-sm font-bold ${outcome.ok ? "text-ok" : "text-fail"}`}
        >
          <Icon name={outcome.ok ? "check" : "alert"} size={16} className="mt-0.5" />
          {outcome.text}
        </p>
      ) : null}
      <p role="status" aria-live="polite" className="sr-only">
        {state === "done" ? `Mensagem enviada para ${first}` : state === "failed" ? "Mensagem não foi enviada" : ""}
      </p>
    </section>
  );
}
