"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Conferencia, ConferenciaNoLugar } from "@/components/ui/Conferencia";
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
import { hourLabel, slotLabel } from "@/features/notifications/dia";
import { confirmIdentity } from "@/features/native/lock";
import { rescheduleNoticeToast, type RescheduleNoticeResult } from "@/features/messaging/reschedule-result";
import { walletNote } from "@/features/wallet/rules";
import { formatBRL, formatTime, todayStr, toInstant } from "@/lib/dates";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";
import { previewRecent, undoRecent } from "./actions";
import { conferenciaDoDesfazer } from "./conferencia-texto";
import { reasonSentence, type RecentAction } from "./rules";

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
  lugar,
  onToggle,
  onSettled,
  onChanged,
  onFolha,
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
  /** No sino a linha abre no lugar, com tudo dentro do card; na folha é a lista de sempre */
  lugar: "folha" | "sino";
  onToggle: () => void;
  onSettled: (outcome: Outcome) => void;
  onChanged: () => void;
  /** Só no sino: uma folha abriu (esconder o sino) ou fechou (voltar) */
  onFolha?: (aberta: boolean) => void;
  /** A folha abriu para desfazer esta linha: o resumo já vem na tela */
  autoAsk?: boolean;
}) {
  const t = useTranslations("painel");
  const titleId = useId();
  const [busy, setBusy] = useState<"undo" | "cancel" | null>(null);
  const [asking, setAsking] = useState<"undo" | "cancel" | null>(
    autoAsk && !readOnly && !source.blocked ? "undo" : null,
  );
  const sino = lugar === "sino";
  /** No sino o erro fica no card: o aviso flutuante ficaria atrás dele */
  const [failed, setFailed] = useState<ErrorCode | null>(null);
  const fail = (code: ErrorCode) => (sino ? setFailed(code) : notify.error(code));
  /** O horário mudou entre o resumo e o toque */
  const [changed, setChanged] = useState<string>();
  /** Decidido ao tocar em Cancelar: sem telefone ou depois do horário não há o que avisar */
  const [canTell, setCanTell] = useState(false);
  /** O segundo clique chega antes de a tela desabilitar o botão */
  const lock = useRef(false);
  const undoRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const headRef = useRef<HTMLButtonElement>(null);
  const itemRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!sino || !open) return;
    const t = setTimeout(() => itemRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }), 320);
    return () => clearTimeout(t);
  }, [sino, open]);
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
  const third = outcome ? null : [source.slot, sino ? "" : ago(new Date(source.at))].filter(Boolean).join(" · ");

  async function run<T>(kind: "undo" | "cancel", call: () => Promise<T>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(kind);
    setFailed(null);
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
        fail(res.code);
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
      if (!res.ok) fail(res.code);
      else {
        warnSync(res.data.sync);
        const told = res.data.told ? ". O cliente recebe o aviso no WhatsApp" : "";
        if (!sino) notify.success(`Agendamento cancelado${walletNote(res.data.wallet)}${told}`, undefined, undefined, "cancelou");
      }
      onChanged();
    });
  }

  async function confirm(id: string) {
    await run("cancel", async () => {
      const res = await orOffline(updateStatus(id, "confirmed", false));
      if (!res.ok) fail(res.code);
      else warnSync(res.data.sync);
      onChanged();
    });
  }

  const askUndo = () => {
    setChanged(undefined);
    setFailed(null);
    setAsking("undo");
  };

  const askCancel = () => {
    if (!appointment) return;
    setCanTell(appointment.hasPhone && toInstant(appointment.date, appointment.start).getTime() > Date.now());
    setAsking("cancel");
  };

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

  // As mesmas regiões nos dois lugares: resultado anunciado pelo leitor de tela e o aviso de mensagem que não saiu
  const result = (
    // Sempre montado: o leitor de tela só anuncia o que muda dentro de uma região que já existia
    <div role="status">
      {outcome ? <span className="sr-only">{`${outcome.message}, ${second}.`}</span> : null}
      {outcome?.warning ? (
        <p className="mx-3 mb-3 flex items-center gap-2 rounded-xl bg-wait-bg px-3 py-2 text-sm font-semibold text-wait">
          <Icon name="alert" size={18} />
          {outcome.warning}
        </p>
      ) : null}
    </div>
  );
  const conference = {
    titulo: label === "Refazer" ? "Refazer esta ação?" : "Desfazer esta ação?",
    estado: resumo.estado,
    erro: resumo.erro,
    aviso: changed,
    linhas: texto ? [{ label: "Ação", value: source.title }, ...texto.linhas] : [],
    efeitos: texto?.efeitos ?? [],
    caixa: texto?.caixa,
    confirmar: label,
    ocupado: busy === "undo",
    ocupadoLabel: label === "Refazer" ? "Refazendo…" : "Desfazendo…",
    danger: cancels,
    onConfirm: (tell: boolean) => undoId && resumo.dados && void undo(undoId, tell, resumo.dados.selo),
    onBack: closeAsk,
    onRetry: resumo.recarregar,
  };
  const pills = appointment ? (
    <div className="flex flex-wrap gap-1.5">
      <span className={`rounded-full px-2.5 py-1 text-[13px] font-bold ${STATUS_PILL[appointment.statusTone]}`}>
        {appointment.statusText}
      </span>
      {appointment.dueCents > 0 && !sino ? (
        <span className="rounded-full bg-soft px-2.5 py-1 text-[13px] font-bold text-primary-text">
          {formatBRL(appointment.dueCents)}{" "}{t("recentes.aReceber")}
        </span>
      ) : null}
    </div>
  ) : null;
  const ask =
    appointment && asking === "cancel" ? (
      <NotifyAsk
        danger
        title={`Cancelar o horário de ${appointment.clientName} às ${appointment.start}?`}
        confirmLabel="Cancelar horário"
        checkboxLabel={canTell ? undefined : null}
        onConfirm={(tell) => void cancel(appointment.id, tell)}
        onBack={closeAsk}
      />
    ) : null;
  const actions = appointment ? (
    <Actions
      appointment={appointment}
      busy={busy}
      sino={sino}
      cancelRef={cancelRef}
      onCancel={askCancel}
      onChanged={onChanged}
      onFolha={onFolha}
    />
  ) : null;

  if (sino) {
    const facts = appointment ? sinoFacts(appointment, source) : [];
    const primary =
      !readOnly && !action.blocked && undoId
        ? { text: busy === "undo" ? (label === "Refazer" ? "Refazendo…" : "Desfazendo…") : label, icon: "undo" as const, confirm: false }
        : !readOnly && appointment?.status === "pending_confirmation"
          ? { text: "Confirmar horário", icon: "check" as const, confirm: true }
          : null;
    return (
      <li ref={itemRef} className="glass min-w-0 rounded-2xl">
        <div className="flex items-center p-3">
          <button
            ref={headRef}
            data-ajuda=""
            type="button"
            aria-expanded={open}
            disabled={!!busy}
            onClick={() => {
              setAsking(null);
              setFailed(null);
              onToggle();
            }}
            className={HEAD}
          >
            {texts}
            <span className={`nt-seta ${open ? "is-aberta" : ""}`} aria-hidden="true">
              <Icon name="chevronRight" size={18} />
            </span>
          </button>
        </div>
        {result}
        <div className="nt-gaveta" data-aberta={open || undefined} inert={!open}>
          <div>
            {open ? (
              <div className="nt-corpo">
                {failed ? (
                  <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
                    {messageFor(failed)}
                  </p>
                ) : null}
                {asking === "undo" ? (
                  <ConferenciaNoLugar {...conference} />
                ) : asking === "cancel" ? (
                  ask
                ) : (
                  <>
                    {pills}
                    {facts.length ? (
                      <dl className="nt-fatos">
                        {facts.map((f) => (
                          <div key={f.label}>
                            <dt>{f.label}</dt>
                            <dd>{f.value}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}
                    {primary ? (
                      <Botao
                        type="button"
                        data-ajuda={primary.confirm ? "confirmar-no-sino" : ""}
                        disabled={!!busy}
                        onClick={() => (primary.confirm ? void confirm(appointment!.id) : askUndo())}
                        className="btn-tint flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-60"
                      >
                        <Icon name={primary.icon} size={18} />
                        {primary.text}
                      </Botao>
                    ) : null}
                    {readOnly ? null : actions}
                    {action.blocked && !readOnly ? <p className="nt-trava">{reasonSentence(action.blocked)}</p> : null}
                  </>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </li>
    );
  }

  return (
    <li className="glass min-w-0 rounded-2xl">
      <div className="flex items-center gap-2 p-3">
        {/* Linha de lote não abre nada: só é botão onde o toque faz algo */}
        {source.appointment ? (
          <button
            ref={headRef}
            type="button"
            aria-expanded={open && !!appointment}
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
            onClick={askUndo}
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-soft px-3 text-sm font-bold text-primary-text disabled:opacity-60"
          >
            <Icon name="undo" size={17} />
            {busy === "undo" ? (label === "Refazer" ? t("recentes.refazendo") : t("recentes.desfazendo")) : label}
          </button>
        ) : null}
      </div>
      {result}
      <Conferencia open={asking === "undo"} nested {...conference} />
      {open && appointment ? (
        <div className="grid gap-2 px-3 pb-3">
          {pills}
          {readOnly ? null : (ask ?? actions)}
        </div>
      ) : null}
    </li>
  );
}

/** Serviço, horário, valor e quando a pessoa fez: o que o card do sino mostra ao abrir. */
function sinoFacts(a: NonNullable<RecentAction["appointment"]>, source: RecentAction) {
  const now = new Date();
  const end = formatTime(new Date(toInstant(a.date, a.start).getTime() + a.minutes * 60_000));
  return [
    { label: "Serviço", value: a.serviceName },
    { label: "Horário", value: `${slotLabel(a.date, a.start, now)} às ${hourLabel(end)}` },
    ...(a.dueCents > 0 ? [{ label: "Valor", value: `${formatBRL(a.dueCents)} a receber` }] : []),
    { label: "Você marcou", value: ago(new Date(source.at)) },
  ];
}

/** Editar, Remarcar, WhatsApp e Cancelar conforme a situação; em vidro viram um corpo só, como no cartão. */
function Actions({
  appointment: a,
  busy,
  sino,
  cancelRef,
  onCancel,
  onChanged,
  onFolha,
}: {
  appointment: NonNullable<RecentAction["appointment"]>;
  busy: "undo" | "cancel" | null;
  sino: boolean;
  cancelRef: React.RefObject<HTMLButtonElement | null>;
  onCancel: () => void;
  onChanged: () => void;
  onFolha?: (aberta: boolean) => void;
}) {
  const t = useTranslations("painel");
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
          nested={!sino}
          triggerClassName={tile}
          onSaved={onChanged}
          onOpenChange={onFolha}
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
          nested={!sino}
          onOpenChange={onFolha}
          noPhone={!a.hasPhone}
          triggerClassName={a.status === "reschedule_requested" ? `${tile} is-highlight` : tile}
          onSaved={onChanged}
        />
      ) : null}
      {a.hasPhone ? (
        <button
          type="button"
          onClick={() => {
            onFolha?.(true);
            openConversation(a.clientId, "");
          }}
          className={`${tile} is-chat`}
        >
          <Icon name="chat" size={18} />
          {t("whatsapp")}
        </button>
      ) : null}
      {live ? (
        <button ref={cancelRef} type="button" onClick={onCancel} className={`${tile} is-danger`}>
          <Icon name="close" size={18} />
          {busy === "cancel" ? t("cancelando") : t("cancelar")}
        </button>
      ) : null}
    </>
  );

  // fieldset: trava os gatilhos das folhas junto com os botões enquanto a linha trabalha
  return (
    <fieldset disabled={!!busy} className="min-w-0">
      {glass ? (
        <div role="group" aria-label={t("acoesAtendimento")} data-glass-host="" className="vidro vidro-claro grupo-vidro">
          <Vidro parado />
          <div>{buttons}</div>
        </div>
      ) : (
        <div role="group" aria-label={t("acoesAtendimento")} className="grid auto-cols-fr grid-flow-col gap-2">
          {buttons}
        </div>
      )}
    </fieldset>
  );
}
