"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Conferencia } from "@/components/ui/Conferencia";
import { Icon } from "@/components/ui/Icon";
import { Vidro } from "@/components/ui/Vidro";
import { slotText } from "@/features/appointment-history/text";
import { updateStatus } from "@/features/appointments/actions";
import { EditAppointmentSheet } from "@/features/appointments/EditAppointmentSheet";
import { EditDetailsSheet } from "@/features/appointments/EditDetailsSheet";
import { NotifyAsk } from "@/features/appointments/NotifyAsk";
import type { StatusTone } from "@/features/appointments/status-label";
import { warnSync } from "@/features/appointments/sync-warning";
import { useConferencia } from "@/features/conferencia/useConferencia";
import { useGlass } from "@/features/glass/useGlass";
import { openConversation } from "@/features/messaging/ConversationHost";
import { confirmIdentity } from "@/features/native/lock";
import { rescheduleNoticeToast, type RescheduleNoticeResult } from "@/features/messaging/reschedule-result";
import { walletNote } from "@/features/wallet/rules";
import { formatBRL, todayStr, toInstant } from "@/lib/dates";
import { messageFor } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";
import { previewRecent, undoRecent } from "./actions";
import { conferenciaDoDesfazer } from "./conferencia-texto";
import type { RecentAction } from "./rules";

/** O resultado de um Desfazer ou Refazer, mostrado na própria linha. */
export type Outcome = {
  message: string;
  /** A ação que o toque criou: é ela que o próximo toque desfaz. null = não há como voltar */
  nextId: string | null;
  redone: boolean;
  /** Este toque cancelou o horário, e o próximo cancela: os dois se alternam a cada Desfazer/Refazer */
  cancelled: boolean;
  redoCancels: boolean;
  /** A mensagem marcada não chegou ao cliente */
  warning: string | null;
};

const NOT_SENT = "A mensagem não foi enviada ao cliente. Avise pelo WhatsApp.";

function notSent(
  res: { notice: RescheduleNoticeResult | null; booking: "sent" | "failed" | "skipped" | null },
  clientName: string,
): string | null {
  if (res.booking && res.booking !== "sent") return NOT_SENT;
  // "unchanged" = o cliente já conhece o horário; "none" = não havia nada pendente para sair
  if (!res.notice || ["sent", "unchanged", "none"].includes(res.notice)) return null;
  const t = rescheduleNoticeToast(res.notice, clientName);
  return t ? [t.title, t.description].filter(Boolean).join(". ") : NOT_SENT;
}

