/** Lista "o que eu fiz": regras puras que juntam as linhas do banco, dão título e dizem se ainda dá para desfazer. */
import type { IconName } from "@/components/ui/Icon";
import { professionalName, slotText, type EventKind, type EventRow } from "@/features/appointment-history/text";
import { METHOD_LABEL, type PaymentMethod } from "@/features/appointments/payment";
import type { Status } from "@/features/appointments/schema";
import { statusLabel, type StatusTone } from "@/features/appointments/status-label";
import { formatBRL, todayStr } from "@/lib/dates";

export const UNDO_WINDOW_MS = 24 * 3_600_000;
export const LIST_DAYS = 7;
export const LIST_MAX = 30;
export const PILL_MS = 5 * 60_000;

export type BlockReason = "busy" | "changed" | "expired" | "answered" | "batch" | "corrected" | "spent";
export const REASON_TEXT: Record<BlockReason, string> = {
  busy: "Horário já ocupado",
  changed: "Mudou de novo depois",
  expired: "Mais de 24 h",
  answered: "Pedido já respondido",
  batch: "Vários de uma vez",
  corrected: "Pagamento corrigido",
  spent: "Crédito já usado",
};

/** O motivo do bloqueio em uma frase, para o card do sino. */
export const reasonSentence = (text: string): string =>
  text === REASON_TEXT.expired
    ? "Não dá mais para desfazer: passou de 24 h."
    : `Não dá para desfazer: ${text.charAt(0).toLowerCase()}${text.slice(1)}.`;

export type PaymentRow = {
  id: string;
  appointmentId: string;
  amountCents: number;
  method: PaymentMethod | null;
  createdAt: Date;
  reversed: boolean;
  corrected: boolean;
  /** Mudanças do horário depois do pagamento, de qualquer autor; a aprovação do link conta mesmo no mesmo instante */
  later: Pick<EventRow, "kind" | "authorKind">[];
  /** Entrou outro pagamento no horário depois deste */
  paidLater: boolean;
};

export type ApptState = {
  id: string;
  clientId: string;
  clientName: string;
  hasPhone: boolean;
  serviceId: string;
  serviceName: string;
  professionalId: string | null;
  startsAt: Date;
  /** Fim do atendimento em si: a duração é `endsAt - startsAt` */
  endsAt: Date;
  /** `endsAt` mais o intervalo depois do atendimento: até onde o horário ocupa a agenda */
  blockedUntil: Date;
  status: Status;
  lastEventId: number;
  /** Última mensagem enviada ao cliente sobre este horário */
  lastToldAt: Date | null;
  depositRequestedCents: number | null;
  /** Pago no extrato, contando a sessão do pacote */
  paidCents: number;
  /** Marcado pelo link público: pode ter esperado a aprovação de quem atende */
  viaLink: boolean;
  /** Cancelado ou falta cujo crédito o cliente já gastou */
  creditSpent: boolean;
};

/** Linhas do mesmo horário gravadas na mesma transação; num lote, os eventos de todos os horários. */
/** `undidPayment`: o horário voltou a aguardar na mesma transação que anulou um pagamento dele */
export type ActionEvent = EventRow & { undidPayment?: boolean };
export type RawAction = { id: string; at: Date; appointmentId: string; events: ActionEvent[]; payment: PaymentRow | null };
/** Faixa ocupada da agenda (com o intervalo depois); o `end` não é o fim do atendimento. */
export type Span = { start: Date; end: Date; professionalId: string | null; appointmentId?: string };

export type RecentAction = {
  id: string;
  at: string;
  title: string;
  detail: string;
  slot: string;
  icon: IconName;
  tone: "plain" | "ok" | "fail";
  /** Texto pronto do motivo */
  blocked: string | null;
  asks: boolean;
  /** Desfazer cancela o horário (pede biometria) */
  cancels: boolean;
  /** null na linha "vários de uma vez" */
  appointment: {
    id: string;
    clientId: string;
    clientName: string;
    hasPhone: boolean;
    serviceId: string;
    serviceName: string;
    date: string;
    start: string;
    minutes: number;
    status: Status;
    statusText: string;
    statusTone: StatusTone;
    dueCents: number;
  } | null;
};

export const appointmentCount = (a: RawAction) => new Set(a.events.map((e) => e.appointmentId)).size;
export const isBatch = (a: RawAction) => appointmentCount(a) > 1;

const newest = (a: RawAction) => a.events.at(-1)?.id ?? 0;

