"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { Conferencia } from "@/components/ui/Conferencia";
import { conferirHorario } from "@/features/conferencia/actions";
import { efeitosDoStatus, linhasDoHorario, podeAvisar } from "@/features/conferencia/texto";
import { useConferencia } from "@/features/conferencia/useConferencia";
import { AppointmentHistorySheet } from "@/features/appointment-history/AppointmentHistorySheet";
import type { SyncResult } from "@/features/google/sync";
import { ChatGlyph, ChatSheet } from "@/features/messaging/ChatSheet";
import { ConcludeWithProductsSheet } from "@/features/consumption/ui/UsedProductsSection";
import { ClientMessagesSheet } from "@/features/messaging/ClientMessagesSheet";
import { askSaveDraft, FichaHint } from "@/features/fichas/ui/FichaHint";
import { cancelReturnPrompt, openReturnPrompt } from "@/features/returns/ReturnPrompt";
import { FixedActions } from "@/features/fixed-slots/FixedSheets";
import { formatBRL, formatShortDate, toInstant } from "@/lib/dates";
import { walletNote, type Outcome } from "@/features/wallet/rules";
import { sessionUseText, type SessionUse } from "@/features/wallet/session-use";
import { messageFor, type ActionResult } from "@/lib/errors";
import { firstName } from "@/lib/names";
import { orOffline } from "@/lib/or-offline";
import { confirmIdentity } from "@/features/native/lock";
import { openSell } from "@/features/sales/ui/open";
import { updateStatus } from "./actions";
import { useGlass } from "@/features/glass/useGlass";
import { Vidro } from "@/components/ui/Vidro";
import { dayShort } from "./day-short";
import { RescheduleOptions } from "./RescheduleOptions";
import { EditAppointmentSheet } from "./EditAppointmentSheet";
import { EditDetailsSheet } from "./EditDetailsSheet";
import { mainAction } from "./main-action";
import { canMarkNoShow, noShowHint } from "./no-show";
import type { PaymentView } from "./payment";
import { PaymentSheet } from "./PaymentSheet";
import { PixKeyLineFor } from "@/features/payments/ui/PixKeyLine";
import { OnlineDepositStatus } from "@/features/payments/ui/OnlineDepositStatus";
import { ScheduledLinkRow } from "@/features/payments/ui/ScheduledLinkRow";
import { warnSync } from "./sync-warning";
import type { Status } from "./schema";
import { statusLabel } from "./status-label";

export type CardTag = { label: string; tone: "wait" | "rosa" | "lav" | "azul" };

const TAG_TONE: Record<CardTag["tone"], string> = {
  wait: "bg-wait-bg text-wait",
  rosa: "bg-[var(--svc-rosa-soft)] text-[var(--svc-rosa-ink)]",
  lav: "bg-soft text-primary-text",
  azul: "bg-[var(--svc-azul-soft)] text-[var(--svc-azul-ink)]",
};

export const TagPill = ({ label, tone }: CardTag) => (
  <span className={`mr-1.5 inline-block rounded-full px-2 py-0.5 text-xs font-bold ${TAG_TONE[tone]}`}>{label}</span>
);

export function DateBadge({ day, time, date, late }: NonNullable<Props["dateBadge"]>) {
  return (
    <div
      className={`grid w-[84px] shrink-0 justify-items-center self-start rounded-2xl px-1 py-2.5 text-center ${
        late ? "bg-[var(--svc-rosa-soft)] text-[var(--svc-rosa-ink)]" : "bg-soft text-primary-text"
      }`}
    >
      <span className="text-[11px] font-bold uppercase tracking-wider">{day}</span>
      <span className="my-0.5 font-[family-name:var(--font-brand)] text-[28px] font-black leading-none">{time}</span>
      <span className="text-xs font-bold opacity-85">{date}</span>
    </div>
  );
}

