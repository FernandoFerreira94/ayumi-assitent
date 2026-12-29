"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { Conferencia } from "@/components/ui/Conferencia";
import { messageFor } from "@/lib/errors";
import { avisosDoExpediente, conferenciaDaMudanca } from "@/features/conferencia/texto";
import { notify } from "@/components/feedback/toast";
import type { PickerOption } from "@/components/ui/LetterPicker";
import type { ProfessionalOption } from "@/features/team/agenda-scope";
import { Dot } from "@/features/team/Dot";
import type { ServiceColor } from "@/features/services/catalog";
import { useIsWide } from "@/lib/use-media";
import { Icon } from "@/components/ui/Icon";
import { BlockCard } from "@/features/blocks/BlockCard";
import { DayBlockBanner } from "@/features/blocks/DayBlockBanner";
import type { DayRange } from "@/features/blocks/days";
import { formatDayTitle, formatShortDate, toInstant, todayStr } from "@/lib/dates";
import { useDevolverFoco } from "@/lib/use-devolver-foco";
import { AppointmentCard } from "./AppointmentCard";
import type { PaymentView } from "./payment";
import { statusLabel } from "./status-label";
import { cardPayment } from "./card-payment";
import type { SessionUse } from "@/features/wallet/session-use";
import { rescheduleAppointment } from "./actions";
import { notifyLinkCleared } from "@/features/payments/link-cleared";
import { showRescheduleNotice } from "./reschedule-notice";
import { ReservedAsk } from "./ReservedAsk";
import { isReserved } from "./reservation";
import {
  conflictReason,
  dragSpan,
  layoutColumns,
  nextFree,
  PAUSE_ID,
  pauseHit,
  professionalColumns,
  outsideAllHours,
  outsideHours,
  SNAP_MIN,
  type DragMode,
  type Occupant,
  withoutHeld,
} from "./agenda-grid";
import { NewAppointmentSheet } from "./NewAppointmentSheet";
import { TeamDayList } from "./TeamDayList";
import type { Status } from "./schema";
import { warnSync } from "./sync-warning";
import { duration, hhmm, type Span } from "./timeline";
import type { ServiceOption } from "./options";
import type { Day } from "@/features/hours/slots";

const HOUR_PX = 80;
const PPM = HOUR_PX / 60;
/** Coluna das horas à esquerda e o respiro entre blocos lado a lado. */
const LEFT = 48;
const GAP = 3;
/** Largura mínima de cada coluna de profissional; passou da tela, rola de lado. */
const MIN_COL = 220;
const HOLD_MS = 400;
const HOLD_REDUCED_MS = 250;
/** Mexer mais que isso antes do tempo de segurar é rolagem, não arraste. */
const TOLERANCE_PX = 8;
/** Setas do teclado: espera a pessoa parar de apertar antes de salvar. */
const KEY_SAVE_MS = 600;
/** Bloco provisório do toque no vazio e do "Agendar". */
const NEW_LEN = 60;

export type AgendaAppointment = Span & {
  kind: "appointment";
  id: string;
  clientId: string;
  clientName: string;
  /** Já formatado para exibir. */
  clientPhone: string;
  /** Respondeu SAIR: nada a avisar */
  clientOptedOut?: boolean;
  serviceId: string;
  serviceName: string;
  price: string;
  /** Total do agendamento em centavos (selo de pagamento do card). */
  priceCents: number;
  status: Status;
  /** Cor que a profissional escolheu para o serviço (lav, rosa, mel, verde, lilas, azul). */
  color: string;
  /** Desconto dado neste agendamento, já formatado para exibir. */
  discount: { label: string; from: string; off: string; to?: string } | null;
  /** Extra deste agendamento (migration 0068), já formatado; null = sem extra. */
  extra?: { label: string | null; value: string } | null;
  notes: string | null;
  /** Nota que o cliente deu pelo link (1 a 5) */
  stars?: number | null;
  payment: PaymentView;
  /** Sessão de pacote deste horário ("Sessão 3 de 6 · restam 3"); null = não usa pacote. */
  session?: SessionUse | null;
  /** Concluído sozinho pelo sistema depois do fim (a dona confere e troca se precisar). */
  autoDone?: boolean;
  /** Quando a cliente pediu para cancelar (`reschedule_requested`); vazio = pedido de remarcar. */
  cancelAskedAt?: Date | null;
  /** De quem é: em "Todas", mover só choca com a agenda da mesma profissional. */
  professionalId?: string | null;
  /** Cor da profissional (só no plano Empresa: o card segue ela em vez da cor do serviço). */
  proColor?: ServiceColor;
  /** Horário de uma série ativa: selo "↻ fixo" e as ações dela no card. */
  fixed?: { slotId: string; label: string } | null;
};
/** Coluna do dia em equipe. `shift`: expediente dela no dia (null = folga). `inactive`: só existe por ter atendimento. */
export type TeamColumn = {
  id: string;
  label: string;
  color: ServiceColor;
  count: number;
  shift: Span | null;
  inactive?: boolean;
};
/** Origem do evento de fora: "google" (Google Agenda) ou "icloud" (Calendário do iPhone). Sem = bloqueio do app. */
export type ExternalSource = "google" | "icloud";
export type AgendaBlock = Span & {
  kind: "block";
  id: string;
  reason: string | null;
  external?: ExternalSource;
  /** Bloqueio de uma profissional; null/ausente = do salão todo (vale para todas). */
  professionalId?: string | null;
  /** Dia inteiro: vai para a faixa no topo, não para a grade. */
  range?: DayRange | null;
  /** Clientes ainda marcados no período (só com `range`). */
  clashes?: number;
  /** Folga de feriado. */
  holiday?: { date: string; canOpen: boolean };
  /** O título bate com uma cliente (e serviços) cadastrada: sugere virar atendimento. */
  guess?: { clientId: string; clientName: string; serviceIds: string[]; serviceNames: string[] } | null;
};

const SOURCE_LABEL: Record<ExternalSource, string> = { google: "Google Agenda", icloud: "Calendário do iPhone" };

type Gesture = {
  id: string;
  mode: DragMode;
  from: Span;
  span: Span;
  bad: string | null;
  x0: number;
  y0: number;
  cy: number;
  cx: number;
  /** Coluna onde está solto (equipe) e a de origem. */
  pro?: string;
  from0?: string;
  scroll0: number;
  pid: number;
  el: HTMLElement;
  timer?: ReturnType<typeof setTimeout>;
  active: boolean;
};