export function groupActions(events: readonly ActionEvent[], payments: readonly PaymentRow[]): RawAction[] {
  const byKey = new Map<string, RawAction>();
  const keyOf = (r: { appointmentId: string; createdAt: Date }) => `${r.appointmentId}|${r.createdAt.getTime()}`;
  for (const e of [...events].sort((x, y) => x.id - y.id)) {
    const key = keyOf(e);
    const a = byKey.get(key) ?? { id: "", at: e.createdAt, appointmentId: e.appointmentId, events: [], payment: null };
    a.events.push(e);
    a.id = `e:${e.id}`;
    byKey.set(key, a);
  }
  const actions = [...byKey.values()];
  // Onde cada ação entra entre as do mesmo instante: pagamento separado fica junto do horário dele
  const rank = new Map(actions.map((a) => [a, newest(a)]));
  for (const p of payments) {
    const a = byKey.get(keyOf(p));
    // Só o pagamento que confirmou o horário é a mesma ação: marcar já pago continua sendo "Marcou"
    if (a && !a.payment && a.events.every((e) => e.kind === "confirmed")) {
      a.payment = p;
      a.id = `p:${p.id}`;
    } else {
      const own = { id: `p:${p.id}`, at: p.createdAt, appointmentId: p.appointmentId, events: [], payment: p };
      rank.set(own, a ? newest(a) : 0);
      actions.push(own);
    }
  }
  // Empate em tudo: os eventos vêm antes do pagamento
  return mergeBatches(actions).sort(
    (x, y) =>
      y.at.getTime() - x.at.getTime() ||
      (rank.get(y) ?? newest(y)) - (rank.get(x) ?? newest(x)) ||
      y.events.length - x.events.length,
  );
}

/**
 * Deixa eventos e pagamentos valendo a partir do mesmo instante. Cada lista (da mais nova para a mais antiga) que
 * chegou ao limite vem inteira até o instante do corte; a outra perde o que for mais antigo que ele, senão uma ação
 * apareceria só com os eventos ou só com o pagamento.
 */
export function wholeWindow<E extends { createdAt: Date }, P extends { createdAt: Date }>(
  events: E[],
  payments: P[],
  max: number,
): [E[], P[]] {
  const cut = Math.max(0, ...[events, payments].filter((l) => l.length >= max).map((l) => l.at(-1)!.createdAt.getTime()));
  const inside = (r: { createdAt: Date }) => r.createdAt.getTime() >= cut;
  return [events.filter(inside), payments.filter(inside)];
}