/** "agora", "há 2 min", "há 3 h" e, de outro dia, a hora. */
function ago(at: Date): string {
  const minutes = Math.floor((Date.now() - at.getTime()) / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  if (todayStr(at) === todayStr()) return `há ${Math.floor(minutes / 60)} h`;
  return slotText(at).split(" · ")[1]!;
}

const HEAD = "flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left";
const TONE = { plain: "bg-soft text-primary-text", ok: "bg-ok-bg text-ok", fail: "bg-fail-bg text-fail" };
export const STATUS_PILL: Record<StatusTone, string> = {
  ok: "bg-ok-bg text-ok",
  wait: "bg-wait-bg text-wait",
  fail: "bg-fail-bg text-fail",
  muted: "bg-soft text-muted",
};

export function RecentRow({
  source,
  list,
  next,
  outcome,
  appointment,
  readOnly,
  open,
  expandable,
  onToggle,
  onSettled,
  onChanged,
  onAsk,
  autoAsk = false,
}: {
  source: RecentAction;
  /** A lista na tela: quando muda, a recarga chegou */
  list: RecentAction[];
  /** A ação criada pelo último Desfazer/Refazer, quando a lista recarregada já a trouxe */
  next?: RecentAction;
  outcome?: Outcome;
  /** O horário como está agora; null no lote e enquanto a lista recarregada não chega */
  appointment: RecentAction["appointment"];
  readOnly: boolean;
  open: boolean;
  expandable: boolean;
  onToggle: () => void;
  onSettled: (outcome: Outcome) => void;
  onChanged: () => void;
  /** Na aba do sino o resumo não abre aqui: o diálogo modal cobriria a folha */
  onAsk?: () => void;
  /** A folha abriu para desfazer esta linha: o resumo já vem na tela */
  autoAsk?: boolean;
}) {
  const titleId = useId();
  const [busy, setBusy] = useState<"undo" | "cancel" | null>(null);
  const [asking, setAsking] = useState<"undo" | "cancel" | null>(
    autoAsk && !readOnly && !source.blocked ? "undo" : null,
  );
  /** O horário mudou entre o resumo e o toque */
  const [changed, setChanged] = useState<string>();
  /** Decidido ao tocar em Cancelar: sem telefone ou depois do horário não há o que avisar */
  const [canTell, setCanTell] = useState(false);
  /** O segundo clique chega antes de a tela desabilitar o botão */
  const lock = useRef(false);
  const undoRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const headRef = useRef<HTMLButtonElement>(null);
  /**
   * Pedido de devolver o foco, que vale uma vez. `until` = a lista que estava na tela ao agir: o botão focado ainda
   * pode sumir quando a recarregada chegar, então o pedido espera por ela
   */
  const refocus = useRef<{ target: typeof undoRef; until?: RecentAction[]; focused?: boolean } | null>(null);
  useEffect(() => {
    const request = refocus.current;
    if (busy || asking || !request) return;
    const waiting = request.until === list;
    if (waiting && request.focused) return;
    const head = headRef.current;
    const target = request.target.current ?? head;
    const active = document.activeElement;
    // Só com o foco perdido (no body ou na própria folha): nunca tira de onde a pessoa o pôs
    if (!active || (head && active !== head && active.contains(head))) target?.focus({ preventScroll: true });
    if (waiting) request.focused = true;
    else refocus.current = null;
  });

  // Depois de agir, a situação e o que dá para fazer vêm da ação nova
  const action = next ?? (outcome ? { ...source, asks: false, blocked: null } : source);
  const undoId = outcome ? outcome.nextId : source.id;
  const label = outcome && !outcome.redone ? "Refazer" : "Desfazer";
  // Enquanto a ação nova não chega, vale o que o último toque deixou anotado
  const cancels = next ? next.cancels : outcome ? outcome.redoCancels : source.cancels;
  const title = outcome?.message ?? source.title;
  const second = outcome ? (outcome.redone ? "refeito agora" : "desfeito agora") : source.detail || source.appointment?.serviceName;
  const third = outcome ? null : [source.slot, ago(new Date(source.at))].filter(Boolean).join(" · ");

  async function run<T>(kind: "undo" | "cancel", call: () => Promise<T>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(kind);
    if (kind === "cancel") setAsking(null);
    try {
      await call();
    } finally {
      lock.current = false;
      setBusy(null);
    }
  }

  // Cancelar um horário confirma quem está com o celular, seja no Cancelar, no Desfazer ou no Refazer
  const confirmCancel = () => confirmIdentity("Cancelar o horário");

  const ler = useCallback(() => previewRecent(undoId!), [undoId]);
  const resumo = useConferencia(asking === "undo" && undoId ? ler : null);
  const texto = resumo.dados ? conferenciaDoDesfazer(resumo.dados) : null;

  async function undo(id: string, notifyClient: boolean, selo: string) {
    if (cancels && !(await confirmCancel())) return;
    await run("undo", async () => {
      refocus.current = { target: undoRef, until: list };
      const res = await orOffline(undoRecent(id, notifyClient, selo));
      if (!res.ok) {
        // O resumo fica na tela e recarrega com os dados de agora
        if (res.code === "CHANGED") {
          setChanged(messageFor(res.code));
          return resumo.recarregar();
        }
        setAsking(null);
        notify.error(res.code);
        return onChanged();
      }
      setAsking(null);
      warnSync(res.data.sync);
      onSettled({
        message: res.data.message,
        nextId: res.data.redoId,
        redone: !!outcome && !outcome.redone,
        cancelled: cancels,
        redoCancels: outcome ? outcome.cancelled : source.appointment?.status === "cancelled",
        warning: notSent(res.data, source.appointment?.clientName ?? ""),
      });
    });
  }

  async function cancel(id: string, notifyClient: boolean) {
    if (!(await confirmCancel())) return;
    await run("cancel", async () => {
      refocus.current = { target: cancelRef, until: list };
      const res = await orOffline(updateStatus(id, "cancelled", notifyClient));
      if (!res.ok) notify.error(res.code);
      else {
        warnSync(res.data.sync);
        const told = res.data.told ? ". O cliente recebe o aviso no WhatsApp" : "";
        notify.success(`Agendamento cancelado${walletNote(res.data.wallet)}${told}`, undefined, undefined, "cancelou");
      }
      onChanged();
    });
  }

  const closeAsk = () => {
    refocus.current = { target: asking === "cancel" ? cancelRef : undoRef };
    setAsking(null);
  };

  const texts = (
    <>
      <span
        aria-hidden="true"
        className={`grid size-10 shrink-0 place-items-center rounded-xl ${TONE[outcome ? "plain" : source.tone]}`}
      >
        <Icon name={outcome ? "undo" : source.icon} size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <b id={titleId} className="block text-base leading-snug">
          {title}
        </b>
        {second ? <span className="block text-sm font-semibold text-muted">{second}</span> : null}
        {third ? <span className="block text-sm font-semibold text-muted">{third}</span> : null}
      </span>
    </>
  );

  return (
    <li className="glass min-w-0 rounded-2xl">
      <div className="flex items-center gap-2 p-3">
        {/* Linha de lote não abre nada: só é botão onde o toque faz algo (na aba do sino ele abre a folha) */}
        {source.appointment || !expandable ? (
          <button
            ref={headRef}
            type="button"
            aria-expanded={expandable && source.appointment ? open && !!appointment : undefined}
            disabled={!!busy}
            onClick={() => {
              setAsking(null);
              onToggle();
            }}
            className={HEAD}
          >
            {texts}
          </button>
        ) : (
          <div className={HEAD}>{texts}</div>
        )}
        {readOnly ? null : action.blocked ? (
          <span className="max-w-24 shrink-0 text-right text-[13px] font-semibold text-muted">{action.blocked}</span>
        ) : undoId ? (
          <button
            ref={undoRef}
            type="button"
            disabled={!!busy}
            aria-describedby={titleId}
            aria-haspopup="dialog"
            onClick={() => {
              if (onAsk) return onAsk();
              setChanged(undefined);
              setAsking("undo");
            }}
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-soft px-3 text-sm font-bold text-primary-text disabled:opacity-60"
          >
            <Icon name="undo" size={17} />
            {busy === "undo" ? (label === "Refazer" ? "Refazendo…" : "Desfazendo…") : label}
          </button>
        ) : null}
      </div>
      {/* Sempre montado: o leitor de tela só anuncia o que muda dentro de uma região que já existia */}
      <div role="status">
        {outcome ? <span className="sr-only">{`${outcome.message}, ${second}.`}</span> : null}
        {outcome?.warning ? (
          <p className="mx-3 mb-3 flex items-center gap-2 rounded-xl bg-wait-bg px-3 py-2 text-sm font-semibold text-wait">
            <Icon name="alert" size={18} />
            {outcome.warning}
          </p>
        ) : null}
      </div>
      {onAsk ? null : (
        <Conferencia
          open={asking === "undo"}
          nested
          titulo={label === "Refazer" ? "Refazer esta ação?" : "Desfazer esta ação?"}
          estado={resumo.estado}
          erro={resumo.erro}
          aviso={changed}
          linhas={texto ? [{ label: "Ação", value: source.title }, ...texto.linhas] : []}
          efeitos={texto?.efeitos ?? []}
          caixa={texto?.caixa}
          confirmar={label}
          ocupado={busy === "undo"}
          ocupadoLabel={label === "Refazer" ? "Refazendo…" : "Desfazendo…"}
          danger={cancels}
          onConfirm={(tell) => undoId && resumo.dados && void undo(undoId, tell, resumo.dados.selo)}
          onBack={closeAsk}
          onRetry={resumo.recarregar}
        />
      )}
      {open && appointment ? (
        <div className="grid gap-2 px-3 pb-3">
          <div className="flex flex-wrap gap-1.5">
            <span className={`rounded-full px-2.5 py-1 text-[13px] font-bold ${STATUS_PILL[appointment.statusTone]}`}>
              {appointment.statusText}
            </span>
            {appointment.dueCents > 0 ? (
              <span className="rounded-full bg-soft px-2.5 py-1 text-[13px] font-bold text-primary-text">
                {formatBRL(appointment.dueCents)} a receber
              </span>
            ) : null}
          </div>
          {readOnly ? null : asking === "cancel" ? (
            <NotifyAsk
              danger
              title={`Cancelar o horário de ${appointment.clientName} às ${appointment.start}?`}
              confirmLabel="Cancelar horário"
              checkboxLabel={canTell ? undefined : null}
              onConfirm={(tell) => void cancel(appointment.id, tell)}
              onBack={closeAsk}
            />
          ) : (
            <Actions
              appointment={appointment}
              busy={busy}
              cancelRef={cancelRef}
              onCancel={() => {
                setCanTell(appointment.hasPhone && toInstant(appointment.date, appointment.start).getTime() > Date.now());
                setAsking("cancel");
              }}
              onChanged={onChanged}
            />
          )}
        </div>
      ) : null}
    </li>
  );
}

/** Editar, Remarcar, WhatsApp e Cancelar conforme a situação; em vidro viram um corpo só, como no cartão. */
function Actions({
  appointment: a,
  busy,
  cancelRef,
  onCancel,
  onChanged,
}: {
  appointment: NonNullable<RecentAction["appointment"]>;
  busy: "undo" | "cancel" | null;
  cancelRef: React.RefObject<HTMLButtonElement | null>;
  onCancel: () => void;
  onChanged: () => void;
}) {
  const glass = useGlass();
  const live = a.status === "pending_confirmation" || a.status === "confirmed" || a.status === "reschedule_requested";
  const editable = live || a.status === "done";
  if (!editable && !a.hasPhone) return null;
  const tile = glass
    ? ""
    : "btn-glass action-tile flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl px-1 text-sm font-bold disabled:opacity-60";

  const buttons = (
    <>
      {editable ? (
        <EditDetailsSheet
          id={a.id}
          clientName={a.clientName}
          date={a.date}
          start={a.start}
          nested
          triggerClassName={tile}
          onSaved={onChanged}
        />
      ) : null}
      {live ? (
        <EditAppointmentSheet
          id={a.id}
          clientName={a.clientName}
          serviceId={a.serviceId}
          serviceName={a.serviceName}
          date={a.date}
          start={a.start}
          minutes={a.minutes}
          nested
          noPhone={!a.hasPhone}
          triggerClassName={a.status === "reschedule_requested" ? `${tile} is-highlight` : tile}
          onSaved={onChanged}
        />
      ) : null}
      {a.hasPhone ? (
        <button type="button" onClick={() => openConversation(a.clientId, "")} className={`${tile} is-chat`}>
          <Icon name="chat" size={18} />
          WhatsApp
        </button>
      ) : null}
      {live ? (
        <button ref={cancelRef} type="button" onClick={onCancel} className={`${tile} is-danger`}>
          <Icon name="close" size={18} />
          {busy === "cancel" ? "Cancelando…" : "Cancelar"}
        </button>
      ) : null}
    </>
  );

  // fieldset: trava os gatilhos das folhas junto com os botões enquanto a linha trabalha
  return (
    <fieldset disabled={!!busy} className="min-w-0">
      {glass ? (
        <div role="group" aria-label="Ações do atendimento" data-glass-host="" className="vidro vidro-claro grupo-vidro">
          <Vidro parado />
          <div>{buttons}</div>
        </div>
      ) : (
        <div role="group" aria-label="Ações do atendimento" className="grid auto-cols-fr grid-flow-col gap-2">
          {buttons}
        </div>
      )}
    </fieldset>
  );
}