type Props = {
  id: string;
  time: string;
  /** Dia (AAAA-MM-DD) e horário (HH:MM) do atendimento, para a folha de reagendar começar preenchida. */
  date: string;
  start: string;
  /** Duração atual em minutos (todos os serviços), para a folha de remarcar avisar da pausa. */
  minutes?: number;
  clientId: string;
  clientName: string;
  clientPhone: string;
  /** Respondeu SAIR: nada a avisar */
  optedOut?: boolean;
  serviceId: string;
  serviceName: string;
  price: string;
  /** Quem atende, para a folha de remarcar */
  professionalId?: string | null;
  status: Status;
  /** Quando a cliente pediu para cancelar (`reschedule_requested`); vazio = pedido de remarcar. */
  cancelAskedAt?: Date | null;
  /** Desconto dado e observação: ficam à vista para lembrar o motivo do valor. */
  discount?: { label: string; from: string; off: string; to?: string } | null;
  /** Extra do agendamento ("Hidratação" + R$ 20,00), já somado no valor */
  extra?: { label: string | null; value: string } | null;
  notes?: string | null;
  /** Nota que o cliente deu ao atendimento pelo link (1 a 5). Sem = não mostra. */
  stars?: number | null;
  /** Pagamento da cliente (selo que abre a folha de marcar). Sem = não mostra. */
  payment?: PaymentView | null;
  /** Sessão de pacote que este horário usa: selo "Pelo pacote · Sessão 3 de 6 · restam 3". */
  session?: SessionUse | null;
  /** Horário fixo ativo: selo "↻ fixo" e as ações da série. */
  fixed?: { slotId: string; label: string } | null;
  /** Já está dentro de uma folha (a da linha do dia): a conversa abre como folha aninhada. */
  inSheet?: boolean;
  /** Já passou (Pendências → Para fechar): a ação principal é Concluir, mesmo sem confirmação. */
  past?: boolean;
  /** Concluído sozinho pelo sistema: o cartão avisa para a dona conferir. */
  autoDone?: boolean;
  /** Pendências: bloco de data grande à esquerda; sem ele a data fica no título, como na Agenda. */
  dateBadge?: { day: string; time: string; date: string; late?: boolean };
  /** Pendências: etiqueta do tipo na linha do serviço. */
  tag?: CardTag;
  /** Marcado ou pedido pela Agenda automática: selo "Pela IA". */
  byAi?: boolean;
  /**
   * Chamado quando Cancelar, Faltou ou Concluir dá certo. A folha da agenda fecha aqui: com ela aberta,
   * o fundo do vaul fica por cima do toast e o Desfazer não recebe o toque.
   */
  onSettled?: () => void;
};

/** Mudanças que mostram Desfazer em vez do aviso simples. */
const UNDO_TEXT: Partial<Record<Status, string>> = {
  cancelled: "Agendamento cancelado",
  no_show: "Marcado como faltou",
  done: "Atendimento concluído",
};

/** Mudanças que mostram o resumo antes de gravar. */
type Conferida = "confirmed" | "cancelled" | "no_show";

const CONFERIR: Record<Conferida, { titulo: (nome: string) => string; botao: string; ocupado: string; danger?: boolean }> = {
  confirmed: { titulo: () => "Confirmar este horário?", botao: "Confirmar horário", ocupado: "Confirmando…" },
  cancelled: { titulo: () => "Cancelar este horário?", botao: "Cancelar horário", ocupado: "Cancelando…", danger: true },
  no_show: { titulo: (nome) => `Marcar que ${nome} faltou?`, botao: "Marcar falta", ocupado: "Salvando…" },
};

type Gravado = { sync: SyncResult; wallet: Outcome | null; told: boolean };

const LABEL: Record<Status, string> = {
  pending_confirmation: "Aguardando confirmação",
  confirmed: "Confirmado",
  cancelled: "Cancelado",
  done: "Concluído",
  no_show: "Faltou",
  reschedule_requested: "Quer remarcar",
};