const STATUS_SHORT: Record<Status, string> = {
  pending_confirmation: "aguardando",
  confirmed: "confirmado",
  cancelled: "cancelado",
  done: "concluído",
  no_show: "faltou",
  reschedule_requested: "quer remarcar",
};
/** Confirmação à vista em cada agendamento: "Confirmado" (cliente respondeu) ou "Pendente" (falta responder). */
const CONFIRM_CHIP: Partial<Record<Status, { st: "ok" | "wait"; text: string }>> = {
  confirmed: { st: "ok", text: "Confirmado" },
  pending_confirmation: { st: "wait", text: "Pendente" },
  reschedule_requested: { st: "wait", text: "Remarcar" },
};
const canDrag = (s: Status) => s === "pending_confirmation" || s === "confirmed" || s === "reschedule_requested";
const firstName = (n: string) => n.trim().split(/\s+/)[0];
/** O horário ainda vai acontecer (só então há o que avisar à cliente). */
const isFuture = (date: string, time: string) => toInstant(date, time).getTime() > Date.now();
/** Troca de profissional no arraste; `back` devolve no Desfazer. */
type Swap = { to: string; back: string };
/** Mudança pedida no arraste. `a` é o retrato do atendimento: o Desfazer não depende de dados que já podem ter mudado. */
type Move = { a: AgendaAppointment; span: Span; from: Span; mode: DragMode; swap?: Swap; undo: boolean };
/** Mudança esperando o último botão da conferência; `key` distingue uma abertura da outra. */
type Ask = Move & { key: number; resumo: ReturnType<typeof conferenciaDaMudanca>; busy: boolean; aviso?: string };
const range = (s: Span) => `${hhmm(s.start)}–${hhmm(s.end)}`;
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const TIP_KEY = "mimo:dica-arrastar";
const TIP_TIMES = 3;
/** A dica de arrastar aparece nas 3 primeiras vezes que um atendimento é aberto neste aparelho. */
function takeTip(): boolean {
  try {
    const n = Number(localStorage.getItem(TIP_KEY) ?? 0);
    if (n >= TIP_TIMES) return false;
    localStorage.setItem(TIP_KEY, String(n + 1));
    return true;
  } catch {
    return false;
  }
}

// Último dia mostrado, para o dia novo entrar deslizando do lado certo
let lastDate: string | null = null;

/**
 * Linha do dia como no Calendário do iPhone: segurar levanta o atendimento e arrastar encaixa
 * de 15 em 15 min; as bolinhas mudam começo e duração; tocar no vazio abre o novo agendamento.
 */