/** Mesmo instante e mesmo último tipo em horários diferentes (horário fixo, Concluir todos) = uma linha só. */
function mergeBatches(actions: RawAction[]): RawAction[] {
  const groups = new Map<string, RawAction[]>();
  for (const a of actions) {
    // Pagamento sem evento não tem tipo: cada um continua na sua linha
    const kind = a.events.at(-1)?.kind;
    const key = kind ? `${a.at.getTime()}|${kind}` : a.id;
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  return [...groups.values()].map((group) => {
    if (group.length === 1) return group[0]!;
    const events = group.flatMap((a) => a.events).sort((x, y) => x.id - y.id);
    const last = events.at(-1)!;
    return { id: `e:${last.id}`, at: last.createdAt, appointmentId: last.appointmentId, events, payment: null };
  });
}

const moveOf = (a: RawAction) => a.events.find((e) => e.kind === "moved" || e.kind === "professional_changed");

/** Sair de cancelado direto para concluído ou falta grava `reopened`; para quem fez, concluiu ou marcou falta. */
const shownKind = (e: EventRow): EventKind =>
  e.kind === "reopened" && (e.toStatus === "done" || e.toStatus === "no_show") ? e.toStatus : e.kind;

/** O tipo que dá nome à ação quando a transação gravou mais de um (mudar e confirmar juntos = mudança). */
export function primaryKind(a: RawAction): EventKind | null {
  const e = moveOf(a) ?? a.events.find((x) => x.kind === "created") ?? a.events.at(-1);
  return e ? shownKind(e) : null;
}

/**
 * O que desfazer faz: anular o pagamento, cancelar o que marcou, voltar de lugar ou voltar a situação.
 * Decide pelo que a ação gravou, não pelo nome dela: `reopened` pode ter terminado em concluído ou falta.
 */
export type UndoKind = "payment" | "cancel" | "move" | "status";
export function undoKind(a: RawAction): UndoKind {
  if (a.payment) return "payment";
  if (moveOf(a)) return "move";
  return a.events[0]!.kind === "created" ? "cancel" : "status";
}

/** Horário para onde voltaria; null se desfazer não muda de lugar. */
export function returnSpan(a: RawAction, s: ApptState): Span | null {
  if (a.payment) return null;
  const move = moveOf(a);
  if (move) {
    const start = move.fromStartsAt ?? s.startsAt;
    return {
      start,
      end: new Date(start.getTime() + (s.blockedUntil.getTime() - s.startsAt.getTime())),
      professionalId: move.fromProfessionalId ?? s.professionalId,
      appointmentId: s.id,
    };
  }
  return primaryKind(a) === "cancelled"
    ? { start: s.startsAt, end: s.blockedUntil, professionalId: s.professionalId, appointmentId: s.id }
    : null;
}

const overlaps = (target: Span, other: Span) =>
  other.start < target.end &&
  other.end > target.start &&
  (other.professionalId === null || other.professionalId === target.professionalId) &&
  (other.appointmentId === undefined || other.appointmentId !== target.appointmentId);

function changedSince(a: RawAction, s: ApptState): boolean {
  if (a.payment?.reversed) return true;
  const last = a.events.at(-1);
  if (!last) return s.status === "cancelled" || s.status === "no_show";
  // O aviso de horário novo (SCHEDULE_RESET, reschedule-send.ts) volta o confirmado arrastado para aguardar
  // confirmação segundos depois, sem registro e mesmo com o aviso desligado: não é outra pessoa mexendo
  const resetByNotice = last.kind === "moved" && last.toStatus === "confirmed" && s.status === "pending_confirmation";
  return (
    last.id !== s.lastEventId ||
    last.toStartsAt.getTime() !== s.startsAt.getTime() ||
    last.toProfessionalId !== s.professionalId ||
    (last.toStatus !== s.status && !resetByNotice)
  );
}

/**
 * O que veio depois de um pagamento. Só há uma mudança que é consequência dele: o sistema confirmar o horário ao
 * enviar o "Recebi seu sinal". Aí desfazer volta a aguardar; na dúvida, trava.
 */
function afterPayment(p: PaymentRow, s: ApptState): BlockReason | null {
  if (!p.later.length) return null;
  if (p.later.some((e) => e.kind === "approved" || e.kind === "refused")) return "answered";
  const [first, ...others] = p.later;
  const signal = s.depositRequestedCents;
  const bySignal =
    !others.length &&
    first!.kind === "confirmed" &&
    first!.authorKind === "system" &&
    !p.paidLater &&
    s.status === "confirmed" &&
    signal !== null &&
    s.paidCents >= signal &&
    s.paidCents - p.amountCents < signal;
  if (!bySignal) return "changed";
  // Pedido do link confirmado pelo sistema não grava "approved": pode ter sido a resposta ao pedido
  return s.viaLink ? "answered" : null;
}

/** A confirmação que o próprio pagamento provocou depois; desfazer volta a aguardar junto. */
export const confirmedBySignal = (a: RawAction) => !!a.payment?.later.length;

const lostSlot = (status: Status | null) => status === "cancelled" || status === "no_show";

/** Desfazer tira de cancelado ou falta: o crédito que o horário deu sai do cliente. */
const returnsCredit = (a: RawAction, s: ApptState) =>
  undoKind(a) === "status" && lostSlot(s.status) && !lostSlot(a.events[0]!.fromStatus as Status | null);

export function blockReason(a: RawAction, s: ApptState, busy: readonly Span[], now: Date): BlockReason | null {
  if (isBatch(a)) return "batch";
  if (a.events.some((e) => e.kind === "approved" || e.kind === "refused")) return "answered";
  // Mover apaga as preferências do pedido de troca (SCHEDULE_RESET): não dá para voltar ao que era
  if (a.events[0]?.fromStatus === "reschedule_requested" && a.events.some((e) => e.kind === "moved")) return "answered";
  const after = a.payment ? afterPayment(a.payment, s) : null;
  if (after === "answered") return after;
  // Voltar a aguardar por um pagamento desfeito: desfazer confirmaria o horário sem o dinheiro
  if (a.payment?.corrected || a.events.some((e) => e.undidPayment)) return "corrected";
  if (now.getTime() - a.at.getTime() > UNDO_WINDOW_MS) return "expired";
  if (after || changedSince(a, s)) return "changed";
  if (s.creditSpent && returnsCredit(a, s)) return "spent";
  const target = returnSpan(a, s);
  return target && busy.some((b) => overlaps(target, b)) ? "busy" : null;
}

/** Desfazer deve perguntar se avisa o cliente? Pagamento nunca: anular não manda mensagem. */
export function asksNotice(a: RawAction, s: ApptState, now: Date): boolean {
  return (
    !a.payment &&
    !isBatch(a) &&
    a.events.some((e) => e.kind === "created" || e.kind === "moved" || e.kind === "cancelled") &&
    s.startsAt > now &&
    s.hasPhone &&
    s.lastToldAt !== null &&
    s.lastToldAt >= a.at
  );
}

/** Desfazer esta ação cancela o horário (marcou, ou tirou de cancelado). */
export function undoCancels(a: RawAction): boolean {
  if (a.payment || isBatch(a)) return false;
  const kind = primaryKind(a);
  if (kind === "created") return true;
  if (kind === "moved" || kind === "professional_changed") return false;
  return a.events.at(-1)?.fromStatus === "cancelled";
}

const hourOf = (d: Date) => slotText(d).split(" · ")[1]!;

const VERB: Record<Exclude<EventKind, "moved" | "professional_changed">, string> = {
  created: "Marcou",
  confirmed: "Confirmou",
  cancelled: "Cancelou",
  done: "Concluiu",
  no_show: "Marcou falta de",
  reopened: "Reabriu",
  resumed: "Reabriu",
  approved: "Aprovou",
  refused: "Recusou",
};

const METHOD_TEXT: Record<PaymentMethod, string> = {
  pix: `no ${METHOD_LABEL.pix}`,
  dinheiro: `em ${METHOD_LABEL.dinheiro.toLowerCase()}`,
  cartao: `no ${METHOD_LABEL.cartao.toLowerCase()}`,
};

function batchTitle(a: RawAction): string {
  const n = appointmentCount(a);
  switch (shownKind(a.events.at(-1)!)) {
    case "done":
      return `Concluiu ${n} atendimentos`;
    case "created":
      return `Marcou ${n} horários`;
    case "cancelled":
      return `Cancelou ${n} horários`;
    case "confirmed":
      return `Confirmou ${n} horários`;
    default:
      return `Mudou ${n} horários`;
  }
}

export function actionTitle(
  a: RawAction,
  s: ApptState,
  names: ReadonlyMap<string, string>,
): { title: string; detail: string } {
  if (isBatch(a)) return { title: batchTitle(a), detail: "" };
  if (a.payment) {
    const { amountCents, method } = a.payment;
    return {
      title: `Recebeu de ${s.clientName}`,
      detail: method ? `${formatBRL(amountCents)} ${METHOD_TEXT[method]}` : formatBRL(amountCents),
    };
  }
  const move = moveOf(a);
  if (move?.kind === "moved") {
    const from = move.fromStartsAt ?? s.startsAt;
    const text = todayStr(from) === todayStr(move.toStartsAt) ? hourOf : slotText;
    return { title: `Mudou ${s.clientName}`, detail: `De ${text(from)} para ${text(move.toStartsAt)}` };
  }
  if (move) {
    const from = professionalName(move.fromProfessionalId, names);
    const to = professionalName(move.toProfessionalId, names);
    return { title: `Passou ${s.clientName}`, detail: `De ${from} para ${to}` };
  }
  const kind = primaryKind(a) as keyof typeof VERB;
  const first = a.events[0]!;
  // `resumed` também é o confirmado que voltou a aguardar: aí nada foi reaberto
  if (kind === "resumed" && first.fromStatus === "confirmed") {
    const { text } = statusLabel(
      { status: first.toStatus, startsAt: s.startsAt, depositRequestedCents: null, paidCents: 0 },
      s.startsAt,
    );
    return { title: `${s.clientName} voltou para ${text}`, detail: "" };
  }
  return { title: `${VERB[kind]} ${s.clientName}`, detail: "" };
}

/** O que aparece depois de desfazer. `s` é o horário como estava antes de desfazer. */
export function undoMessage(a: RawAction, s: ApptState, names: ReadonlyMap<string, string>): string {
  const name = s.clientName;
  const kind = undoKind(a);
  if (kind === "payment") return `Pagamento de ${name} anulado`;
  if (kind === "cancel") return `Agendamento de ${name} cancelado`;
  if (kind === "move") {
    const move = moveOf(a)!;
    if (move.kind === "professional_changed")
      return `${name} voltou para a agenda de ${professionalName(move.fromProfessionalId, names)}`;
    const from = move.fromStartsAt ?? s.startsAt;
    return `${name} voltou para ${todayStr(from) === todayStr(s.startsAt) ? hourOf(from) : slotText(from)}`;
  }
  switch (a.events.at(-1)!.kind) {
    case "cancelled":
      return `${name} voltou para a agenda`;
    case "confirmed":
      return `Confirmação de ${name} desfeita`;
    case "done":
      return `Atendimento de ${name} reaberto`;
    case "no_show":
      return `Falta de ${name} desfeita`;
    default: {
      // Reaberto: volta para a situação de onde saiu
      const status = a.events[0]!.fromStatus as Status;
      const before = { status, startsAt: s.startsAt, depositRequestedCents: null, paidCents: 0, cancelAskedAt: null };
      return `${name} voltou para ${statusLabel(before, s.startsAt).text}`;
    }
  }
}