export function AppointmentCard({
  id,
  time,
  date,
  start: startHHMM,
  minutes,
  clientId,
  clientName,
  clientPhone,
  optedOut = false,
  serviceId,
  serviceName,
  price,
  professionalId,
  status,
  cancelAskedAt = null,
  discount,
  extra,
  notes,
  stars,
  payment,
  session,
  fixed,
  inSheet = false,
  past = false,
  autoDone = false,
  dateBadge,
  tag,
  byAi = false,
  onSettled,
}: Props) {
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<Status | null>(null);
  const open = status === "pending_confirmation" || status === "confirmed" || status === "reschedule_requested";
  // Cancelar, Faltou e Confirmar mostram o resumo antes: só o último botão dele grava
  const [conferindo, setConferindo] = useState<Conferida | null>(null);
  const [aviso, setAviso] = useState<string>();
  const ler = useCallback(() => conferirHorario(id, conferindo!), [id, conferindo]);
  const conferencia = useConferencia(conferindo ? ler : null);
  // Faltou só depois do horário de início; o botão liga sozinho quando a hora chega
  const startsAt = toInstant(date, startHHMM);
  const startMs = startsAt.getTime();
  const [now, setNow] = useState(() => Date.now());
  const router = useRouter();
  // Sinal pago pelo Mercado Pago depois que a tela abriu: a faixa "Sinal pedido" e o "Aguardando confirmação" ficaram
  // velhos (o servidor já confirmou o horário). Some com a faixa na hora e busca a situação nova
  const [onlinePaid, setOnlinePaid] = useState(false);
  const stalePaid = onlinePaid && payment?.state === "deposit_requested";
  // O link agendado saiu pelo cartão: a cobrança do Mercado Pago passa a existir e a linha do tempo busca de novo
  const [linkSent, setLinkSent] = useState(0);
  useEffect(() => {
    if (stalePaid) router.refresh();
  }, [stalePaid, router]);
  const noShowOk = canMarkNoShow(startsAt, new Date(now));
  const action = mainAction({ status, past, startsAt, now: new Date(now), cancelAsked: !!cancelAskedAt });
  // Aviso de cancelamento só faz sentido antes do horário
  // Sem telefone (cliente do Instagram): nada para avisar no WhatsApp
  const canTell = !past && startMs > now && !!clientPhone;
  useEffect(() => {
    const wait = startMs - Date.now();
    // setTimeout não aguenta esperas longas; para outro dia a tela já terá sido aberta de novo
    if (wait <= 0 || wait > 24 * 3600_000) return;
    const t = setTimeout(() => setNow(Date.now()), wait + 500);
    return () => clearTimeout(t);
  }, [startMs]);

  function change(next: Status, undoTo?: Status, notifyClient = false) {
    setBusy(next);
    start(async () => {
      const res: ActionResult<Gravado> = await updateStatus(id, next, notifyClient);
      setBusy(null);
      if (!res.ok) {
        notify.error(res.code, () => change(next, undoTo, notifyClient));
        return;
      }
      feito(next, res.data, undoTo);
    });
  }

  function feito(next: Status, data: Gravado, undoTo?: Status) {
    warnSync(data.sync);
    // Cancelar, Faltou e Concluir trazem Desfazer (6 s)
    if (undoTo && UNDO_TEXT[next]) {
      onSettled?.();
      const undo = () => {
        cancelReturnPrompt(id);
        change(undoTo);
      };
      const told = data.told ? ". O cliente recebe o aviso no WhatsApp" : "";
      const toastId = notify.undoable(
        UNDO_TEXT[next] + walletNote(data.wallet) + told,
        undo,
        undefined,
        next === "done" ? "success" : "warning",
        next === "cancelled" ? "cancelou" : undefined,
      );
      // Concluiu: pergunta se já marca o retorno (só abre se o serviço tem retorno)
      if (next === "done") {
        openReturnPrompt({ appointmentId: id, undo, toastId });
        // Ficha fechada sem salvar: só oferece depois; concluir não espera por isso
        askSaveDraft(id, clientId);
      }
    } else {
      notify.success(LABEL[next]);
    }
  }

  // Algo mudou no servidor com a conferência aberta: o cartão atrás dela está velho
  const cartaoVelho = useRef(false);
  // O botão que abriu a conferência: é para ele que o foco volta
  const abridor = useRef<HTMLElement | null>(null);
  const devolver = useRef(false);
  function conferir(para: Conferida, botao: HTMLElement) {
    abridor.current = botao;
    setAviso(undefined);
    setConferindo(para);
  }
  function voltar() {
    devolver.current = true;
    setConferindo(null);
    // Recusado já na leitura: o cartão está velho
    if (conferencia.erro === messageFor("CHANGED")) cartaoVelho.current = true;
    // Só ao voltar: recarregar antes pode tirar o cartão da lista e levar junto a conferência e o aviso
    if (cartaoVelho.current) {
      cartaoVelho.current = false;
      router.refresh();
    }
  }
  // Depois do render: aberta, a conferência segura o foco dentro dela
  useEffect(() => {
    if (conferindo || !devolver.current) return;
    devolver.current = false;
    abridor.current?.focus();
  }, [conferindo]);

  /** `antes`: o status que o resumo conferiu. O do cartão pode estar velho, e o Desfazer voltaria para ele. */
  function confirmar(para: Conferida, antes: Status, selo: string, avisar: boolean) {
    // Já ocupado antes de chamar: o segundo toque de um toque duplo não grava de novo
    setBusy(para);
    setAviso(undefined);
    start(async () => {
      // Bloqueio por biometria do app: só o cancelamento pede; desfazer passa por `change` e não pede
      if (para === "cancelled" && !(await confirmIdentity("Cancelar o horário"))) {
        setBusy(null);
        return;
      }
      const res = await orOffline(updateStatus(id, para, avisar, selo));
      setBusy(null);
      if (!res.ok) {
        // Fica aberta: o aviso de baixo não recebe toque com a folha em cima
        setAviso(messageFor(res.code));
        if (res.code === "CHANGED") {
          cartaoVelho.current = true;
          conferencia.recarregar();
        }
        return;
      }
      // Fecha já na tela, antes de `onSettled`: o Desfazer precisa receber o toque
      flushSync(() => setConferindo(null));
      // A ação já revalida as telas: não há o que recarregar depois
      cartaoVelho.current = false;
      feito(para, res.data, para === "confirmed" ? undefined : antes);
    });
  }

  // Concluiu pela folha de produtos: mesmo toast e Desfazer do Concluir de um toque (reabrir devolve o estoque)
  function concluded(res: { debited: number; sync: SyncResult }) {
    warnSync(res.sync);
    onSettled?.();
    const undo = () => {
      cancelReturnPrompt(id);
      change("confirmed");
    };
    const used = res.debited > 0 ? `. ${res.debited === 1 ? "1 produto saiu" : `${res.debited} produtos saíram`} do estoque` : "";
    const toastId = notify.undoable(`${UNDO_TEXT.done}${used}`, undo, undefined, "success");
    openReturnPrompt({ appointmentId: id, undo, toastId });
    askSaveDraft(id, clientId);
    router.refresh();
  }

  const btn =
    "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-bold disabled:opacity-60";
  // Bloco com ícone em cima (WhatsApp, Editar, Remarcar): texto em preto, só o ícone colorido
  const tile =
    "btn-glass action-tile flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl px-1 text-sm font-bold disabled:opacity-60";
  // Reservado: pagamento pedido e ainda não pago; "Sinal recebido" (stalePaid) já não vale
  const label = statusLabel(
    {
      status,
      startsAt,
      depositRequestedCents: stalePaid ? null : (payment?.requestedCents ?? null),
      paidCents: payment?.paidCents ?? 0,
      cancelAskedAt,
    },
    new Date(now),
  );
  // Liquid Glass (só com a chave da conta): o pedido de remarcar aberto ganha o desenho aprovado em 24/12
  const glass = useGlass();
  const pedidoVidro = glass && status === "reschedule_requested" && !past;
  // As cinco ações em um corpo só; faltou e cancelado seguem só com o WhatsApp
  const grupoVidro = glass && (open || status === "done");
  const paymentRow = payment && !stalePaid && status !== "cancelled" && status !== "no_show" ? (
  <PaymentSheet
    id={id}
    clientName={clientName}
    price={price}
    payment={payment}
    nested={inSheet}
    canNotify={canTell && !optedOut}
    triggerClassName={`flex min-h-11 items-center gap-2 rounded-xl px-3 text-left text-sm font-bold ${
      payment.state === "unpaid"
        ? "bg-soft text-primary-text"
        : payment.state === "deposit" || payment.state === "deposit_requested"
          ? "bg-wait-bg text-wait"
          : "bg-ok-bg text-ok"
    }`}
  >
    <Icon
      name={
        payment.state === "unpaid" || payment.state === "deposit" || payment.state === "deposit_requested"
          ? "wallet"
          : "checkCircle"
      }
      size={18}
    />
    <span className="flex-1">{payment.label}</span>
    <span className="text-xs font-semibold opacity-80">
      {payment.state === "unpaid"
        ? "Marcar pago"
        : payment.state === "deposit"
          ? "Receber o resto"
          : payment.state === "deposit_requested"
            ? "Sinal recebido"
            : "Mudar"}
    </span>
  </PaymentSheet>
) : null;
  const reabrir = (
            <Botao
              type="button"
              disabled={pending}
              onClick={() => change("confirmed", "done")}
              className={`${btn} btn-tint w-full`}
            >
              <Icon name="undo" size={18} />
              {busy === "confirmed" ? "Reabrindo…" : "Reabrir horário"}
            </Botao>
  );
  const resumo = conferencia.dados;
  const texto = conferindo ? CONFERIR[conferindo] : null;
  const nome = firstName(clientName);
  // Aviso de cancelamento desligado em Ajustes: a caixa prometeria uma mensagem que não sai
  const caixa =
    conferindo === "cancelled" && resumo?.horario.cancelNoticeOn && podeAvisar(resumo.horario, new Date())
      ? `Avisar ${nome} no WhatsApp`
      : undefined;
  return (
    // grid-cols-1 = minmax(0, 1fr): texto longo de uma linha (truncate) não alarga o cartão além da tela
    <li className="glass grid min-w-0 grid-cols-1 gap-2 rounded-2xl px-4 py-3" aria-busy={pending}>
      <div className={dateBadge ? "flex gap-3" : "contents"}>
        {dateBadge ? <DateBadge {...dateBadge} /> : null}
        <div className={dateBadge ? "grid min-w-0 flex-1 content-start gap-1" : "contents"}>
          <div className="flex items-baseline justify-between gap-3">
            <p className="min-w-0 font-bold">
              {dateBadge || pedidoVidro ? null : (
                <>
                  <span className="text-primary-text">{time}</span> ·{" "}
                </>
              )}
              {clientName}
            </p>
            <p className="text-sm font-bold">{price}</p>
          </div>
          <p className="text-sm font-semibold text-muted">
            {tag ? <TagPill {...tag} /> : null}
            {byAi ? <TagPill label="Pela IA" tone="lav" /> : null}
            {label.reserved || pedidoVidro
              ? serviceName
              : `${serviceName} · ${status === "done" && autoDone ? "Concluído pelo sistema" : label.text}`}
          </p>
        </div>
      </div>
      {label.reserved ? (
        <p
          className="flex items-center gap-2 rounded-xl bg-wait-bg px-3 py-2 text-sm font-bold text-wait"
          style={{ boxShadow: "inset 3px 0 0 #e0a21a" }}
        >
          <Icon name="hourglass" size={18} />
          {label.text}
        </p>
      ) : null}
      {pedidoVidro ? null : paymentRow}
      {payment?.state === "deposit" && !stalePaid && status !== "cancelled" && status !== "no_show" ? (
        <div className="-mt-1 px-3">
          <PixKeyLineFor appointmentId={id} />
        </div>
      ) : null}
      {payment?.state === "deposit_requested" && !stalePaid && status === "pending_confirmation" ? (
        <ScheduledLinkRow key={`${id}-${startMs}`} appointmentId={id} date={date} onChanged={() => setLinkSent((n) => n + 1)} />
      ) : null}
      {payment &&
      (payment.state === "deposit_requested" ||
        payment.state === "deposit" ||
        (status === "done" && payment.state === "on_service")) &&
      status !== "cancelled" &&
      status !== "no_show" ? (
        <OnlineDepositStatus key={linkSent} appointmentId={id} canSend={open} onPaid={() => setOnlinePaid(true)} />
      ) : null}
      {session && status !== "cancelled" ? (
        <p
          className="flex items-center gap-2 rounded-xl bg-soft px-3 py-2 text-sm font-semibold text-primary-text"
          aria-label={`Pelo pacote ${session.name}: ${sessionUseText(session)}`}
        >
          <Icon name="ticket" size={18} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs text-muted">Pelo pacote {session.name}</span>
            <b className="text-base">
              {sessionUseText(session)}
              {session.due ? <span className="text-wait"> · {formatBRL(session.due)} a receber</span> : null}
            </b>
          </span>
        </p>
      ) : null}
      {fixed ? <FixedActions clientId={clientId} slot={fixed} nested={inSheet} onSettled={onSettled} /> : null}
      {discount ? (
        <p className="rounded-xl bg-ok-bg px-3 py-2 text-sm font-semibold text-ok">
          Desconto de {discount.label}: <s>{discount.from}</s> − {discount.off} = {discount.to ?? price}
        </p>
      ) : null}
      {extra ? (
        <p className="flex justify-between gap-3 rounded-xl bg-soft px-3 py-2 text-sm font-semibold">
          <span className="min-w-0 truncate">
            {extra.label ? (
              <>
                <span className="text-muted">Valor adicional: </span>
                {extra.label}
              </>
            ) : (
              "Valor adicional"
            )}
          </span>
          <span className="tabular-nums">+ {extra.value}</span>
        </p>
      ) : null}
      {notes ? (
        <p className="rounded-xl bg-soft px-3 py-2 text-sm font-semibold">
          <span className="text-muted">Observação: </span>
          {notes}
        </p>
      ) : null}
      {stars ? (
        <p className="flex items-center gap-2 rounded-xl bg-soft px-3 py-2 text-sm font-semibold">
          <span className="text-muted">Nota do cliente:</span>
          <span aria-hidden="true" className="tracking-wider text-wait">
            {"★".repeat(stars)}
            {"☆".repeat(5 - stars)}
          </span>
          <span className="ml-auto tabular-nums">{stars} de 5</span>
        </p>
      ) : null}
      {inSheet ? <FichaHint clientId={clientId} clientName={clientName} appointmentId={id} nested /> : null}
      {status === "reschedule_requested" && !past ? (
        <RescheduleOptions
          id={id}
          clientName={clientName}
          servico={serviceName}
          preco={price}
          noPhone={!clientPhone}
          optedOut={optedOut}
          onSettled={onSettled}
          cancelAsked={!!cancelAskedAt}
          current={{ date, time: startHHMM }}
          inSheet={inSheet}
          onKeep={action === "reschedule" ? () => change("confirmed") : undefined}
          keeping={busy === "confirmed"}
        />
      ) : null}
      {pedidoVidro ? paymentRow : null}
      {/* Ação principal grande; abaixo, todas as outras à vista (sem "Mais") */}
      {action === "confirm" ? (
        <Botao
          data-ajuda="confirmar-horario"
          type="button"
          disabled={pending}
          aria-haspopup="dialog"
          onClick={(e: React.MouseEvent<HTMLButtonElement>) => conferir("confirmed", e.currentTarget)}
          className={`${btn} btn-tint w-full`}
        >
          <Icon name="check" size={18} />
          {busy === "confirmed" ? "Confirmando…" : "Confirmar"}
        </Botao>
      ) : action === "reschedule" && !pedidoVidro ? (
        // Recusar o pedido: discreto e com a data, para não ser lido como aceitar o horário novo
        <Botao
          type="button"
          disabled={pending}
          onClick={() => change("confirmed")}
          className={`${btn} btn-glass w-full`}
        >
          {busy === "confirmed" ? "Salvando…" : `Manter ${dayShort(date)} às ${startHHMM}`}
        </Botao>
      ) : action === "cancel" ? (
        <Botao
          data-ajuda="cancelar-horario"
          type="button"
          disabled={pending}
          aria-haspopup="dialog"
          onClick={(e: React.MouseEvent<HTMLButtonElement>) => conferir("cancelled", e.currentTarget)}
          className={`${btn} btn-tint w-full`}
        >
          <Icon name="close" size={18} />
          {busy === "cancelled" ? "Cancelando…" : "Cancelar"}
        </Botao>
      ) : action === "conclude" ? (
        <Botao
          data-ajuda="concluir-horario"
          type="button"
          disabled={pending}
          onClick={() => change("done", status)}
          className={`${btn} btn-tint w-full`}
        >
          <Icon name="checkCircle" size={18} />
          {busy === "done" ? "Salvando…" : "Concluir"}
        </Botao>
      ) : null}
      {action === "conclude" ? (
        <ConcludeWithProductsSheet
          appointmentId={id}
          clientName={clientName}
          serviceName={serviceName}
          time={time}
          nested={inSheet}
          onConcluded={concluded}
          triggerClassName={`${btn} btn-glass w-full`}
        >
          <Icon name="box" size={18} />
          Concluir com produtos usados
        </ConcludeWithProductsSheet>
      ) : null}
      {/* Botão simples (sem vidro); no pedido de remarcar não entra: ali a decisão é o horário */}
      {status !== "cancelled" && status !== "no_show" && !pedidoVidro ? (
        <button type="button" onClick={() => openSell({ appointmentId: id })} className={`${btn} btn-glass w-full`}>
          <Icon name="coins" size={18} />
          Vender produto
        </button>
      ) : null}
      {glass && status === "done" && startMs > now ? reabrir : null}
      {grupoVidro ? (
        <div role="group" aria-label="Ações do atendimento" data-glass-host={inSheet ? "" : undefined} className="vidro vidro-claro grupo-vidro">
          {inSheet ? <Vidro parado /> : null}
          <div>
            <ChatSheet nested={inSheet} clientId={clientId} clientName={clientName} phone={clientPhone} triggerClassName="is-chat">
              <ChatGlyph />
              WhatsApp
            </ChatSheet>
            <EditDetailsSheet id={id} clientName={clientName} date={date} start={startHHMM} nested={inSheet} triggerClassName="" />
            {pedidoVidro ? (
              <AppointmentHistorySheet id={id} nested={inSheet} triggerClassName="" />
            ) : (
              <EditAppointmentSheet
                id={id}
                clientName={clientName}
                serviceId={serviceId}
                serviceName={serviceName}
                price={price}
                professionalId={professionalId}
                date={date}
                start={startHHMM}
                minutes={minutes}
                nested={inSheet}
                noPhone={!clientPhone}
                optedOut={optedOut}
                triggerClassName={status === "reschedule_requested" ? "is-highlight" : ""}
              />
            )}
          </div>
          <div className="is-linha">
            <button
              type="button"
              disabled={pending || !noShowOk}
              aria-describedby={noShowOk ? undefined : `falta-${id}`}
              aria-haspopup="dialog"
              onClick={(e) => conferir("no_show", e.currentTarget)}
            >
              <Icon name="userX" size={18} />
              {busy === "no_show" ? "Salvando…" : "Faltou"}
            </button>
            <button
              data-ajuda="cancelar-horario"
              type="button"
              disabled={pending}
              aria-haspopup="dialog"
              onClick={(e) => conferir("cancelled", e.currentTarget)}
              className="is-danger"
            >
              <Icon name="close" size={18} />
              {busy === "cancelled" ? "Cancelando…" : "Cancelar"}
            </button>
          </div>
        </div>
      ) : (
      <div className="grid grid-cols-3 gap-2">
        <ChatSheet
          nested={inSheet}
          clientId={clientId}
          clientName={clientName}
          phone={clientPhone}
          triggerClassName={`${tile} is-chat`}
        >
          <ChatGlyph />
          WhatsApp
        </ChatSheet>
        {/* Concluído: ajusta observação e duração; faltou/cancelado não tem o que editar */}
        {open || status === "done" ? (
          <EditDetailsSheet
            id={id}
            clientName={clientName}
            date={date}
            start={startHHMM}
            nested={inSheet}
            triggerClassName={tile}
          />
        ) : null}
        {open || status === "done" ? (
          <EditAppointmentSheet
            id={id}
            clientName={clientName}
            serviceId={serviceId}
            serviceName={serviceName}
            price={price}
            professionalId={professionalId}
            date={date}
            start={startHHMM}
            minutes={minutes}
            nested={inSheet}
            noPhone={!clientPhone}
            optedOut={optedOut}
            triggerClassName={`${tile}${status === "reschedule_requested" ? " is-highlight" : ""}`}
          />
        ) : null}
      </div>
      )}
      {/* Mensagem de agendamento e pedido de confirmação na mão (03/12): horário futuro, em aberto, com telefone */}
      {(status === "pending_confirmation" || status === "confirmed") && canTell ? (
        <ClientMessagesSheet
          id={id}
          clientName={clientName}
          when={`${formatShortDate(date)} · ${startHHMM} · ${serviceName}`}
          nested={inSheet}
        />
      ) : null}
      {grupoVidro ? (
        noShowOk ? null : (
          <p id={`falta-${id}`} className="px-1 text-xs font-semibold text-muted">
            Faltou: {noShowHint(startHHMM).toLowerCase()}
          </p>
        )
      ) : open || status === "done" ? (
        <>
          {/* Concluído (pelo sistema ou sem querer) ainda pode virar falta ou cancelamento */}
          <p className="mt-1 text-xs font-bold uppercase tracking-wide text-muted">
            {open ? "Se não acontecer" : "Trocar status"}
          </p>
          {status === "done" && startMs > now ? reabrir : null}
          <div className="grid grid-cols-2 gap-2">
            <Botao
              type="button"
              disabled={pending || !noShowOk}
              aria-describedby={noShowOk ? undefined : `falta-${id}`}
              aria-haspopup="dialog"
              onClick={(e: React.MouseEvent<HTMLButtonElement>) => conferir("no_show", e.currentTarget)}
              className={`${btn} btn-glass action-tile`}
            >
              <Icon name="userX" size={18} />
              {busy === "no_show" ? "Salvando…" : "Faltou"}
            </Botao>
            <Botao
              data-ajuda="cancelar-horario"
              type="button"
              disabled={pending}
              aria-haspopup="dialog"
              onClick={(e: React.MouseEvent<HTMLButtonElement>) => conferir("cancelled", e.currentTarget)}
              className={`${btn} btn-glass action-tile is-danger`}
            >
              <Icon name="close" size={18} />
              {busy === "cancelled" ? "Cancelando…" : "Cancelar"}
            </Botao>
          </div>
          {noShowOk ? null : (
            <p id={`falta-${id}`} className="text-xs font-semibold text-muted">
              Faltou: {noShowHint(startHHMM).toLowerCase()}
            </p>
          )}
        </>
      ) : null}
      <Conferencia
        open={!!conferindo}
        nested={inSheet}
        titulo={texto?.titulo(nome) ?? ""}
        estado={conferencia.estado}
        erro={conferencia.erro}
        aviso={aviso}
        linhas={resumo && conferindo ? linhasDoHorario(resumo.horario, conferindo) : []}
        efeitos={resumo && conferindo ? efeitosDoStatus(conferindo, resumo.horario, resumo.wallet) : []}
        caixa={caixa}
        confirmar={texto?.botao ?? ""}
        ocupado={!!conferindo && busy === conferindo}
        ocupadoLabel={texto?.ocupado}
        danger={texto?.danger}
        onConfirm={(avisar) => resumo && conferindo && confirmar(conferindo, resumo.horario.status, resumo.selo, avisar)}
        onBack={voltar}
        onRetry={conferencia.recarregar}
      />
      {pedidoVidro ? null : (
        <AppointmentHistorySheet id={id} nested={inSheet} triggerClassName={`${btn} btn-glass w-full`} />
      )}
    </li>
  );
}