export function AgendaDay({
  date,
  win,
  hours,
  shifts,
  pause = null,
  appointments,
  blocks,
  nowMin,
  clients,
  services,
  servicesByPro,
  week,
  depositPct,
  blockButton,
  professionals,
  professionalId,
  openId: openIdProp,
  team,
}: {
  date: string;
  /** Janela da grade, 06–23 esticada se preciso. */
  win: Span;
  /** Expediente; null = salão fechado. */
  hours: Span | null;
  /** "Todas" com 2+ profissionais: o expediente do dia de cada uma; fora só quando fica fora do de todas. */
  shifts?: (Span | null)[];
  /** Pausa fixa do expediente (ex.: almoço): faixa sem toque; arrastar para cima dela só avisa. */
  pause?: Span | null;
  appointments: AgendaAppointment[];
  blocks: AgendaBlock[];
  /** Só no dia de hoje: posição da linha da hora atual. */
  nowMin: number | null;
  clients: PickerOption[];
  services: ServiceOption[];
  /** Salão com 2+: o que cada profissional faz, com o preço e o tempo dela. */
  servicesByPro?: Record<string, ServiceOption[]>;
  /** Expediente da semana (0 = domingo), para a folha avisar quando o horário cai fora dele. */
  week: Day[];
  /** Sinal sugerido (% do total) para a folha de agendar. */
  depositPct?: number;
  /** Botão Bloquear; sem ele (no Painel) a fileira Bloquear/Agendar não aparece. */
  blockButton?: ReactNode;
  /** Escolha da profissional no agendar (2+ ativas). */
  professionals?: ProfessionalOption[];
  professionalId?: string;
  /** Agendamento cuja folha abre sozinha (vem de "Próximos" no Painel). */
  openId?: string;
  /** "Todas" com 2+ profissionais: em tela larga, uma coluna por profissional. */
  team?: { columns: TeamColumn[] };
}) {
  const side = useSheetSide();
  const wide = useIsWide();
  // A URL é a fonte: ao fechar a folha o `appt` sai dela, e tocar no mesmo item de novo reabre
  const urlAppt = useSearchParams().get("appt") ?? undefined;
  const openId = openIdProp === undefined ? undefined : urlAppt;
  // Horário otimista depois do arraste, até o servidor mandar a agenda nova
  const [moved, setMoved] = useState<Record<string, Span & { professionalId?: string; proColor?: ServiceColor }>>({});
  const [prevAppointments, setPrevAppointments] = useState(appointments);
  if (prevAppointments !== appointments) {
    setPrevAppointments(appointments);
    setMoved({});
  }
  const [selId, setSelId] = useState<string | null>(null);
  const [drag, setDrag] = useState<{
    id: string;
    span: Span;
    from: Span;
    bad: string | null;
    out: boolean;
    lunch: boolean;
    pro?: string;
  } | null>(null);
  const [shakeId, setShakeId] = useState<string | null>(null);
  /** Mudou o começo ou quem atende: o resumo com antes e depois, um só por vez (fechar = desfazer) */
  const [ask, setAsk] = useState<Ask | null>(null);
  const asks = useRef(0);
  const foco = useDevolverFoco(!!ask);
  const router = useRouter();
  /** O servidor barrou o arraste por uma reserva: pergunta se mantém ou cancela (manter = o bloco volta). */
  const [reservedAsk, setReservedAsk] = useState<{ reservedId: string; move: Move; notifyClient: boolean } | null>(
    null,
  );
  const [detailId, setDetailId] = useState<string | null>(null);
  // Veio de "Próximos": abre a folha do agendamento; se ele não existe mais neste dia, avisa em vez de ficar mudo
  const [seenOpenId, setSeenOpenId] = useState<string | undefined>(undefined);
  if (openId !== seenOpenId) {
    setSeenOpenId(openId);
    if (openId && appointments.some((a) => a.id === openId)) setDetailId(openId);
  }
  useEffect(() => {
    if (openId && !appointments.some((a) => a.id === openId)) {
      notify.warning("Agendamento não encontrado", "Ele pode ter sido cancelado ou mudado de dia.");
    }
    // só quando chega um agendamento novo para abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);
  const [showTip, setShowTip] = useState(false);
  const [temp, setTemp] = useState<Span | null>(null);
  /** Coluna tocada no vazio: o agendar abre com essa profissional. */
  const [tapPro, setTapPro] = useState<string | undefined>(undefined);
  const [newKey, setNewKey] = useState(0);
  /** "Transformar em agendamento": a folha de agendar abre preenchida com o evento de fora. */
  const [convert, setConvert] = useState<{ blockId: string; clientId?: string; serviceIds?: string[] } | null>(null);
  const [enter] = useState(() =>
    lastDate === null || lastDate === date ? undefined : date > lastDate ? "fwd" : "back",
  );

  const column = (id: string) => team?.columns.find((c) => c.id === id);
  /** Horário (e profissional, se trocou) que a tela mostra antes de o servidor responder. */
  const patch = (span: Span, to?: string) =>
    to ? { ...span, professionalId: to, proColor: column(to)?.color } : span;
  // `ask` desenha o destino por cima; `moved` só guarda o que ainda não está salvo até o resumo abrir (setas) ou o
  // que já foi enviado. Assim, fechar ou trocar de bloco devolve o anterior sozinho
  const appts = appointments.map((a) => {
    const shown = moved[a.id] ? { ...a, ...moved[a.id] } : a;
    return ask && !ask.busy && ask.a.id === a.id ? { ...shown, ...patch(ask.span, ask.swap?.to) } : shown;
  });
  const occupants: Occupant[] = [
    ...appts.map((a) => ({
      id: a.id,
      kind: "appointment" as const,
      label: a.clientName,
      start: a.start,
      end: a.end,
      professionalId: a.professionalId,
    })),
    ...blocks.map((b) => ({
      id: b.id,
      kind: "block" as const,
      label: b.reason ?? "",
      start: b.start,
      end: b.end,
      professionalId: b.professionalId,
    })),
    ...(pause ? [{ id: PAUSE_ID, kind: "block" as const, label: "Pausa", ...pause }] : []),
  ];
  /**
   * Reserva (sinal pedido e não pago) não trava o arraste: o servidor decide e, se só ela atrapalha, a dona escolhe
   * entre manter e cancelar (`ReservedAsk`).
   */
  const held = new Set(
    appts
      .filter((a) =>
        isReserved(
          {
            status: a.status,
            startsAt: toInstant(date, hhmm(a.start)),
            depositRequestedCents: a.payment.requestedCents,
            paidCents: a.payment.paidCents,
          },
          new Date(),
        ),
      )
      .map((a) => a.id),
  );
  /** Para mover um atendimento: a pausa não impede (só avisa) e a reserva também não; o resto continua ocupando. */
  const movable = occupants.filter((o) => o.id !== PAUSE_ID && !held.has(o.id));
  // Dias inteiros ficam na faixa do topo: fora da grade e da lista, mas seguem ocupando (toque no vazio e arraste)
  const periods = blocks.filter((b) => b.range);
  const slots = blocks.filter((b) => !b.range);
  const periodIds = new Set(periods.map((b) => b.id));
  const spans = [
    ...occupants.filter((o) => !periodIds.has(o.id)),
    ...(temp ? [{ id: "temp", ...temp, professionalId: tapPro ?? professionalId }] : []),
  ];
  const byPro =
    team && wide
      ? professionalColumns(
          spans,
          team.columns.map((c) => c.id),
        )
      : null;
  const lay = byPro ? null : layoutColumns(spans);

  const fullDay = formatDayTitle(date);
  const dayLabel = fullDay.charAt(0).toUpperCase() + fullDay.slice(1);
  const detailAppt = appts.find((a) => a.id === detailId);
  const detailBlock = blocks.find((b) => b.id === detailId);
  // Cancelou ou removeu: o bloco sumiu da agenda, a folha fecha junto
  if (detailId && !detailAppt && !detailBlock) setDetailId(null);

  const gridRef = useRef<HTMLDivElement>(null);
  const headsRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const suppressClickUntil = useRef(0);
  const keyMove = useRef<{ id: string; from: Span; span: Span; timer: ReturnType<typeof setTimeout> } | null>(null);
  // O que os ouvintes da janela precisam ler da renderização mais recente
  const isOut = (s: Span) => (shifts ? outsideAllHours(s, shifts) : outsideHours(s, hours));
  const columns = byPro && team ? team.columns : null;
  const live = useRef({ win, isOut, pause, movable, columns });
  useEffect(() => {
    live.current = { win, isOut, pause, movable, columns };
  });
  const y = (m: number) => (m - win.start) * PPM;
  /** Começo da fração `at` da área dos blocos (0 = depois das horas, 1 = borda direita). */
  const across = (at: number) => `calc(${LEFT}px + (100% - ${LEFT}px) * ${at})`;
  const place = (s: Span, id: string) => {
    const box = { top: y(s.start), height: Math.max((s.end - s.start) * PPM - GAP, 18) };
    const inPro = byPro?.place.get(id);
    // Do salão todo (bloqueio geral, pausa): atravessa todas as colunas
    if (byPro && (!inPro || inPro.all)) return { ...box, left: LEFT, width: `calc(100% - ${LEFT + GAP}px)` };
    const { col, cols } = inPro ?? lay?.get(id) ?? { col: 0, cols: 1 };
    const pros = byPro?.cols.length ?? 1;
    return {
      ...box,
      left: across(((inPro?.pro ?? 0) + col / cols) / pros),
      width: `calc((100% - ${LEFT}px) / ${pros * cols} - ${GAP}px)`,
    };
  };

  /** Nome e expediente saem de quem vai atender; a linha "Profissional" só existe com 2 ou mais ativas. */
  function resumoDe({ a, span, from, swap }: Move) {
    const team2 = (professionals?.length ?? 0) > 1;
    const pro = (id?: string | null) => professionals?.find((p) => p.id === id);
    const label = (id?: string | null) => (team2 && id ? (pro(id)?.label ?? column(id)?.label) : undefined);
    const who = swap?.to ?? a.professionalId;
    const para = { date, time: hhmm(span.start) };
    // Em equipe, sem saber quem atende, não há expediente a afirmar (o do salão é de outra pessoa)
    const proWeek = pro(who)?.week ?? (team2 ? null : week);
    // O servidor só manda o aviso quando o começo muda: trocar só quem atende não oferece a caixa
    const newStart = span.start !== from.start;
    return conferenciaDaMudanca({
      cliente: a.clientName,
      servico: a.serviceName,
      preco: a.price,
      de: { date, time: hhmm(from.start), professional: label(swap?.back ?? a.professionalId) },
      para: { ...para, professional: label(who) },
      ...avisosDoExpediente(para, span.end - span.start, proWeek),
      podeAvisar: newStart && !!a.clientPhone && isFuture(date, para.time),
      semTelefone: !a.clientPhone,
      optedOut: a.clientOptedOut,
      // A alça de cima muda começo e duração juntos
      duracao: { de: from.end - from.start, para: span.end - span.start },
    });
  }

  /**
   * Arraste/teclado soltou: começo ou profissional novos passam pela conferência (nada é salvo antes do último
   * botão). Mudar só a duração salva direto.
   */
  function commit(move: Move) {
    if (move.span.start === move.from.start && !move.swap) return void save(move, false);
    // Já com o resumo aberto (outro bloco), o foco a devolver continua sendo o de antes dele
    if (!document.activeElement?.closest("[role=alertdialog]")) foco.guardar();
    // As setas já tinham movido o bloco: volta ao começo antigo (a profissional de uma troca já salva fica)
    const id = move.a.id;
    setMoved((m) => (m[id] ? { ...m, [id]: { ...m[id], ...move.from } } : m));
    setAsk({ ...move, key: ++asks.current, resumo: resumoDe(move), busy: false });
  }

  /** Soltou ou parou de apertar as setas: fotografa o atendimento como estava. */
  function drop(id: string, span: Span, from: Span, mode: DragMode, swap?: Swap) {
    const a = appointments.find((x) => x.id === id);
    if (a) commit({ a, span, from, mode, swap, undo: false });
  }

  async function answer(notifyClient: boolean) {
    const q = ask;
    if (!q || q.busy) return;
    setAsk({ ...q, busy: true, aviso: undefined });
    // Sem internet o resumo fica aberto, com o aviso, para tentar de novo
    if (await save(q, notifyClient, undefined, true)) {
      setAsk((cur) => (cur?.key === q.key ? { ...q, busy: false, aviso: messageFor("NETWORK") } : cur));
      return;
    }
    foco.devolver();
    // Outro resumo pode ter aberto enquanto este salvava: aquele fica
    setAsk((cur) => (cur?.key === q.key ? null : cur));
  }

  function back() {
    foco.devolver();
    setAsk(null);
  }

  /** `true` = sem internet com o resumo aberto: quem chamou mostra o aviso e nada de toast. */
  async function save(
    move: Move,
    notifyClient: boolean,
    replace?: { reservedId: string; notifyClient: boolean },
    conferindo = false,
  ) {
    const { a, span, from, mode, swap, undo } = move;
    const id = a.id;
    setMoved((m) => ({ ...m, [id]: patch(span, swap?.to) }));
    const name = firstName(a.clientName);
    const res = await rescheduleAppointment(
      id,
      date,
      hhmm(span.start),
      span.end - span.start,
      notifyClient,
      replace,
      undo,
      swap?.to,
      toInstant(date, hhmm(from.start)).toISOString(),
    ).catch(() => null);
    if (!res || !res.ok) {
      if (res && res.code === "SLOT_RESERVED" && res.reservedId) {
        // O bloco fica onde foi solto enquanto a dona decide; manter = volta (ver ReservedAsk abaixo)
        setReservedAsk({ reservedId: res.reservedId, move, notifyClient });
        return;
      }
      if (res?.code === "CHANGED") {
        // O horário já saiu de onde a tela mostrava: nem o "antes" vale mais, a agenda nova é que manda
        setMoved((m) => {
          const rest = { ...m };
          delete rest[id];
          return rest;
        });
        router.refresh();
      } else setMoved((m) => ({ ...m, [id]: from }));
      if (!res && conferindo) return true;
      notify.error(res ? res.code : "NETWORK");
      return;
    }
    warnSync(res.data.sync);
    if (res.data.linkCleared) notifyLinkCleared();
    if (notifyClient) showRescheduleNotice(res.data.notice, name);
    const withPro = swap ? ` com ${column(swap.to)?.label}` : "";
    if (undo) return notify.success(`${name} voltou para ${hhmm(span.start)}${withPro}`);
    const notes = [pauseHit(span, pause) && "Pega sua pausa", isOut(span) && "Fora do expediente"].filter(
      Boolean,
    );
    const reverse: Move = { a, span: from, from: span, mode, swap: swap && { to: swap.back, back: swap.to }, undo: true };
    notify.undoable(
      mode === "move" ? `${name} foi para ${hhmm(span.start)}${withPro}` : `${name}: ${range(span)}`,
      // Já avisou do horário novo: desfazer confere de novo; sem aviso, a cliente ainda conhece o de antes
      () => (notifyClient ? commit(reverse) : void save(reverse, false)),
      notes.length ? `${notes.join(" · ")} · lembrete reprogramado` : "Lembrete do WhatsApp reprogramado",
    );
  }

  // Os ouvintes ficam na janela: o dedo pode sair do bloco durante o arraste
  const handlers = useRef<{ track: () => void; finish: (g: Gesture, cancelled: boolean) => void }>({
    track: () => {},
    finish: () => {},
  });
  useEffect(() => {
    handlers.current.track = () => {
      const g = gesture.current;
      if (!g?.active) return;
      const { win, isOut, pause, movable, columns } = live.current;
      g.span = dragSpan(g.mode, g.from, (g.cy - g.y0 + window.scrollY - g.scroll0) / PPM, win);
      const box = gridRef.current?.getBoundingClientRect();
      // Mover (não esticar) em colunas: a coluna de baixo do dedo é a de quem vai atender
      const target =
        columns && box && g.mode === "move" && g.from0
          ? columns[
              Math.max(
                0,
                Math.min(columns.length - 1, Math.floor(((g.cx - box.left - LEFT) / (box.width - LEFT)) * columns.length)),
              )
            ]
          : undefined;
      g.pro = target?.id ?? g.from0;
      // "Todas": só choca com a agenda de quem vai atender (e com o que é do salão todo)
      const who = g.pro ?? movable.find((o) => o.id === g.id)?.professionalId;
      g.bad =
        target?.inactive && target.id !== g.from0
          ? `${target.label} está desativada`
          : conflictReason(
              { id: g.id, ...g.span, professionalId: who },
              // Esticar num dia já bloqueado pode; mover e a bolinha de cima mudam o início e seguem recusados
              g.mode === "bottom" ? withoutHeld(movable, g.from) : movable,
            );
      setDrag({
        id: g.id,
        span: g.span,
        from: g.from,
        bad: g.bad,
        out: isOut(g.span),
        lunch: !!pauseHit(g.span, pause),
        pro: g.pro,
      });
    };
    handlers.current.finish = (g, cancelled) => {
      clearTimeout(g.timer);
      g.el.classList.remove("pressing");
      gesture.current = null;
      if (!g.active) return; // toque rápido: o onClick abre o detalhe
      suppressClickUntil.current = Date.now() + 400;
      setDrag(null);
      setSelId(g.id);
      if (cancelled) return;
      if (g.bad) {
        setShakeId(g.id);
        setTimeout(() => setShakeId(null), 400);
        notify.problem("Não deu para mudar", `${g.bad}. Voltou para o horário de antes.`);
        return;
      }
      const swap = g.pro && g.from0 && g.pro !== g.from0 ? { to: g.pro, back: g.from0 } : undefined;
      if (!swap && g.span.start === g.from.start && g.span.end === g.from.end) return;
      drop(g.id, g.span, g.from, g.mode, swap);
    };
  });

  useEffect(() => {
    const move = (e: globalThis.PointerEvent) => {
      const g = gesture.current;
      if (!g || e.pointerId !== g.pid) return;
      if (!g.active) {
        if (Math.abs(e.clientX - g.x0) > TOLERANCE_PX || Math.abs(e.clientY - g.y0) > TOLERANCE_PX) {
          clearTimeout(g.timer);
          g.el.classList.remove("pressing");
          gesture.current = null;
        }
        return;
      }
      e.preventDefault();
      g.cy = e.clientY;
      g.cx = e.clientX;
      handlers.current.track();
    };
    const up = (e: globalThis.PointerEvent) => {
      const g = gesture.current;
      if (g && e.pointerId === g.pid) handlers.current.finish(g, e.type === "pointercancel");
    };
    // iOS: sem isso a página rola junto com o bloco
    const touch = (e: TouchEvent) => {
      if (gesture.current?.active) e.preventDefault();
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    document.addEventListener("touchmove", touch, { passive: false });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      document.removeEventListener("touchmove", touch);
    };
  }, []);

  // A página abre sempre no topo: rolar sozinho até o atendimento jogava a tela para o fim
  useEffect(() => {
    lastDate = date;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir o dia
  }, []);

  function activate(g: Gesture) {
    g.active = true;
    g.el.classList.remove("pressing");
    try {
      g.el.setPointerCapture(g.pid);
    } catch {
      // o ponteiro já foi solto
    }
    navigator.vibrate?.(8);
    setSelId(null);
    setDrag({
      id: g.id,
      span: g.from,
      from: g.from,
      bad: null,
      out: live.current.isOut(g.from),
      lunch: !!pauseHit(g.from, live.current.pause),
    });
    const scroll = () => {
      if (gesture.current !== g) return;
      // Perto do topo ou do fim da tela, a página rola sozinha
      const edge = g.cy < 120 ? g.cy - 120 : g.cy > window.innerHeight - 140 ? g.cy - (window.innerHeight - 140) : 0;
      if (edge) {
        window.scrollBy(0, edge / 5);
        handlers.current.track();
      }
      requestAnimationFrame(scroll);
    };
    requestAnimationFrame(scroll);
  }

  function press(e: PointerEvent<HTMLButtonElement>, a: AgendaAppointment) {
    if (e.button !== 0 || gesture.current || !canDrag(a.status)) return;
    const h = (e.target as HTMLElement).closest("[data-h]")?.getAttribute("data-h");
    const mode: DragMode = h === "t" ? "top" : h === "b" ? "bottom" : "move";
    const from = { start: a.start, end: a.end };
    const g: Gesture = {
      id: a.id,
      mode,
      from,
      span: from,
      bad: null,
      x0: e.clientX,
      y0: e.clientY,
      cy: e.clientY,
      cx: e.clientX,
      from0: a.professionalId ?? undefined,
      pro: a.professionalId ?? undefined,
      scroll0: window.scrollY,
      pid: e.pointerId,
      el: e.currentTarget,
      active: false,
    };
    gesture.current = g;
    if (mode !== "move") {
      // Bolinha do bloco já selecionado: puxa na hora, sem esperar
      e.preventDefault();
      activate(g);
      return;
    }
    g.el.classList.add("pressing");
    g.timer = setTimeout(() => gesture.current === g && activate(g), reducedMotion() ? HOLD_REDUCED_MS : HOLD_MS);
  }

  function nudge(e: KeyboardEvent<HTMLButtonElement>, a: AgendaAppointment) {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    if (!canDrag(a.status)) return;
    const span = dragSpan("move", a, e.key === "ArrowUp" ? -SNAP_MIN : SNAP_MIN, win);
    const bad = conflictReason({ id: a.id, ...span, professionalId: a.professionalId }, movable);
    if (bad) return notify.warning("Não dá para mover", bad);
    const k = keyMove.current;
    if (k) clearTimeout(k.timer);
    const from = k?.id === a.id ? k.from : { start: a.start, end: a.end };
    if (k && k.id !== a.id) drop(k.id, k.span, k.from, "move");
    setMoved((m) => ({ ...m, [a.id]: { ...m[a.id], ...span } }));
    keyMove.current = {
      id: a.id,
      from,
      span,
      timer: setTimeout(() => {
        keyMove.current = null;
        drop(a.id, span, from, "move");
      }, KEY_SAVE_MS),
    };
  }

  /** O horário veio de um toque na linha do dia (pula o "Quando?"); o do botão Agendar é só sugestão. */
  const [timeTapped, setTimeTapped] = useState(true);

  function openNew(start: number | null, tapped = true, pro?: string) {
    setSelId(null);
    setTapPro(pro);
    setTimeTapped(tapped);
    setTemp(start === null ? null : { start, end: start + NEW_LEN });
    setNewKey((k) => k + 1);
  }

  function tapEmpty(e: MouseEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest(".ag-ev")) return;
    setSelId(null);
    // Fora do expediente (ou salão fechado) pode: a folha de agendar mostra o aviso
    const tapped = win.start + (e.clientY - e.currentTarget.getBoundingClientRect().top) / PPM;
    const start = Math.max(win.start, Math.min(win.end - NEW_LEN, Math.floor(tapped / 30) * 30));
    // Nas colunas, a profissional é a da coluna tocada; na lista única, a já marcada no agendar (a padrão)
    const column = byPro ? columnAt(e) : undefined;
    const who = column ?? professionalId;
    const bad = conflictReason({ id: "temp", start, end: start + NEW_LEN, professionalId: who }, occupants);
    if (bad) return notify.warning("Esse horário está ocupado", bad);
    openNew(start, true, column);
  }

  /** Profissional da coluna tocada; undefined na coluna das horas ou na de quem está desativada. */
  function columnAt(e: MouseEvent<HTMLDivElement>): string | undefined {
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left - LEFT;
    if (x < 0 || !team) return undefined;
    const col = team.columns[Math.floor((x / (box.width - LEFT)) * team.columns.length)];
    return col?.inactive ? undefined : col?.id;
  }

  const hourLines = Array.from({ length: (win.end - win.start) / 60 + 1 }, (_, i) => win.start + i * 60);
  const minWidth = byPro ? LEFT + byPro.cols.length * MIN_COL : undefined;

  return (
    <>
      {blockButton ? (
        <div className="mb-4 grid grid-cols-2 gap-2">
          {blockButton}
          <Botao
            type="button"
            onClick={() => openNew(nextFree(nowMin ?? 0, NEW_LEN, hours, occupants, professionalId), false)}
            className="btn-tint flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <rect x="3.5" y="5" width="17" height="15" rx="4.5" />
              <path d="M8 3v3.5M16 3v3.5M12 10.5v6M9 13.5h6" />
            </svg>
            Agendar
          </Botao>
        </div>
      ) : null}

      <section
        aria-label="Linha do dia"
        className="ag-day mb-6"
        data-in={enter}
        data-agenda-cols={byPro ? (byPro.cols.length > 2 ? "3+" : "2") : undefined}
      >
        {periods.length ? (
          <ul aria-label="Dias bloqueados" className="mb-2 grid gap-2">
            {periods.map((b) => (
              <li key={b.id}>
                <DayBlockBanner
                  block={b}
                  who={b.professionalId ? column(b.professionalId)?.label : undefined}
                  onOpen={() => {
                    setSelId(null);
                    setDetailId(b.id);
                  }}
                />
              </li>
            ))}
          </ul>
        ) : null}
        {team && !wide ? (
          <TeamDayList
            date={date}
            appointments={appts}
            blocks={slots}
            columns={team.columns}
            onOpen={(id) => {
              setSelId(id);
              setDetailId(id);
              setShowTip(false);
            }}
          />
        ) : (
          <>
        {byPro && team ? (
          // Fora da rolagem lateral para poder ficar fixo no topo da página; acompanha o scrollLeft dela
          <div ref={headsRef} className="ag-heads">
            <div role="row" className="flex" style={{ minWidth }}>
              <div className="ag-corner" style={{ width: LEFT }} aria-hidden="true" />
              {team.columns.map((c) => (
                <div key={c.id} role="columnheader" className="ag-head">
                  <Dot name={c.label} color={c.color} size="sm" />
                  <span className="min-w-0">
                    <b>{c.label}</b>
                    <small>{c.count} hoje</small>
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
        <div
          className={byPro ? "ag-scroll" : undefined}
          onScroll={(e) => headsRef.current && (headsRef.current.scrollLeft = e.currentTarget.scrollLeft)}
        >
        <div ref={gridRef} className="ag-grid relative mt-2" style={{ height: y(win.end) + 8, minWidth }} onClick={tapEmpty}>
          {byPro ? (
            <div className="ag-hours" style={{ width: LEFT }} aria-hidden="true" onClick={(e) => e.stopPropagation()}>
              {hourLines.map((h) => (
                <b key={h} style={{ top: y(h) }}>
                  {hhmm(h)}
                </b>
              ))}
            </div>
          ) : null}
          {byPro && team
            ? team.columns.map((c, i) =>
                (c.shift
                  ? [
                      { start: win.start, end: c.shift.start },
                      { start: c.shift.end, end: win.end },
                    ]
                  : [win]
                )
                  .filter((s) => s.end > s.start)
                  .map((s) => (
                    <div
                      key={`${c.id}-${s.start}`}
                      className="ag-col-off"
                      data-pro={c.id}
                      aria-hidden="true"
                      style={{
                        top: y(s.start),
                        height: (s.end - s.start) * PPM,
                        left: across(i / team.columns.length),
                        width: `calc((100% - ${LEFT}px) / ${team.columns.length})`,
                      }}
                    />
                  )),
              )
            : null}
          {hourLines.map((h) => (
            <div key={h} aria-hidden="true">
              <div className="ag-hl" style={{ top: y(h) }}>
                <b>{hhmm(h)}</b>
              </div>
              {h < win.end ? <div className="ag-hl half" style={{ top: y(h) + HOUR_PX / 2 }} /> : null}
            </div>
          ))}
          {hours ? null : <div className="ag-closed">Estabelecimento fechado</div>}
          {pause && hours ? (
            <div
              className="ag-ev pause fixed-pause"
              style={place(pause, "pausa")}
              aria-label={`Pausa, ${range(pause)}`}
              role="img"
            >
              <b>Pausa</b>
              <span className="tm">{range(pause)}</span>
            </div>
          ) : null}

          {slots.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`ag-ev pause ${b.external ? "ext" : ""} ${b.end - b.start < 40 ? "short" : ""}`}
              style={place(b, b.id)}
              onClick={() => setDetailId(b.id)}
              aria-label={`${b.external ? `Evento do ${SOURCE_LABEL[b.external]}` : "Bloqueado"}${b.reason ? ` · ${b.reason}` : ""}, ${range(b)}`}
            >
              {b.external ? (
                <span className="ext-ic" aria-hidden="true">
                  <Icon name={b.external === "google" ? "google" : "phone"} size={12} />
                </span>
              ) : null}
              <b>{b.reason ?? "Bloqueado"}</b>
              <span className="tm">{range(b)}</span>
            </button>
          ))}

          {drag ? <div className="ag-ghost" style={place(drag.from, drag.id)} /> : null}

          {appts.map((a) => {
            const dragging = drag && drag.id === a.id ? drag : null;
            const lifted = dragging !== null;
            const span = dragging ? dragging.span : a;
            // Levantado sobre outra coluna: o bloco acompanha o dedo para lá
            const over = dragging?.pro && team && byPro && dragging.pro !== a.professionalId ? dragging.pro : undefined;
            const box = over
              ? {
                  ...place(span, a.id),
                  left: across(team!.columns.findIndex((c) => c.id === over) / team!.columns.length),
                  width: `calc((100% - ${LEFT}px) / ${team!.columns.length} - ${GAP}px)`,
                }
              : place(span, a.id);
            const sel = selId === a.id;
            const label = statusLabel(
              {
                status: a.status,
                startsAt: toInstant(date, hhmm(a.start)),
                depositRequestedCents: a.payment.requestedCents,
                paidCents: a.payment.paidCents,
                cancelAskedAt: a.cancelAskedAt,
              },
              new Date(),
              true,
            );
            const reserved = label.reserved;
            const chip = reserved
              ? { st: "wait" as const, text: label.text }
              : a.status === "reschedule_requested" && a.cancelAskedAt
                ? { st: "wait" as const, text: "Cancelar" }
                : CONFIRM_CHIP[a.status];
            const cls = [
              "ag-ev",
              span.end - span.start < 45 ? "tight" : "",
              sel && !lifted ? "sel" : "",
              lifted ? "lift" : "",
              dragging?.bad ? "bad" : "",
              shakeId === a.id ? "shake" : "",
            ].join(" ");
            const pay = cardPayment(a.payment, a.priceCents, a.status);
            return (
              <button
                key={a.id}
                type="button"
                className={cls}
                style={box}
                data-color={a.proColor || a.color}
                data-status={a.status}
                data-reserved={reserved ? "" : undefined}
                data-appointment={a.id}
                onPointerDown={(e) => press(e, a)}
                onContextMenu={(e) => e.preventDefault()}
                onKeyDown={(e) => nudge(e, a)}
                onClick={() => {
                  if (Date.now() < suppressClickUntil.current) return;
                  setSelId(a.id);
                  setDetailId(a.id);
                  setShowTip(canDrag(a.status) && takeTip());
                }}
                aria-label={`${a.clientName}, ${a.serviceName}, ${hhmm(span.start)} a ${hhmm(span.end)}${pay?.aria ?? ""}${canDrag(a.status) ? ". Segure para mover." : ""}`}
              >
                {(sel || lifted) && canDrag(a.status) ? (
                  <span className="ag-hd t" data-h="t" aria-hidden="true" />
                ) : null}
                {/* Cabe o quanto a altura deixa: 30 min nome, valor, horário e serviço; 45 min a data; 90 min telefone e situação */}
                <span className="row">
                  <b>{a.clientName}</b>
                  {chip ? (
                    <em className="ag-st" data-st={chip.st}>
                      <svg viewBox="0 0 12 12" aria-hidden="true">
                        {chip.st === "ok" ? (
                          <path d="M2.5 6.4 5 8.9l4.5-5.3" />
                        ) : reserved ? (
                          <path d="M3 1.5h6M3 10.5h6M3.8 1.5c0 2 2.2 2.4 2.2 4.5S3.8 8.5 3.8 10.5M8.2 1.5c0 2-2.2 2.4-2.2 4.5s2.2 2.5 2.2 4.5" />
                        ) : (
                          <path d="M6 3.2V6l1.9 1.2" />
                        )}
                      </svg>
                      <span>{chip.text}</span>
                    </em>
                  ) : null}
                  {pay ? (
                    <em className="ag-pay" data-pay={pay.kind}>
                      {pay.kind === "paid" ? (
                        <svg viewBox="0 0 12 12" aria-hidden="true">
                          <path d="M2.5 6.4 5 8.9l4.5-5.3" />
                        </svg>
                      ) : null}
                      {pay.amount}
                      {pay.of ? <small>{pay.of}</small> : null}
                    </em>
                  ) : (
                    <i>{a.price}</i>
                  )}
                </span>
                <span className="tm">
                  {range(span)} · {a.serviceName}
                  {a.fixed ? " · ↻ fixo" : ""}
                </span>
                {span.end - span.start >= 45 ? (
                  <span className="sub">
                    {/* Com pagamento, a data dá lugar a "Pago · Pix" ou "Sinal pago · falta R$ 90,00" */}
                    {pay ? (
                      <>
                        <span className="ok">{pay.strong}</span>
                        {pay.rest ? ` · ${pay.rest}` : ""}
                      </>
                    ) : (
                      `${formatShortDate(date)} · ${duration(span)}`
                    )}
                    {span.end - span.start >= 90
                      ? ` · ${a.clientPhone}${chip ? "" : ` · ${STATUS_SHORT[a.status]}`}`
                      : ""}
                  </span>
                ) : null}
                {(sel || lifted) && canDrag(a.status) ? (
                  <span className="ag-hd b" data-h="b" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}

          {drag ? (
            <div
              className={`ag-tip ${drag.bad ? "bad" : drag.out || drag.lunch ? "out" : ""}`}
              style={{ top: y(drag.span.start) }}
              aria-live="polite"
            >
              {drag.bad ??
                `${range(drag.span)} · ${drag.lunch ? "pega a pausa" : drag.out ? "fora do expediente" : duration(drag.span)}`}
            </div>
          ) : null}

          {temp ? (
            <div className="ag-ev temp" style={place(temp, "temp")} aria-hidden="true">
              <b>Novo agendamento</b>
              <span className="tm">{range(temp)}</span>
            </div>
          ) : null}

          {nowMin !== null && nowMin >= win.start && nowMin <= win.end ? (
            <div className="ag-now" style={{ top: y(nowMin) }} role="img" aria-label={`Agora, ${hhmm(nowMin)}`}>
              <b>{hhmm(nowMin)}</b>
            </div>
          ) : null}
        </div>
        </div>
          </>
        )}
      </section>

      <NewAppointmentSheet
        date={date}
        keepDay
        clients={clients}
        services={services}
        servicesByPro={servicesByPro}
        week={week}
        depositPct={depositPct}
        professionals={professionals}
        professionalId={tapPro ?? professionalId}
        openKey={newKey}
        time={temp ? hhmm(temp.start) : undefined}
        timeTapped={timeTapped}
        clientId={convert?.clientId}
        serviceIds={convert?.serviceIds}
        fromBlockId={convert?.blockId}
        onClosed={() => {
          setTemp(null);
          setTapPro(undefined);
          setConvert(null);
        }}
      />

      <Conferencia
        open={!!ask}
        versao={String(ask?.key ?? "")}
        titulo={ask?.resumo.titulo ?? ""}
        aviso={ask?.aviso}
        linhas={ask?.resumo.linhas}
        efeitos={ask?.resumo.efeitos ?? []}
        caixa={ask?.resumo.caixa}
        confirmar="Remarcar"
        ocupado={ask?.busy}
        ocupadoLabel="Remarcando…"
        onConfirm={(avisar) => void answer(avisar)}
        onBack={back}
      />

      <ReservedAsk
        reservedId={reservedAsk?.reservedId ?? ""}
        open={!!reservedAsk}
        onKeep={() => {
          if (reservedAsk) setMoved((m) => ({ ...m, [reservedAsk.move.a.id]: reservedAsk.move.from }));
          setReservedAsk(null);
        }}
        onReplace={(replaceNotify) => {
          const q = reservedAsk;
          setReservedAsk(null);
          if (q) void save(q.move, q.notifyClient, { reservedId: q.reservedId, notifyClient: replaceNotify });
        }}
      />

      <Drawer.Root
        direction={side}
        repositionInputs={false}
        open={Boolean(detailAppt || detailBlock)}
        onOpenChange={(open) => {
            if (open) return;
            setDetailId(null);
            if (openId) {
              const u = new URL(window.location.href);
              u.searchParams.delete("appt");
              window.history.replaceState(null, "", u);
            }
          }}
      >
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
          <Drawer.Content
            className={sheetClass(
              side,
              "fixed inset-x-0 bottom-0 mx-auto max-h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
              // O miolo rola: atendimento com pedido de remarcar e sinal passa da altura do celular
              "sheet z-50 flex flex-col",
            )}
          >
            <SidePanelClose />
            <Drawer.Title className="px-5 pb-1 pr-14 text-xl font-bold md:px-0">
              {detailAppt
                ? detailAppt.clientName
                : detailBlock?.external
                  ? (detailBlock.reason ?? "Evento")
                  : detailBlock?.range
                    ? "Agenda bloqueada"
                    : "Horário bloqueado"}
            </Drawer.Title>
            <Drawer.Description className="px-5 pb-4 text-sm font-semibold text-muted md:px-0">
              {dayLabel}
              {detailAppt
                ? ` · ${range(detailAppt)} · ${duration(detailAppt)}`
                : detailBlock && !detailBlock.range
                  ? ` · ${range(detailBlock)}`
                  : ""}
            </Drawer.Description>
            <div className={SHEET_SCROLL}>
            <ul className="grid gap-2">
              {detailAppt ? (
                <AppointmentCard
                  inSheet
                  id={detailAppt.id}
                  time={hhmm(detailAppt.start)}
                  date={date}
                  start={hhmm(detailAppt.start)}
                  minutes={detailAppt.end - detailAppt.start}
                  clientId={detailAppt.clientId}
                  clientName={detailAppt.clientName}
                  clientPhone={detailAppt.clientPhone}
                  optedOut={detailAppt.clientOptedOut}
                  serviceId={detailAppt.serviceId}
                  serviceName={detailAppt.serviceName}
                  price={detailAppt.price}
                  professionalId={detailAppt.professionalId}
                  status={detailAppt.status}
                  cancelAskedAt={detailAppt.cancelAskedAt}
                  discount={detailAppt.discount}
                  extra={detailAppt.extra}
                  notes={detailAppt.notes}
                  stars={detailAppt.stars}
                  payment={detailAppt.payment}
                  session={detailAppt.session}
                  autoDone={detailAppt.autoDone}
                  fixed={detailAppt.fixed}
                  onSettled={() => setDetailId(null)}
                />
              ) : detailBlock?.external ? (
                <ExternalEventCard
                  block={detailBlock}
                  past={date < todayStr()}
                  onConvert={() => {
                    const g = detailBlock.guess;
                    setConvert({ blockId: detailBlock.id, clientId: g?.clientId, serviceIds: g?.serviceIds });
                    setTemp({ start: detailBlock.start, end: detailBlock.end });
                    setDetailId(null);
                    setNewKey((k) => k + 1);
                  }}
                />
              ) : detailBlock ? (
                <BlockCard
                  id={detailBlock.id}
                  date={date}
                  start={hhmm(detailBlock.start)}
                  end={hhmm(detailBlock.end)}
                  reason={detailBlock.reason}
                  professionalId={detailBlock.professionalId}
                  range={detailBlock.range}
                  clashes={detailBlock.clashes}
                  holiday={detailBlock.holiday}
                />
              ) : null}
            </ul>
            {detailAppt && canDrag(detailAppt.status) && showTip ? (
              <p className="mt-3 rounded-2xl bg-soft px-4 py-3 text-sm font-semibold text-primary-text">
                Dica: na agenda, segure o atendimento e arraste para mudar o horário, ou puxe a bolinha de cima ou de
                baixo para mudar a duração.
              </p>
            ) : null}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
}

/** Detalhe do evento de fora: origem discreta num círculo, só leitura e, se der, "Transformar em agendamento". */
function ExternalEventCard({ block, past, onConvert }: { block: AgendaBlock; past: boolean; onConvert: () => void }) {
  const src = block.external!;
  const g = block.guess;
  return (
    <li className="glass grid gap-3 rounded-2xl px-4 py-3">
      <div className="flex items-center gap-3">
        <span
          className="grid size-8 shrink-0 place-content-center rounded-full border border-[#d9d8e0] bg-[#f1f1f4] text-[#7c7a88]"
          aria-hidden="true"
        >
          <Icon name={src === "google" ? "google" : "phone"} size={16} />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold">Do {SOURCE_LABEL[src]}</p>
          <p className="text-xs font-semibold text-muted">
            Não é um atendimento do app. Ocupa o horário. Para mudar ou apagar, use o{" "}
            {src === "google" ? "Google Agenda" : "Calendário do iPhone"}.
          </p>
        </div>
      </div>
      {g ? (
        <p className="rounded-xl bg-soft px-3 py-2 text-sm font-semibold text-primary-text">
          Parece um atendimento: <b>{g.clientName}</b>
          {g.serviceNames.length ? ` · ${g.serviceNames.join(" + ")}` : ""}
        </p>
      ) : null}
      {past ? null : (
        <Botao
          type="button"
          onClick={onConvert}
          className={`flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold ${
            g ? "btn-tint" : "btn-glass"
          }`}
        >
          <Icon name="calendar" size={18} />
          Transformar em agendamento
        </Botao>
      )}
      {past ? null : (
        <p className="-mt-1 px-1 text-xs font-semibold text-muted">
          Depois, apague o evento no {src === "google" ? "Google Agenda" : "iPhone"} para ele não aparecer duas vezes.
        </p>
      )}
    </li>
  );
}
