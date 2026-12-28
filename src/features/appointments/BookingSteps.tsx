"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { Etapas } from "@/components/ui/Etapas";
import { CampoDia } from "@/components/ui/CampoDia";
import { Vidro } from "@/components/ui/Vidro";
import { RoletaHora } from "@/components/ui/RoletaHora";
import { CampoBusca } from "@/components/ui/CampoBusca";
import { Botao } from "@/components/ui/Botao";
import { useSheetSide } from "@/components/ui/AdaptiveSheet";
import { useArmado } from "@/lib/use-armado";
import type { PickerOption } from "@/components/ui/LetterPicker";
import { Contador } from "@/components/ui/Contador";
import { Icon } from "@/components/ui/Icon";
import { notify } from "@/components/feedback/toast";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { groupByLetter } from "@/lib/groupByLetter";
import { matchesPicker } from "@/lib/match-picker";
import { addDays, formatBRL, isDateStr, toInstant, todayStr } from "@/lib/dates";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { maskMoney } from "@/lib/money";
import { timeOptions } from "@/lib/time-grid";
import { weekdayOf, type Day } from "@/features/hours/slots";
import { formatDuration } from "@/features/services/catalog";
import { bookingText } from "@/features/reminders/text";
import { LINK_HOURS, linkOptions } from "@/features/payments/link-schedule";
import { packageExpiresOn, sessionValue, suggestedDeposit } from "@/features/wallet/rules";
import { offerForService } from "@/features/wallet/offer-pick";
import type { TemplateView } from "@/features/wallet/views";
import { SellPackageSheet } from "@/features/wallet/PackageSheets";
import {
  loadClientPackages,
  loadPackageTemplates,
  loadRunningPromotions,
  type RunningPromotion,
} from "@/features/wallet/actions";
import {
  chooseSession,
  outOfScopePackage,
  sessionsAvailable,
  sessionUseText,
  totalWithSession,
  type PackageOnHand,
  type PickedSession,
} from "@/features/wallet/session-use";
import { inScope, scopeNames } from "@/features/wallet/offer-scope";
import { SeloOferta } from "@/components/ui/SeloOferta";
import { useGlass } from "@/features/glass/useGlass";
import { bestPromotion } from "@/features/wallet/promotion-rules";
import { loadBirthdayGift } from "@/features/clients/birthday-actions";
import { giftOffCents, type Gift } from "@/features/clients/birthday-gift-rules";
import { bookingConflict, bookingExtras, bookingProfessionalHint, bookingSlots, type BookingExtras } from "./actions";
import { Dot } from "@/features/team/Dot";
import { daySpan, OUTSIDE_HOURS, outsideHours, pauseOverlap, pauseWarning } from "./agenda-grid";
import { WaitlistSheet } from "@/features/waitlist/WaitlistSheet";
import { bookingMoney, bookingNotice } from "./booking-notice";
import { BookingNoticeBlock, type NoticeBlock } from "./BookingNoticeBlock";
import { ReservedAsk } from "./ReservedAsk";
import type { ReservedSlot } from "./reserved-slots";
import type { ClientOption, ServiceOption } from "./options";
import { chosenWeek, type ProfessionalOption } from "@/features/team/agenda-scope";
import { METHOD_LABEL, type PaymentMethod } from "./payment";
import { centsToField, fieldToCents } from "./PaymentFields";
import { applyDiscount, parseDiscount, parseExtraCents, type DiscountKind } from "./pricing";
import { canApplyExtra, ExtraFields } from "./ExtraFields";
import { endTime } from "./duration";
import { DurationStepper } from "./DurationStepper";
import {
  PayoutChip,
  PayoutStatusLine,
  usePayout,
  usePayoutState,
  type PayoutState,
} from "@/features/payments/ui/PayoutChip";
import { chip, MethodChips, OptionSheet } from "./booking-ui";
import { PackagePaySheet } from "./PackagePaySheet";
import {
  defaultPackagePlan,
  packageDiscount,
  planDetail,
  planStillValid,
  planUsesLink,
  planValue,
} from "./package-pay";
import type { PackageSalePlan } from "@/features/wallet/package-sale";
import { Aba, Abas } from "@/components/ui/Abas";

/**
 * Agendar em passos curtos, uma pergunta por vez (prancha aprovada em 23/11): Para quem? → (Empresa, com 2+
 * profissionais: Quem vai atender?) → Qual serviço? →
 * Quando? (só horários livres que cabem na duração) → Tudo certo? (resumo com o total; desconto, sinal, "já pagou",
 * observação e prévia do WhatsApp são linhas opcionais que abrem um diálogo). O que já veio escolhido é pulado.
 * Tudo vai num <form> com os mesmos campos de antes (createAppointment não mudou).
 */

/** O índice é fixo; com uma profissional só o passo "Profissional" é pulado e some das bolinhas. */
const STEPS = ["Cliente", "Profissional", "Serviço", "Quando", "Conferir"] as const;
type StepIx = 0 | 1 | 2 | 3 | 4;
const CLIENT = 0;
const PRO = 1;
const SERVICE = 2;
const WHEN = 3;
const REVIEW = 4;
const MAX_SERVICES = 5;
const DEPOSIT_PCTS = [30, 50] as const;

const field = "min-h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base font-semibold";
const optionRow =
  "flex min-h-13 w-full items-center gap-3 rounded-2xl border px-3 text-left text-sm font-bold transition-colors";

const weekdayShort = (date: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short" })
    .format(new Date(`${date}T12:00:00Z`))
    .replace(".", "");
/** "Ter, 24/11" */
export const shortDay = (date: string) => {
  const w = weekdayShort(date);
  return `${w.charAt(0).toUpperCase()}${w.slice(1)}, ${date.slice(8)}/${date.slice(5, 7)}`;
};
const firstName = (s: string) => s.trim().split(/\s+/)[0] ?? s;

type Pay = {
  choice: "none" | "request" | "deposit" | "full";
  amount: string;
  method: PaymentMethod | null;
  /** Valor escolhido como % do total (100 = total): o pedido é recalculado quando o total muda. Digitado = vazio */
  pct?: number;
  /** Dia (AAAA-MM-DD) e hora (HH:MM) em que o link do pedido sai; vazio = na hora (só com "request") */
  linkDate?: string;
  linkTime?: string;
};

const depositForPct = (totalCents: number, pct: number) =>
  pct === 100 ? totalCents : suggestedDeposit(totalCents, pct);

/** "qua 9/12 · 9h": quando o link sai, curto para a pílula da linha do sinal. */
const linkPill = (date: string, time: string) =>
  `${weekdayShort(date)} ${Number(date.slice(8))}/${Number(date.slice(5, 7))} · ${Number(time.slice(0, 2))}${time.slice(3) === "00" ? "h" : `:${time.slice(3)}`}`;

export type BookingStepsProps = {
  formDomId: string;
  clients: ClientOption[];
  services: ServiceOption[];
  /** Salão com 2+: o que cada uma faz, com o preço e o tempo dela (no lugar de `services`). */
  servicesByPro?: Record<string, ServiceOption[]>;
  date: string;
  /** A pessoa está olhando esse dia (Calendário, vaga tocada): não troca de dia sozinho. */
  keepDay?: boolean;
  time?: string;
  /** false = horário só sugerido: não pula o "Quando?" */
  timeTapped?: boolean;
  clientId?: string;
  serviceIds?: string[];
  fromBlockId?: string;
  waitlistEntryId?: string;
  /** Abre o cadastro de cliente por cima do agendar ("Nova cliente"). */
  onNewClient?: () => void;
  week?: Day[] | null;
  depositPct: number;
  /** 2+ profissionais ativas: passo "Quem vai atender?". Vazio/ausente: nada muda na folha. */
  professionals?: ProfessionalOption[];
  /** Profissional já marcada (a do filtro da agenda ou a do login). */
  professionalId?: string;
  working: boolean;
  /** Erro de validação que voltou do servidor: leva ao passo do campo. */
  fieldErr: { code: ErrorCode; field?: string; reservedId?: string } | null;
  onSubmit: (fd: FormData) => void;
  /** false = o Agendar do último passo é o de vidro, de quem abriu a folha. */
  ownSubmit?: boolean;
  /** Avisa quando o rodapé é o Agendar e se ele pode ser tocado. */
  onFooter?: (footer: { ready: boolean; disabled: boolean }) => void;
};

export function BookingSteps(p: BookingStepsProps) {
  const side = useSheetSide();
  const glass = useGlass();
  const today = todayStr();
  // Quem atende: só existe escolha com 2+ profissionais ativas (com uma só o servidor usa a padrão, como sempre)
  const pros = p.professionals && p.professionals.length > 1 ? p.professionals : null;
  const tapped = !!p.time && p.timeTapped !== false;
  // Horário tocado numa coluna: já se sabe quem atende
  const fromColumn = tapped && !!p.professionalId;
  // O que já veio escolhido (cliente da ficha, serviço de Vagas, horário tocado na agenda) é pulado
  const [skip] = useState(
    () =>
      new Set<number>([
        ...(p.clientId ? [CLIENT] : []),
        ...(!pros || fromColumn ? [PRO] : []),
        ...(p.serviceIds?.length ? [SERVICE] : []),
        ...(tapped ? [WHEN] : []),
      ]),
  );
  const [pro, setPro] = useState(pros ? (p.professionalId ?? pros[0]!.id) : "");
  // Quem atende: a escolhida aqui ou, sem escolha (login de profissional), a que a tela recebeu
  const who = pro || p.professionalId || "";
  const servicesOf = (id: string) => p.servicesByPro?.[id] ?? p.services;
  const services = servicesOf(who);
  const [chosenIds, setServiceIds] = useState<string[]>(() =>
    (p.serviceIds ?? []).filter((id) => p.services.some((s) => s.id === id)).slice(0, MAX_SERVICES),
  );
  // O que ela não faz sai da conta (a lista muda junto com quem atende)
  const serviceIds = useMemo(
    () => chosenIds.filter((id) => services.some((s) => s.id === id)),
    [chosenIds, services],
  );
  /** Ela faz tudo o que está marcado? Se não, o "Qual serviço?" volta a ser perguntado. */
  const doesChosen = (id: string) => chosenIds.every((x) => servicesOf(id).some((s) => s.id === x));
  const nextAfter = (from: number, keepService = serviceIds.length > 0): StepIx => {
    for (let i = from + 1; i < REVIEW; i++) if (!skip.has(i) || (i === SERVICE && !keepService)) return i as StepIx;
    return REVIEW;
  };
  const [step, setStep] = useState<StepIx>(() => nextAfter(-1));
  const [dir, setDir] = useState<"fwd" | "back">("fwd");
  const [clientId, setClientId] = useState(p.clientId ?? "");
  const [date, setDate] = useState(p.date);
  const [time, setTime] = useState(p.time ?? "");
  /** Já está decidido (veio da coluna ou a pessoa tocou): a sugestão que chegar depois não troca. */
  const proPicked = useRef(fromColumn);
  const [hint, setHint] = useState<{
    clientId: string;
    suggestedId: string | null;
    nextFree: Record<string, string | null>;
  } | null>(null);
  const [custom, setCustom] = useState(false);
  const [kind, setKind] = useState<DiscountKind | "">("");
  const [raw, setRaw] = useState("");
  const [chosenPay, setPay] = useState<Pay>({ choice: "none", amount: "", method: null });
  const [notes, setNotes] = useState("");
  /** Duração ajustada no "Tudo certo?" (null = a do catálogo). Trocar os serviços volta ao padrão. */
  const [dur, setDur] = useState<number | null>(null);
  /** Extra (prancha D1): valor digitado ("20,50") e descrição opcional; só soma no total */
  const [extra, setExtra] = useState({ raw: "", label: "" });
  const [conflict, setConflict] = useState<{ key: string; hit: { at: string; label: string } | null } | null>(null);
  const [extras, setExtras] = useState<BookingExtras | null>(null);
  const [promos, setPromos] = useState<RunningPromotion[]>([]);
  const [usePromo, setUsePromo] = useState(true);
  /** Promoção em %: vale também sobre o valor adicional (padrão: só sobre o serviço). */
  const [promoOnExtra, setPromoOnExtra] = useState(false);
  /** Pacotes da cliente escolhida (com sessão sobrando) e se esta vez usa o pacote. */
  const [pkgs, setPkgs] = useState<{
    clientId: string;
    list: PackageOnHand[];
    /** modelos que ela já comprou (vale para o limite "1 por cliente") e serviços de venda pendente */
    bought: string[];
    pendingServiceIds: string[];
    /** crédito e SAIR do cliente, para o bloco da mensagem; `failed` = não deu para ler */
    creditCents: number;
    optedOut: boolean;
    failed: boolean;
  } | null>(null);
  const [usePkg, setUsePkg] = useState(true);
  /** Pacote à venda escolhido no "Qual serviço?": entra no agendamento como serviço e é vendido junto. */
  const [saleId, setSaleId] = useState<string | null>(null);
  /** Como o pacote à venda é pago (null = o padrão: tudo agora). */
  const [salePlan, setSalePlan] = useState<PackageSalePlan | null>(null);
  /** Pacotes à venda e valendo (não depende da cliente): vira o selo "Pacote à venda" no passo dos serviços. */
  const [offers, setOffers] = useState<TemplateView[]>([]);
  /** A profissional sem a chave de ofertas não vende pacote pelo agendar */
  const [sellsPackages, setSellsPackages] = useState(true);
  /** Validade padrão da carteira (dias): vale para o modelo que não define a sua */
  const [defaultValidDays, setDefaultValidDays] = useState<number | null>(null);
  /** Sobe depois de vender um pacote na própria folha: recarrega os pacotes da cliente. */
  const [pkgTick, setPkgTick] = useState(0);
  /** Presente de aniversário livre da cliente escolhida e se esta vez usa o presente. */
  const [gifts, setGifts] = useState<{ clientId: string; gift: Gift | null } | null>(null);
  /** Cliente para quem a pessoa desligou o presente: ao trocar de cliente o presente volta a valer (padrão: usar). */
  const [giftOffFor, setGiftOffFor] = useState<string | null>(null);
  const useGift = giftOffFor !== clientId;
  const setUseGift = (v: boolean) => setGiftOffFor(v ? null : clientId);
  /** Evento de fora virando agendamento: para que cliente, dia e hora marcaram "Avisar agora" (padrão: não avisar). */
  const [tellFor, setTellFor] = useState<string | null>(null);
  const [extrasFailed, setExtrasFailed] = useState(false);
  const [extrasTry, setExtrasTry] = useState(0);
  /** Reserva que a dona está decidindo: `time` = horário tocado no Quando?; null = o servidor barrou ao salvar. */
  const [askReserved, setAskReserved] = useState<{ id: string; time: string | null } | null>(null);
  /** "Cancelar reserva e agendar" já escolhido para este dia e horário (vai no formulário). */
  const [replace, setReplace] = useState<{ id: string; notify: boolean; key: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  /** Já andou entre passos: a partir daí a pergunta nova desliza e recebe o foco (na abertura, não). */
  const [moved, setMoved] = useState(false);

  useEffect(() => {
    let alive = true;
    void bookingExtras()
      .then((r) => {
        if (!alive) return;
        if (r.ok) setExtras(r.data);
        else setExtrasFailed(true);
      })
      .catch(() => alive && setExtrasFailed(true));
    return () => {
      alive = false;
    };
  }, [extrasTry]);

  // Promoções que ESTA cliente ainda pode usar (some a que já usou): recarrega ao trocar de cliente
  useEffect(() => {
    let alive = true;
    void loadRunningPromotions(clientId || undefined)
      .then((r) => alive && r.ok && setPromos(r.data))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [clientId]);

  useEffect(() => {
    let alive = true;
    void loadPackageTemplates()
      .then((r) => {
        if (!alive) return;
        if (!r.ok) return setSellsPackages(r.code !== "FORBIDDEN");
        setOffers(r.data.templates.filter((t) => t.status === "running"));
        setDefaultValidDays(r.data.validDays);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const hasPros = !!pros;
  useEffect(() => {
    if (!hasPros || !clientId) return;
    let alive = true;
    void bookingProfessionalHint(clientId)
      .then((r) => {
        if (!alive || !r.ok) return;
        setHint({ clientId, ...r.data });
        if (!proPicked.current && r.data.suggestedId) setPro(r.data.suggestedId);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [clientId, hasPros]);

  useEffect(() => {
    if (!clientId) return;
    let alive = true;
    const failed = {
      clientId,
      list: [],
      bought: [],
      pendingServiceIds: [],
      creditCents: 0,
      optedOut: false,
      failed: true,
    };
    void loadClientPackages(clientId)
      .then(
        (r) =>
          alive &&
          setPkgs(
            r.ok
              ? {
                  clientId,
                  list: r.data.packages,
                  bought: r.data.boughtTemplateIds,
                  pendingServiceIds: r.data.pendingServiceIds,
                  creditCents: r.data.creditCents,
                  optedOut: r.data.optedOut,
                  failed: false,
                }
              : failed,
          ),
      )
      .catch(() => alive && setPkgs(failed));
    return () => {
      alive = false;
    };
  }, [clientId, pkgTick]);

  useEffect(() => {
    if (!clientId) return;
    let alive = true;
    void loadBirthdayGift(clientId)
      .then((r) => alive && setGifts({ clientId, gift: r.ok ? r.data : null }))
      .catch(() => alive && setGifts({ clientId, gift: null }));
    return () => {
      alive = false;
    };
  }, [clientId]);

  // Erro do servidor: volta ao passo do campo
  const errField = p.fieldErr?.field;
  const [seenErr, setSeenErr] = useState(p.fieldErr);
  if (p.fieldErr !== seenErr) {
    setSeenErr(p.fieldErr);
    // Horário preso só por uma reserva: pergunta se mantém ou cancela (e repete o agendar se cancelar)
    if (p.fieldErr?.code === "SLOT_RESERVED" && p.fieldErr.reservedId)
      setAskReserved({ id: p.fieldErr.reservedId, time: null });
    // A reserva foi paga enquanto a dona decidia: a escolha de cancelar já não vale
    if (p.fieldErr) setReplace(null);
    const to: StepIx | null =
      errField === "clientId"
        ? CLIENT
        : errField === "serviceIds"
          ? SERVICE
          : errField === "time" || errField === "date"
            ? WHEN
            : p.fieldErr
              ? REVIEW
              : null;
    if (to !== null) {
      setDir("back");
      setStep(to);
    }
  }

  useEffect(() => {
    // Leitor de tela e teclado acompanham a pergunta nova (não na abertura)
    // Cada pergunta começa do topo
    scrollRef.current?.scrollTo({ top: 0 });
    if (moved) headRef.current?.focus({ preventScroll: true });
  }, [step, moved]);

  function go(to: StepIx) {
    setMoved(true);
    setDir(to < step ? "back" : "fwd");
    setStep(to);
  }

  const client = p.clients.find((c) => c.id === clientId) ?? null;
  const picked = serviceIds.map((id) => services.find((s) => s.id === id)).filter((s) => s !== undefined);
  const subtotal = picked.reduce((c, s) => c + s.priceCents, 0);
  const catalogMinutes = picked.reduce((m, s) => m + s.durationMin, 0);
  const minutes = dur ?? catalogMinutes;
  const durChanged = dur !== null && dur !== catalogMinutes;
  const discount = parseDiscount(kind, raw);
  // Promoção valendo: só sem desconto digitado (não somam); o servidor confere a vaga e se a cliente já usou
  // Pacote da cliente que cobre um dos serviços: mesma regra do servidor (session-use.chooseSession)
  // Pacote à venda escolhido: só vale se cobre um serviço marcado; a sessão 1 é dele (o servidor força) e ele
  // tira o pacote que a cliente já tinha, a promoção e o presente
  const clientOffers =
    pkgs && pkgs.clientId === clientId
      ? offers.filter((t) => t.editable !== false && (t.maxClients === null || !pkgs.bought.includes(t.id)))
      : [];
  const chosenSale = saleId
    ? (clientOffers.find((t) => t.id === saleId && t.serviceIds.some((id) => serviceIds.includes(id))) ?? null)
    : null;
  // Escolhido e depois trocou para quem está fora do escopo: não vende, e o Conferir explica
  const sale = chosenSale && (!who || inScope(chosenSale.professionalIds, who)) ? chosenSale : null;
  const saleOut = chosenSale && !sale ? chosenSale : null;
  // Por onde se recebe: só com Mercado Pago ativo (e a cliente com WhatsApp) dá para mandar link
  const payoutState = usePayoutState(!sale);
  const { payout } = payoutState;
  // Com pacote escolhido, o desconto digitado vale sobre o preço do pacote (o servidor não recebe desconto do horário)
  const pkgDisc = sale ? packageDiscount(sale.pricedCents, discount) : null;
  const salePrice = pkgDisc?.priceCents ?? 0;
  const salePick: PickedSession | null = sale
    ? {
        clientPackageId: "",
        name: sale.name,
        serviceIds: sale.serviceIds,
        valueCents: sessionValue(salePrice, sale.sessionsTotal, 0),
        left: sale.sessionsTotal - 1,
        total: sale.sessionsTotal,
        pending: true,
      }
    : null;
  const mine = pkgs && pkgs.clientId === clientId && isDateStr(date) ? pkgs.list : null;
  const pkgPick = !sale && mine ? chooseSession(mine, serviceIds, date, who) : null;
  const pkgOn = !!pkgPick && usePkg;
  const blocked = !sale && mine ? outOfScopePackage(mine, serviceIds, date, who) : null;
  // Promoção não soma com sessão de pacote; a de outra profissional nem aparece
  const extraCents = parseExtraCents(extra.raw) ?? 0;
  const visiblePromos = who ? promos.filter((x) => inScope(x.professionalIds, who)) : promos;
  const promo = kind || pkgOn || sale ? null : bestPromotion(visiblePromos, picked, promoOnExtra ? extraCents : 0);
  const promoOn = !!promo && usePromo;
  // Presente de aniversário: só vale no prazo e sem promoção, sessão de pacote ou desconto digitado (mesma regra do servidor)
  const giftPick =
    gifts &&
    gifts.clientId === clientId &&
    gifts.gift &&
    isDateStr(date) &&
    date <= gifts.gift.validUntil &&
    !promoOn &&
    !pkgOn &&
    !sale &&
    !kind
      ? gifts.gift
      : null;
  const giftCents = giftPick ? giftOffCents(subtotal, giftPick.pct) : 0;
  const giftOn = !!giftPick && giftCents > 0 && useGift;
  const priced = applyDiscount(
    subtotal,
    promoOn
      ? { kind: "brl", value: promo.offCents }
      : giftOn
        ? { kind: "brl", value: giftCents }
        : discount === "invalid" || sale
          ? null
          : discount,
  );
  const discountCents = pkgDisc ? pkgDisc.discountCents : priced.discountCents;
  const withSession = totalWithSession(priced.totalCents, picked, sale ? salePick : pkgOn ? pkgPick : null);
  // Extra soma depois do desconto e do pacote (mesma conta do servidor)
  const totalCents = withSession.totalCents + extraCents;
  const owedCents = withSession.owedCents + extraCents;
  // Com o pacote à venda, o que se paga no total é o preço do pacote + o resto (a sessão 1 já está no pacote)
  const grandCents = totalCents + (salePick && sale ? salePrice - salePick.valueCents : 0);
  const coveredCents = salePick
    ? Math.max(0, ...picked.filter((x) => salePick.serviceIds.includes(x.id)).map((x) => x.priceCents))
    : 0;
  const coveredId = salePick
    ? (picked.filter((x) => salePick.serviceIds.includes(x.id)).sort((a, b) => b.priceCents - a.priceCents)[0]?.id ??
      null)
    : null;
  /** Link de pagamento só com Mercado Pago ativo (conferido no payout real) e cliente que recebe WhatsApp */
  const canLink =
    payout?.kind === "mercadopago" && !!client && !client.noPhone && !(pkgs?.clientId === clientId && pkgs.optedOut);
  // Payout ainda não veio (ou falhou): o Agendar fica desabilitado e o plano escolhido não é descartado
  const payoutPending = !!sale && payoutState.status !== "ready";
  const plan: PackageSalePlan | null = sale
    ? salePlan &&
      (payoutPending ||
        planStillValid(salePlan, { templateId: sale.id, priceCents: salePrice, canLink, today, apptDate: date }))
      ? salePlan
      : defaultPackagePlan({ id: sale.id, pricedCents: salePrice }, canLink)
    : null;
  /** Total do passo "Qual serviço?": os outros serviços + o preço do pacote */
  const stepSubtotal = sale ? subtotal - coveredCents + salePrice : subtotal;
  // Pega a pausa (ex.: almoço): aviso e confirmação antes de salvar (não impede)
  // Pausa e "fora do expediente": pelo expediente de quem atende (com 2+ profissionais)
  const week = chosenWeek(pros, pro, p.week);
  const pause = time ? pauseOverlap({ date, time, minutes, week }) : null;
  const replaceNow = replace && replace.key === `${date}|${time}` ? replace : null;
  // Pedido em %: o valor sai do total de agora (desconto, adicional, serviço ou pacote mudam o total)
  const pay =
    chosenPay.choice === "request" && chosenPay.pct
      ? { ...chosenPay, amount: centsToField(depositForPct(owedCents, chosenPay.pct)) }
      : chosenPay;
  const depositCents = pay.choice === "request" || pay.choice === "deposit" ? fieldToCents(pay.amount) : null;
  // Valor digitado ou já recebido não muda sozinho: se o total baixou e ele ficou maior, avisa e não deixa agendar
  const depositOver = depositCents !== null && depositCents > owedCents;
  const startMin = time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) : 0;
  const outside =
    !!week &&
    !!time &&
    isDateStr(date) &&
    outsideHours({ start: startMin, end: startMin + Math.max(minutes, 1) }, daySpan(week[weekdayOf(date)]));

  // Duração mudada: confere se o atendimento (com o intervalo) atravessa o próximo horário ocupado
  const conflictKey =
    durChanged && time && isDateStr(date) ? `${date}|${time}|${serviceIds.join(",")}|${minutes}|${pro}` : "";
  useEffect(() => {
    if (!conflictKey) return;
    let alive = true;
    const [d, t, ids, m, who] = conflictKey.split("|");
    void bookingConflict({
      date: d!,
      time: t!,
      serviceIds: ids!.split(","),
      durationMin: Number(m),
      ignoreBlockId: p.fromBlockId ?? null,
      professionalId: who || null,
    })
      .then((r) => alive && r.ok && setConflict({ key: conflictKey, hit: r.data }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [conflictKey, p.fromBlockId]);
  const conflictHit = conflictKey && conflict?.key === conflictKey ? conflict.hit : null;

  // Pacote só com outra profissional: explica o porquê e oferece a troca
  const limited = saleOut ?? blocked;
  const switchTo = limited && pros ? (pros.find((x) => limited.professionalIds?.includes(x.id)) ?? null) : null;
  const outOfScope = limited
    ? {
        name: limited.name,
        forSale: !!saleOut,
        only: scopeNames(
          limited.professionalIds ?? [],
          Object.fromEntries(
            (limited.professionalIds ?? []).map((id, i) => [
              id,
              pros?.find((x) => x.id === id)?.label ?? blocked?.professionalNames?.[i] ?? "",
            ]),
          ),
        ),
        current: pros?.find((x) => x.id === who)?.label ?? null,
        switchTo: switchTo?.label ?? null,
      }
    : null;

  /** Troca quem atende; o horário fica se ela estiver livre nele, senão volta ao "Quando" já com ela marcada. */
  async function switchProfessional() {
    if (!switchTo) return;
    proPicked.current = true;
    setPro(switchTo.id);
    if (!doesChosen(switchTo.id)) return go(SERVICE);
    if (custom) return;
    const r = await bookingSlots(date, serviceIds, durChanged ? dur : null, switchTo.id).catch(() => null);
    if (r?.ok && r.data.slots.includes(time)) return;
    setTime("");
    go(WHEN);
  }

  const hasPhone = !!client && !client.noPhone;
  const info = pkgs && pkgs.clientId === clientId ? pkgs : null;
  const optedOut = !!info?.optedOut;
  const noticeFailed = extrasFailed || !!info?.failed;
  // Enquanto a mensagem não está à vista, não dá para confirmar; se a leitura falhou, dá
  const checking = hasPhone && !noticeFailed && (!extras || !info);
  const cantBook =
    p.working ||
    !clientId ||
    !picked.length ||
    !time ||
    !!conflictHit ||
    !!pkgDisc?.tooBig ||
    payoutPending ||
    depositOver ||
    checking;
  /** No último passo o rodapé é o botão final. */
  const bookable = step === REVIEW;
  // Toque duplo em "Continuar" (ou no horário): o botão final nasce no mesmo lugar e não pode agendar
  // A trava conta de quando o botão liga, não de quando o passo abre
  const armed = useArmado(bookable && !cantBook);
  const footer = useEffectEvent((ready: boolean, disabled: boolean) => p.onFooter?.({ ready, disabled }));
  useEffect(() => footer(bookable, cantBook), [bookable, cantBook]);

  // O que o servidor vai pedir de verdade, já descontados o crédito e a sessão do pacote
  const money = bookingMoney({
    request: pay.choice === "request" ? depositCents : null,
    paidNow: pay.choice === "full" ? owedCents : pay.choice === "deposit" ? (depositCents ?? 0) : 0,
    totalCents,
    owedCents,
    creditCents: info?.creditCents ?? 0,
  });

  const paidField =
    pay.choice === "full" ? "1" : pay.choice === "request" ? "request" : pay.choice === "deposit" ? "deposit" : "";
  // Prévia do WhatsApp: mesma função que monta a mensagem de verdade
  // Link agendado só vale com "Pedir ao cliente", com WhatsApp e num dia que ainda é véspera ou antes do horário
  const linkAt =
    pay.choice === "request" &&
    !!extras?.message.sends &&
    hasPhone &&
    !optedOut &&
    !!pay.linkDate &&
    !!pay.linkTime &&
    isDateStr(date) &&
    pay.linkDate < date
      ? { date: pay.linkDate, time: pay.linkTime }
      : null;
  const preview = (() => {
    // Sem telefone: nada sai no WhatsApp, então não há prévia
    if (!client || client.noPhone || !picked.length || !time || !isDateStr(date)) return null;
    return bookingText(
      {
        client: client.label,
        service: picked.map((s) => s.label).join(" + "),
        startsAt: toInstant(date, time),
        priceCents: totalCents,
        professional: pros?.find((x) => x.id === pro)?.label,
        session:
          pkgOn && extras?.message.packageLine !== false
            ? { n: pkgPick.total - pkgPick.left, total: pkgPick.total }
            : null,
        deposit: money.deposit
          ? {
              ...money.deposit,
              pixKey: extras?.message.proPixKeys?.[pro] ?? extras?.message.pixKey,
              laterAt: linkAt ? toInstant(linkAt.date, linkAt.time) : null,
            }
          : null,
        paid: money.paid,
      },
      new Date(),
      { template: extras?.message.template, name: extras?.message.name, fullName: extras?.message.fullName },
    );
  })();

  // Horário que já passou o servidor não avisa
  const future = !!time && isDateStr(date) && toInstant(date, time) > new Date();
  // Pedido que sobrou sai de qualquer jeito (leva o valor e o Pix), então não há o que escolher
  const askTell = !!p.fromBlockId && !!extras?.message.sends && hasPhone && !optedOut && !money.deposit && future;
  const tellKey = `${clientId}|${date}|${time}`;
  const tellNow = askTell && tellFor === tellKey;
  const notice = bookingNotice({
    connected: !!extras?.message.connected,
    sends: !!extras?.message.sends,
    future,
    fromBlock: !!p.fromBlockId,
    tellNow,
    optedOut,
    deposit: money.deposit,
    linkAt: money.deposit ? linkAt : null,
    plan,
  });
  const noticeBlock: NoticeBlock = noticeFailed
    ? {
        status: "failed",
        // Sem pedido de sinal nada obriga o envio, e sem a caixa "Avisar" vai notifyClient=0
        unsent: !!p.fromBlockId && !money.deposit,
        onRetry: () => {
          if (extrasFailed) {
            setExtrasFailed(false);
            setExtrasTry((n) => n + 1);
          }
          if (info?.failed) {
            setPkgs(null);
            setPkgTick((n) => n + 1);
          }
        },
      }
    : !extras || !info
      ? { status: "loading" }
      : optedOut
        ? { status: "optedOut" }
        : {
            status: "ready",
            now: notice.now,
            later: notice.later,
            ask: askTell ? { checked: tellNow, onChange: (v) => setTellFor(v ? tellKey : null) } : null,
            onPreview: null,
          };
  const passo = `Passo ${!pros && step > PRO ? step : step + 1} de ${pros ? 5 : 4}`;
  const risquinhos = (
            <ol
              aria-label={passo}
              className="ml-auto flex gap-1.5 md:mr-12"
            >
              {STEPS.map((s, i) =>
                i === PRO && !pros ? null : (
                  <li key={s} aria-current={i === step ? "step" : undefined}>
                    <span className="sr-only">{s}</span>
                    <span
                      aria-hidden="true"
                      className={`block h-1.5 w-6 rounded-full transition-colors ${i <= step ? "bg-primary" : "bg-line"}`}
                    />
                  </li>
                ),
              )}
            </ol>
  );

  return (
    <form
      ref={formRef}
      id={p.formDomId}
      onSubmit={(e) => {
        e.preventDefault();
        if (p.working) return;
        // Enter no meio dos passos avança em vez de agendar
        if (step < REVIEW) {
          if (canContinue(step)) go(nextAfter(step));
          return;
        }
        // Aqui cobre botão, Enter e o botão de vidro
        if (!armed() || conflictHit || payoutPending || depositOver || checking) return;
        p.onSubmit(new FormData(e.currentTarget));
      }}
      className={
        side === "right" ? "grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_15rem] gap-6" : "flex min-h-0 flex-1 flex-col"
      }
    >
      {p.fromBlockId ? <input type="hidden" name="fromBlockId" value={p.fromBlockId} /> : null}
      {p.waitlistEntryId ? <input type="hidden" name="waitlistEntryId" value={p.waitlistEntryId} /> : null}
      <input type="hidden" name="clientId" value={clientId} />
      {pros ? <input type="hidden" name="professionalId" value={pro} /> : null}
      {serviceIds.map((id) => (
        <input key={id} type="hidden" name="serviceIds" value={id} />
      ))}
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="time" value={time} />
      {replaceNow ? (
        <>
          <input type="hidden" name="replaceReservedId" value={replaceNow.id} />
          <input type="hidden" name="replaceNotify" value={replaceNow.notify ? "1" : "0"} />
        </>
      ) : null}
      <input type="hidden" name="discountKind" value={sale ? "" : kind} />
      <input type="hidden" name="discountValue" value={kind && !sale ? raw : ""} />
      <input type="hidden" name="durationMin" value={durChanged ? String(dur) : ""} />
      <input type="hidden" name="extraValue" value={extraCents ? extra.raw : ""} />
      <input type="hidden" name="extraLabel" value={extraCents ? extra.label.trim() : ""} />
      <input type="hidden" name="notes" value={notes} />
      {promoOn ? <input type="hidden" name="usePromotion" value="1" /> : null}
      {promoOn && promoOnExtra ? <input type="hidden" name="promotionOnExtra" value="1" /> : null}
      {giftOn ? <input type="hidden" name="useBirthdayGift" value="1" /> : null}
      {pkgPick && !usePkg ? <input type="hidden" name="usePackage" value="0" /> : null}
      {plan ? <input type="hidden" name="packageSale" value={JSON.stringify(plan)} /> : null}
      {/* Sem marcar, não avisa; vale também enquanto a conferência do WhatsApp não chegou */}
      {/* Com pedido em aberto o servidor manda mesmo com "0" */}
      {p.fromBlockId ? <input type="hidden" name="notifyClient" value={tellNow ? "1" : "0"} /> : null}
      <input type="hidden" name="paid" value={paidField} />
      <input type="hidden" name="depositAmount" value={depositCents !== null ? pay.amount : ""} />
      <input type="hidden" name="depositLinkDate" value={linkAt?.date ?? ""} />
      <input type="hidden" name="depositLinkTime" value={linkAt?.time ?? ""} />
      <input
        type="hidden"
        name="paymentMethod"
        value={(pay.choice === "full" || pay.choice === "deposit") && pay.method ? pay.method : ""}
      />

      <ReservedAsk
        nested
        reservedId={askReserved?.id ?? ""}
        open={!!askReserved}
        onKeep={() => setAskReserved(null)}
        onReplace={(notifyClient) => {
          const q = askReserved;
          setAskReserved(null);
          if (!q) return;
          if (q.time !== null) {
            // Tocou no horário reservado: segue para o "Tudo certo?" já com o cancelamento marcado
            setTime(q.time);
            setCustom(false);
            setReplace({ id: q.id, notify: notifyClient, key: `${date}|${q.time}` });
            go(REVIEW);
            return;
          }
          // O servidor barrou ao salvar: repete o mesmo agendar cancelando a reserva
          if (p.working) return; // já está salvando: o toque repetido não faz nada
          if (!formRef.current) {
            notify.warning("Não deu para cancelar a reserva", "Toque em Agendar de novo para tentar outra vez.");
            return;
          }
          const fd = new FormData(formRef.current);
          fd.set("replaceReservedId", q.id);
          fd.set("replaceNotify", notifyClient ? "1" : "0");
          setReplace({ id: q.id, notify: notifyClient, key: `${date}|${time}` });
          p.onSubmit(fd);
        }}
      />

      <div className="flex min-h-0 flex-1 flex-col">
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4 pb-3 md:px-0">
          <div className={glass && step === CLIENT ? "hidden" : "flex min-h-11 items-center gap-2"}>
            {step > 0 ? (
              <button
                type="button"
                onClick={() => go((step === SERVICE && !pros ? CLIENT : step - 1) as StepIx)}
                aria-label="Voltar"
                className="grid size-11 shrink-0 place-items-center rounded-full bg-soft text-primary-text"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="size-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="m15 6-6 6 6 6" />
                </svg>
              </button>
            ) : null}
            {step > 0 && client ? <span className="truncate text-sm font-bold">{client.label}</span> : null}
            {glass ? null : risquinhos}
          </div>
          {glass ? (
            <Etapas
              nomes={STEPS.filter((_, i) => pros || i !== PRO)}
              atual={!pros && step > PRO ? step - 1 : step}
              label={passo}
              className="mb-3"
            >
              {risquinhos}
            </Etapas>
          ) : null}

          <div key={step} className="bk-step" data-in={moved ? dir : undefined}>
            {step === CLIENT ? (
              <ClientStep
                headRef={headRef}
                clients={p.clients}
                recentIds={extras?.recentClientIds ?? []}
                value={clientId}
                onPick={(id) => {
                  setClientId(id);
                  setSaleId(null);
                  go(nextAfter(CLIENT));
                }}
                onNewClient={p.onNewClient}
              />
            ) : step === PRO && pros ? (
              <ProStep
                headRef={headRef}
                professionals={pros}
                value={pro}
                suggestedId={hint && hint.clientId === clientId ? hint.suggestedId : null}
                nextFree={hint && hint.clientId === clientId ? hint.nextFree : null}
                onPick={(id) => {
                  proPicked.current = true;
                  // Outra agenda: o horário escolhido nos livres já não vale
                  if (id !== pro && !custom && !skip.has(WHEN)) setTime("");
                  setPro(id);
                  go(nextAfter(PRO, doesChosen(id) && chosenIds.length > 0));
                }}
              />
            ) : step === SERVICE ? (
              <ServiceStep
                headRef={headRef}
                services={services}
                packages={
                  pkgs && pkgs.clientId === clientId
                    ? pkgs.list.filter(
                        (k) => sessionsAvailable(k) > 0 && (k.expiresOn === null || k.expiresOn >= today),
                      )
                    : []
                }
                // Login de profissional: quem atende já se sabe, então a promoção de outra nem aparece
                promos={pros ? promos : visiblePromos}
                // O selo espera os pacotes da cliente carregarem: não pisca nem oferece o que ela já tem
                offers={clientOffers}
                pendingServiceIds={pkgs && pkgs.clientId === clientId ? pkgs.pendingServiceIds : []}
                offerTo={
                  pkgs && pkgs.clientId === clientId && clientId && client ? { id: clientId, name: client.label } : null
                }
                saleId={sale?.id ?? null}
                onSale={(t, serviceId) => {
                  setDur(null);
                  if (!t) return setSaleId(null);
                  setSaleId(t.id);
                  if (!serviceIds.includes(serviceId)) setServiceIds([...serviceIds, serviceId]);
                }}
                value={serviceIds}
                onChange={(ids) => {
                  setServiceIds(ids);
                  setDur(null);
                  // Tirou todos os serviços que o pacote cobre: o pacote sai junto
                  const t = clientOffers.find((o) => o.id === saleId);
                  if (t && !t.serviceIds.some((id) => ids.includes(id))) setSaleId(null);
                  // Só existe um serviço: escolheu, avança
                  if (services.length === 1 && ids.length === 1) go(nextAfter(SERVICE));
                }}
              />
            ) : step === WHEN ? (
              <WhenStep
                keepDay={p.keepDay}
                headRef={headRef}
                today={today}
                date={date}
                time={time}
                serviceIds={serviceIds}
                professional={pros?.find((x) => x.id === pro) ?? null}
                professionalId={pro}
                onProfessional={() => go(PRO)}
                client={client}
                serviceNames={picked.map((s) => s.label).join(" + ")}
                minutes={minutes}
                durationMin={durChanged ? dur : null}
                custom={custom}
                outside={outside}
                pauseText={pause ? pauseWarning(pause) : null}
                // SLOT_RESERVED e RESERVATION_PAID têm a pergunta e o toast próprios
                error={
                  p.fieldErr &&
                  (errField === "time" || errField === "date") &&
                  p.fieldErr.code !== "SLOT_RESERVED" &&
                  p.fieldErr.code !== "RESERVATION_PAID"
                    ? messageFor(p.fieldErr.code)
                    : null
                }
                onReserved={(t, id) => setAskReserved({ id, time: t })}
                onDate={(d) => {
                  setDate(d);
                  if (!custom) setTime("");
                }}
                onTime={(t, fromSlots) => {
                  setTime(t);
                  if (fromSlots) {
                    setCustom(false);
                    go(REVIEW);
                  }
                }}
                onCustom={() => {
                  setCustom(true);
                  if (!time) setTime("09:00");
                }}
              />
            ) : (
              <ReviewStep
                headRef={headRef}
                client={client}
                date={date}
                time={time}
                picked={picked}
                minutes={minutes}
                durChanged={durChanged}
                onDuration={(m) => setDur(m === catalogMinutes ? null : m)}
                conflict={conflictHit}
                subtotal={subtotal}
                extra={extra}
                extraCents={extraCents}
                onExtra={setExtra}
                discountCents={discountCents}
                discountLabel={
                  promoOn
                    ? `${promo.promo.name ?? "promoção"} −${promo.promo.label}`
                    : giftOn
                      ? `presente de aniversário −${giftPick.pct}%`
                      : kind === "pct" && discount && discount !== "invalid"
                        ? `${discount.value}%`
                        : null
                }
                promo={promo}
                usePromo={usePromo}
                setUsePromo={setUsePromo}
                promoOnExtra={promoOnExtra}
                setPromoOnExtra={setPromoOnExtra}
                gift={
                  giftPick && giftCents > 0
                    ? { pct: giftPick.pct, validUntil: giftPick.validUntil, offCents: giftCents }
                    : null
                }
                useGift={useGift}
                setUseGift={setUseGift}
                pauseText={pause ? pauseWarning(pause) : null}
                totalCents={grandCents}
                owedCents={owedCents}
                pkg={pkgPick}
                outOfScope={outOfScope}
                onSwitchProfessional={() => void switchProfessional()}
                usePkg={usePkg}
                setUsePkg={setUsePkg}
                offerTo={sellsPackages && !sale && clientId && client ? { id: clientId, name: client.label } : null}
                phone={client && !client.noPhone ? (client.hint ?? "") : ""}
                sale={sale}
                coveredId={coveredId}
                plan={plan}
                setPlan={setSalePlan}
                canLink={canLink}
                payoutState={payoutState}
                validDays={sale?.validDays ?? defaultValidDays}
                linkEnabled={extras?.linkEnabled ?? false}
                onSold={() => setPkgTick((n) => n + 1)}
                outside={outside}
                kind={kind}
                raw={raw}
                discountInvalid={discount === "invalid" || !!pkgDisc?.tooBig || errField === "discountValue"}
                discountTooBig={!!pkgDisc?.tooBig}
                onDiscount={(k, r) => {
                  setKind(k);
                  setRaw(r);
                }}
                pay={pay}
                setPay={setPay}
                today={today}
                canScheduleLink={!!extras?.message.sends && hasPhone && !optedOut}
                linkAt={money.deposit ? linkAt : null}
                optedOut={optedOut}
                depositPct={p.depositPct}
                depositError={errField === "depositAmount"}
                notes={notes}
                setNotes={setNotes}
                preview={preview}
                notice={noticeBlock}
                showPreview={notice.confirmation}
                onEdit={go}
                fieldErr={p.fieldErr}
              />
            )}
          </div>
        </div>

        <div
          hidden={bookable && p.ownSubmit === false}
          className="border-t border-line px-5 pt-3 pb-[max(env(safe-area-inset-bottom),20px)] md:px-0 md:pb-0"
        >
          {step === CLIENT ? (
            <p className="py-2 text-sm font-semibold text-muted">Passo 1 de {pros ? 5 : 4} · toque no cliente</p>
          ) : step === PRO ? (
            <p className="py-2 text-sm font-semibold text-muted">Toque em quem vai atender</p>
          ) : step === SERVICE || step === WHEN ? (
            <div className="flex items-center gap-3">
              <p className="min-w-0 flex-1 text-xs font-bold leading-tight text-muted" aria-live="polite">
                {step === SERVICE ? (
                  picked.length ? (
                    <>
                      {picked.length} {picked.length > 1 ? "serviços" : "serviço"}
                      {sale ? " + pacote" : ""} · {formatDuration(minutes)}
                      <b className="block text-lg tabular-nums text-fg">
                        <Contador value={stepSubtotal / 100} format={BRL}>
                          {formatBRL(stepSubtotal)}
                        </Contador>
                      </b>
                    </>
                  ) : (
                    "Escolha pelo menos um"
                  )
                ) : time ? (
                  <>
                    {shortDay(date)}
                    <b className="block text-lg tabular-nums text-fg">{time}</b>
                  </>
                ) : (
                  "Escolha um horário"
                )}
              </p>
              <Botao
                type="button"
                disabled={!canContinue(step)}
                onClick={() => go(nextAfter(step))}
                className="btn-tint flex min-h-13 items-center justify-center rounded-full px-7 font-bold disabled:opacity-50"
              >
                Continuar
              </Botao>
            </div>
          ) : p.ownSubmit === false ? null : (
            <Botao
              type="submit"
              disabled={cantBook}
              className="btn-tint flex min-h-13 w-full items-center justify-center rounded-full px-5 font-bold disabled:opacity-50"
            >
              Confirmar agendamento
            </Botao>
          )}
        </div>
      </div>

      {side === "right" ? (
        <aside aria-label="Resumo" className="hidden border-l border-line pl-5 md:grid md:grid-cols-1 md:content-start md:gap-2">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">Resumo</p>
          <p className="font-bold">{client?.label ?? "—"}</p>
          {picked.map((s) => (
            <p key={s.id} className="flex justify-between gap-2 text-sm font-semibold">
              <span className="truncate">{s.label}</span>
              <span className="tabular-nums">{formatBRL(s.priceCents)}</span>
            </p>
          ))}
          {time ? (
            <p className="flex justify-between text-sm font-semibold">
              <span>{shortDay(date)}</span>
              <span className="tabular-nums">
                {time}–{endTime(time, minutes)}
              </span>
            </p>
          ) : null}
          {extraCents ? (
            <p className="flex justify-between gap-2 text-sm font-semibold">
              <span className="truncate">{extra.label.trim() || "Valor adicional"}</span>
              <span className="tabular-nums">+ {formatBRL(extraCents)}</span>
            </p>
          ) : null}
          {discountCents ? (
            <p className="flex justify-between text-sm font-semibold text-ok">
              <span>Desconto</span>
              <span className="tabular-nums">−{formatBRL(discountCents)}</span>
            </p>
          ) : null}
          <p className="mt-1 flex items-baseline justify-between border-t border-dashed border-line pt-2">
            <span className="text-sm font-bold">Total</span>
            <b className="text-2xl tabular-nums text-primary-text">{formatBRL(grandCents)}</b>
          </p>
          {step < REVIEW ? <p className="text-xs font-semibold text-muted">Desconto e sinal no último passo.</p> : null}
        </aside>
      ) : null}
    </form>
  );

  function canContinue(s: StepIx) {
    if (s === CLIENT) return !!clientId;
    if (s === PRO) return !!pro;
    if (s === SERVICE) return picked.length > 0;
    if (s === WHEN) return !!time && isDateStr(date);
    return true;
  }
}

const BRL = { style: "currency", currency: "BRL" } as const;

function Heading({
  headRef,
  title,
  hint,
}: {
  headRef: React.RefObject<HTMLHeadingElement | null>;
  title: string;
  hint?: string;
}) {
  return (
    <div className="pt-3 pb-3">
      <h3 ref={headRef} tabIndex={-1} className="text-2xl font-bold tracking-tight outline-none">
        {title}
      </h3>
      {hint ? <p className="text-sm font-semibold text-muted">{hint}</p> : null}
    </div>
  );
}

/** Passo 1: recentes no topo (1 toque), busca e a lista por letra. Tocou, avança. */
function ClientStep({
  headRef,
  clients,
  recentIds,
  value,
  onPick,
  onNewClient,
}: {
  headRef: React.RefObject<HTMLHeadingElement | null>;
  clients: PickerOption[];
  recentIds: string[];
  value: string;
  onPick: (id: string) => void;
  onNewClient?: () => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim();
  const groups = useMemo(
    () => groupByLetter(q ? clients.filter((o) => matchesPicker(o, q)) : clients),
    [clients, q],
  );
  const recents = q
    ? []
    : recentIds
        .map((id) => clients.find((c) => c.id === id))
        .filter((c) => c !== undefined)
        .slice(0, 4);
  const anchor = (l: string) => `bk-cli-${l === "#" ? "num" : l}`;

  return (
    <div>
      <Heading headRef={headRef} title="Para quem?" hint="Toque no cliente ou busque por nome ou número" />
      <CampoBusca
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Nome ou número"
        aria-label="Buscar cliente"
        className={field}
      />
      {onNewClient ? (
        <button
          type="button"
          onClick={onNewClient}
          className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-primary-text"
        >
          <Icon name="plus" size={16} />
          Novo cliente
        </button>
      ) : null}
      {recents.length ? (
        <section aria-label="Recentes" className="pt-4">
          <p className="pb-2 text-xs font-bold uppercase tracking-wide text-muted">Recentes</p>
          <div className="grid grid-cols-4 gap-2">
            {recents.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={value === c.id}
                onClick={() => onPick(c.id)}
                className="grid justify-items-center gap-1.5 rounded-2xl py-1 text-xs font-bold"
              >
                <span
                  aria-hidden="true"
                  className={`grid size-13 place-items-center rounded-full text-lg ${value === c.id ? "bg-primary text-on-primary" : "bg-soft text-primary-text"}`}
                >
                  {c.label.trim().charAt(0).toUpperCase()}
                </span>
                <span className="w-full truncate text-center">{firstName(c.label)}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
      {groups.length > 1 ? (
        <nav aria-label="Índice de letras" className="flex flex-wrap gap-1.5 pt-4">
          {groups.map((g) => (
            <a
              key={g.letter}
              href={`#${anchor(g.letter)}`}
              onClick={(e) => {
                e.preventDefault();
                document.getElementById(anchor(g.letter))?.scrollIntoView({ block: "start", behavior: "smooth" });
              }}
              className="grid size-9 place-items-center rounded-full bg-soft text-sm font-bold text-primary-text"
            >
              {g.letter}
            </a>
          ))}
        </nav>
      ) : null}
      <div className="pt-2">
        {groups.length === 0 ? (
          <p className="py-8 text-center text-sm font-semibold text-muted">Nada encontrado para “{query}”.</p>
        ) : (
          groups.map((g) => (
            <section key={g.letter} id={anchor(g.letter)} aria-label={g.letter} className="scroll-mt-2">
              <h4 className="letra-fixa sticky top-0 z-10 bg-[color-mix(in_srgb,var(--surface)_92%,transparent)] py-1 text-xs font-bold text-primary-text backdrop-blur">
                {g.letter}
              </h4>
              <ul className="divide-y divide-line">
                {g.items.map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      aria-pressed={value === o.id}
                      onClick={() => onPick(o.id)}
                      className="flex min-h-13 w-full items-center justify-between gap-3 py-2 text-left"
                    >
                      <span className="grid">
                        <span className="text-base font-semibold">{o.label}</span>
                        {o.hint ? <span className="text-sm font-semibold text-muted">{o.hint}</span> : null}
                      </span>
                      {value === o.id ? <Icon name="checkCircle" size={20} /> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

/** Mais ofertas que isso na lista, e o selo que corre vira barulho: volta a linha de texto. */
const MAX_SELOS = 2;

/** Passo 2: serviços em cartões (vários, na ordem do toque), com valor e duração. */
export function ServiceStep({
  headRef,
  services,
  packages,
  promos,
  offers,
  pendingServiceIds,
  offerTo,
  saleId,
  onSale,
  value,
  onChange,
}: {
  headRef: React.RefObject<HTMLHeadingElement | null>;
  services: ServiceOption[];
  /** pacotes ativos da cliente (com sessão sobrando e dentro da validade); vazio = não mostra nada */
  packages: PackageOnHand[];
  /** promoções valendo que a cliente ainda pode usar (o pacote do mesmo serviço vale mais: não soma) */
  promos: RunningPromotion[];
  /** pacotes à venda e valendo; o selo só aparece com cliente escolhida e sem pacote dela para o serviço */
  offers: TemplateView[];
  /** serviços de uma venda de pacote ainda aberta (link não pago): não oferece de novo */
  pendingServiceIds: string[];
  offerTo: { id: string; name: string } | null;
  /** Pacote à venda já escolhido (null = nenhum); tocar no selo marca ou desmarca */
  saleId: string | null;
  onSale: (t: TemplateView | null, serviceId: string) => void;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const full = value.length >= MAX_SERVICES;
  const offerOf = (s: ServiceOption) =>
    packages.some((k) => k.serviceIds.includes(s.id)) ? null : bestPromotion(promos, [{ id: s.id, priceCents: s.priceCents }]);
  const badges = useGlass() && services.filter(offerOf).length <= MAX_SELOS;
  return (
    <div>
      <Heading headRef={headRef} title="Qual serviço?" hint={`Pode escolher mais de um (até ${MAX_SERVICES})`} />
      {services.length === 0 ? (
        <p className="text-sm font-semibold text-muted">Nenhum serviço ligado a quem vai atender. Ajuste em Serviços.</p>
      ) : null}
      <ul className="grid gap-2">
        {services.map((s) => {
          const on = value.includes(s.id);
          const pkg = packages.find((k) => k.serviceIds.includes(s.id));
          const offer = offerOf(s);
          const left = offer && offer.promo.left !== null ? ` · restam ${offer.promo.left} de ${offer.promo.maxClients}` : "";
          const sale = pkg || !offerTo || pendingServiceIds.includes(s.id) ? null : offerForService(offers, s.id);
          return (
            <li key={s.id} className={`min-w-0 ${offer && badges ? "relative mt-2" : ""}`}>
              <button
                data-ajuda=""
                type="button"
                aria-pressed={on}
                disabled={!on && full}
                onClick={() => onChange(on ? value.filter((x) => x !== s.id) : [...value, s.id])}
                className={`${optionRow} ${on ? "border-primary bg-soft" : "border-line bg-surface"} disabled:opacity-50`}
              >
                <span
                  aria-hidden="true"
                  className={`grid size-6 shrink-0 place-items-center rounded-full border-2 ${on ? "border-primary bg-primary text-on-primary" : "border-line"}`}
                >
                  {on ? (
                    <svg
                      viewBox="0 0 24 24"
                      className="size-3.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m5 12.5 4.5 4.5L19 7.5" />
                    </svg>
                  ) : null}
                </span>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate text-base">{s.label}</span>
                  <span className="text-xs font-semibold text-muted">{formatDuration(s.durationMin)}{badges ? left : ""}</span>
                  {pkg ? (
                    <span className="truncate text-xs font-semibold text-primary">
                      {pkg.pending ? "Pacote aguardando pagamento" : "Pacote ativo"} · {pkg.name} ·{" "}
                      {sessionsAvailable(pkg)} {sessionsAvailable(pkg) === 1 ? "sessão" : "sessões"}
                    </span>
                  ) : null}
                  {offer && !badges ? (
                    <span className="truncate text-xs font-semibold text-primary">
                      Promoção −{offer.promo.label}
                      {left}
                    </span>
                  ) : null}
                </span>
                <span className="grid justify-items-end text-base tabular-nums">
                  {offer ? <s className="text-xs font-semibold text-muted">{formatBRL(s.priceCents)}</s> : null}
                  {formatBRL(offer ? s.priceCents - offer.offCents : s.priceCents)}
                </span>
                {offer && badges ? <SeloOferta>{`Promoção −${offer.promo.label}`}</SeloOferta> : null}
              </button>
              {sale && offerTo ? (
                <button
                  type="button"
                  aria-pressed={saleId === sale.id}
                  disabled={saleId !== sale.id && !value.includes(s.id) && full}
                  onClick={() => onSale(saleId === sale.id ? null : sale, s.id)}
                  className={`mt-1 flex min-h-11 w-full items-center gap-2 rounded-full px-4 text-left text-sm font-bold transition-colors disabled:opacity-50 ${
                    saleId === sale.id ? "bg-primary text-on-primary" : "btn-tint"
                  }`}
                >
                  <Icon name="ticket" size={16} />
                  <span className="min-w-0 flex-1 truncate">
                    {saleId === sale.id ? "Levar o pacote" : "Pacote à venda"} · {sale.name} · {sale.sessionsTotal}{" "}
                    sessões · {formatBRL(sale.pricedCents)}
                  </span>
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Passo "Quem vai atender?" (só Empresa com 2+ profissionais). */
function ProStep({
  headRef,
  professionals,
  value,
  suggestedId,
  nextFree,
  onPick,
}: {
  headRef: React.RefObject<HTMLHeadingElement | null>;
  professionals: ProfessionalOption[];
  value: string;
  suggestedId: string | null;
  /** null enquanto carrega. */
  nextFree: Record<string, string | null> | null;
  onPick: (id: string) => void;
}) {
  return (
    <div>
      <Heading headRef={headRef} title="Quem vai atender?" />
      <ul className="grid gap-2">
        {professionals.map((x) => {
          const on = x.id === value;
          const free = nextFree?.[x.id];
          return (
            <li key={x.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onPick(x.id)}
                className={`${optionRow} ${on ? "border-primary bg-soft" : "border-line bg-surface"}`}
              >
                <Dot name={x.label} color={x.color} />
                <span className="grid min-w-0 flex-1">
                  <span className="truncate text-base">{x.label}</span>
                  {nextFree ? (
                    <span className="text-xs font-semibold text-muted">
                      {free ? `Livre hoje às ${free}` : "Sem horário hoje"}
                    </span>
                  ) : null}
                </span>
                {x.id === suggestedId ? (
                  <span className="rounded-full bg-primary px-3 py-1 text-xs text-on-primary">Atende ela</span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Passo 3: dia numa faixa e os horários livres que cabem na duração; "Outro horário" abre o seletor livre. */
function WhenStep({
  keepDay,
  headRef,
  today,
  date,
  time,
  serviceIds,
  professional,
  professionalId,
  onProfessional,
  client,
  serviceNames,
  minutes,
  durationMin,
  custom,
  outside,
  pauseText,
  error,
  onDate,
  onTime,
  onReserved,
  onCustom,
}: {
  keepDay?: boolean;
  headRef: React.RefObject<HTMLHeadingElement | null>;
  today: string;
  date: string;
  time: string;
  serviceIds: string[];
  /** Com 2+ profissionais: quem atende (os horÃ¡rios livres sÃ£o os da agenda dela). null = sem escolha. */
  professional: ProfessionalOption | null;
  professionalId: string;
  /** Voltar ao passo "Quem vai atender?". */
  onProfessional: () => void;
  /** Cliente escolhida e nome dos serviÃ§os: a lista de espera jÃ¡ nasce com eles */
  client: ClientOption | null;
  serviceNames: string;
  minutes: number;
  /** Duração ajustada no "Tudo certo?" (null = a do catálogo): os horários livres usam a corrente. */
  durationMin: number | null;
  custom: boolean;
  outside: boolean;
  pauseText: string | null;
  /** Erro do servidor no horário (ex.: acabou de ser ocupado) */
  error: string | null;
  onDate: (d: string) => void;
  onTime: (t: string, fromSlots: boolean) => void;
  /** Tocou num horário reservado (sinal pedido e não pago): a tela pergunta se mantém ou cancela. */
  onReserved: (time: string, reservedId: string) => void;
  onCustom: () => void;
}) {
  const start = date < today ? date : today;
  const days = Array.from({ length: 14 }, (_, i) => addDays(start, i));
  const glass = useGlass();
  // Em vidro o dia abre um calendário: dentro de um <label>, tocar nele reabriria o campo
  const Rotulo = glass ? "div" : "label";
  const [retry, setRetry] = useState(0);
  const [waitOpen, setWaitOpen] = useState(false);
  const key = `${date}|${serviceIds.join(",")}|${durationMin ?? ""}|${professionalId}|${retry}`;
  // Resposta marcada com o pedido: trocar de dia mostra o carregando até chegar a do dia novo
  const [res, setRes] = useState<
    { key: string; list: string[]; reserved: ReservedSlot[]; closed: boolean } | { key: string; error: true } | null
  >(null);
  useEffect(() => {
    let alive = true;
    bookingSlots(date, serviceIds, durationMin, professionalId || null)
      .then(
        (r) =>
          alive &&
          setRes(
            r.ok ? { key, list: r.data.slots, reserved: r.data.reserved, closed: r.data.closed } : { key, error: true },
          ),
      )
      .catch(() => alive && setRes({ key, error: true }));
    return () => {
      alive = false;
    };
  }, [key, date, serviceIds, durationMin, professionalId]);
  const current = res?.key === key ? res : null;
  const slots = current && "error" in current ? "error" : null;
  const ready = current && !("error" in current) ? current : null;
  const reservedBy = new Map((ready?.reserved ?? []).map((r) => [r.time, r.appointmentId]));
  // Livres e reservados na mesma grade, em ordem de horário
  const all = ready ? [...new Set([...ready.list, ...reservedBy.keys()])].sort() : [];
  const morning = all.filter((t) => t < "12:00");
  const afternoon = all.filter((t) => t >= "12:00");
  const selectedOutside = !!time && !!ready && !ready.list.includes(time);
  // Abriu em hoje e hoje não tem vaga: vai ao primeiro dia que tem. Tocou num dia, a escolha é da pessoa
  const seek = useRef(!keepDay && date === today && !time);
  const empty = !!ready && all.length === 0;
  const found = !!ready && all.length > 0;
  const next = useEffectEvent(() => {
    if (found) seek.current = false;
    else if (empty && seek.current && date < addDays(today, 13)) onDate(addDays(date, 1));
  });
  useEffect(() => next(), [empty, found, date]);
  const pick = (d: string) => {
    seek.current = false;
    onDate(d);
  };

  return (
    <div>
      {error ? (
        <p role="alert" className="mt-3 rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
          {error}
        </p>
      ) : null}
      <Heading
        headRef={headRef}
        title="Quando?"
        hint={minutes ? `Só aparecem horários com ${formatDuration(minutes)} livres` : undefined}
      />
      {professional ? (
        <button
          type="button"
          onClick={onProfessional}
          aria-label={`Trocar profissional: ${professional.label}`}
          className="mb-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-soft px-3 text-sm font-bold text-primary-text"
        >
          <Dot name={professional.label} color={professional.color} size="sm" />
          {professional.label}
        </button>
      ) : null}
      <div role="group" aria-label="Dia" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:px-0">
        {days.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={d === date}
            aria-label={shortDay(d)}
            onClick={() => pick(d)}
            className="grid min-h-15 w-14 shrink-0 place-items-center rounded-2xl border border-line bg-surface py-1.5 text-xs font-bold text-muted aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary"
            {...(glass ? { "data-glass-host": d === date ? "" : undefined, "data-dia-vidro": "" } : {})}
          >
            {glass && d === date ? <Vidro roxo /> : null}
            {d === today ? "Hoje" : weekdayShort(d)}
            <b className="text-lg leading-none text-current">{Number(d.slice(8))}</b>
          </button>
        ))}
      </div>
      <Rotulo className={`mt-2 flex items-center gap-2 text-sm font-bold text-muted ${glass ? "flex-wrap gap-y-0" : ""}`}>
        Outro dia
        <CampoDia
          ariaLabel="Dia"
          value={date}
          onChange={(d) => isDateStr(d) && pick(d)}
          className="min-h-11 rounded-full border border-line bg-surface px-3 text-base font-semibold text-fg"
        />
      </Rotulo>

      <div className="pt-3" aria-live="polite" aria-busy={!ready && slots !== "error"}>
        {slots === "error" ? (
          <div role="alert" className="grid gap-2 rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
            Não deu para ver os horários livres agora.
            <button
              type="button"
              onClick={() => setRetry((n) => n + 1)}
              className="justify-self-start font-bold underline"
            >
              Tentar de novo
            </button>
          </div>
        ) : !ready ? (
          <div className="grid grid-cols-3 gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-11 rounded-full" />
            ))}
          </div>
        ) : all.length === 0 ? (
          <div className="grid gap-3">
            <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold text-primary-text">
              {ready.closed ? "Dia sem expediente." : "Sem horário livre neste dia."} Escolha outro dia ou use “Outro
              horário”.
            </p>
            {client && serviceIds.length > 0 ? (
              <div className="glass grid justify-items-center gap-2 rounded-2xl px-4 py-4 text-center">
                <b>Nenhum horário serve?</b>
                <p className="text-sm font-semibold text-muted">
                  Coloque {firstName(client.label)} na lista de espera. Nada é enviado para o cliente.
                </p>
                <Botao
                  type="button"
                  onClick={() => setWaitOpen(true)}
                  className="btn-tint min-h-12 rounded-full px-5 text-sm font-bold"
                >
                  Colocar na lista de espera
                </Botao>
              </div>
            ) : null}
          </div>
        ) : (
          [
            ["Manhã", morning],
            ["Tarde e noite", afternoon],
          ].map(([label, list]) =>
            (list as string[]).length ? (
              <div key={label as string} role="group" aria-label={label as string} className="pb-3">
                <p className="pb-2 text-xs font-bold uppercase tracking-wide text-muted">{label as string}</p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {(list as string[]).map((t) => {
                    const holder = reservedBy.get(t);
                    return holder ? (
                      <button
                        key={t}
                        type="button"
                        onClick={() => onReserved(t, holder)}
                        className={`${chip} grid gap-0 border-wait bg-wait-bg px-0 py-1 leading-tight text-wait tabular-nums`}
                      >
                        {t}
                        <span className="text-[11px] font-bold">Reservado</span>
                      </button>
                    ) : (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={!custom && t === time}
                        onClick={() => onTime(t, true)}
                        data-glass-host={glass && !custom && t === time ? "" : undefined}
                        className={`${chip} escolha-seca px-0 tabular-nums`}
                      >
                        {glass && !custom && t === time ? <Vidro roxo /> : null}
                        {t}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null,
          )
        )}
      </div>

      {client ? (
        <WaitlistSheet
          open={waitOpen}
          onOpenChange={setWaitOpen}
          clientId={client.id}
          clientName={client.label}
          serviceIds={serviceIds}
          serviceNames={serviceNames}
        />
      ) : null}
      {custom || (selectedOutside && time) ? (
        glass ? (
          <RoletaHora inicio={time || "09:00"} onChange={(t) => onTime(t, false)} />
        ) : (
        <label className="grid gap-1 pt-1 text-sm font-bold">
          Horário
          <select
            value={time}
            onChange={(e) => onTime(e.target.value, false)}
            aria-describedby={outside ? "fora-expediente" : undefined}
            className={field}
          >
            {timeOptions({ include: time || undefined }).map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        )
      ) : (
        <button
          type="button"
          onClick={onCustom}
          className={`${optionRow} border-dashed border-[color-mix(in_srgb,var(--primary)_35%,transparent)] text-primary-text`}
        >
          <Icon name="clock" size={18} />
          Outro horário (fora das vagas)
        </button>
      )}
      {pauseText ? (
        <p
          role="status"
          className="mt-2 flex items-center gap-2 rounded-2xl bg-wait-bg px-4 py-3 text-sm font-semibold text-wait"
        >
          <Icon name="alert" size={18} />
          {pauseText}. Dá para agendar mesmo assim.
        </p>
      ) : null}
      {outside ? (
        <p
          id="fora-expediente"
          role="status"
          className="mt-2 flex items-center gap-2 rounded-2xl bg-wait-bg px-4 py-3 text-sm font-semibold text-wait"
        >
          <Icon name="alert" size={18} />
          {OUTSIDE_HOURS}. Dá para agendar mesmo assim.
        </p>
      ) : null}
    </div>
  );
}

/** Diálogo pequeno por cima do agendar (desconto, sinal, já pagou, prévia). */
/** Passo 4: resumo com o total grande; desconto, sinal, "já pagou", observação e prévia são opcionais. */
function ReviewStep(props: {
  headRef: React.RefObject<HTMLHeadingElement | null>;
  client: ClientOption | null;
  date: string;
  time: string;
  picked: ServiceOption[];
  /** Duração corrente do atendimento e se ela é diferente da do catálogo */
  minutes: number;
  durChanged: boolean;
  /** Nova duração; a do catálogo volta ao padrão */
  onDuration: (min: number | null) => void;
  /** Próximo horário ocupado que a duração nova atravessa */
  conflict: { at: string; label: string } | null;
  subtotal: number;
  /** Extra digitado (valor e descrição) e os centavos já lidos */
  extra: { raw: string; label: string };
  extraCents: number;
  onExtra: (e: { raw: string; label: string }) => void;
  discountCents: number;
  discountLabel: string | null;
  totalCents: number;
  /** O que a cliente ainda paga (total menos a sessão do pacote) */
  owedCents: number;
  pkg: PickedSession | null;
  usePkg: boolean;
  setUsePkg: (v: boolean) => void;
  /** Pacote da cliente que só vale com outra profissional */
  outOfScope: { name: string; only: string; current: string | null; switchTo: string | null; forSale: boolean } | null;
  onSwitchProfessional: () => void;
  /** Pacote à venda escolhido, o serviço que ele cobre e como será pago */
  sale: TemplateView | null;
  coveredId: string | null;
  plan: PackageSalePlan | null;
  setPlan: (p: PackageSalePlan) => void;
  canLink: boolean;
  /** Por onde se recebe (uma busca só, vinda do BookingSteps) */
  payoutState: PayoutState;
  /** Validade do pacote em dias: a do modelo ou o padrão da carteira (null = ainda não carregou) */
  validDays: number | null;
  /** Cliente escolhida: sem pacote ativo, dá para oferecer um aqui mesmo */
  offerTo: { id: string; name: string } | null;
  phone: string;
  linkEnabled: boolean;
  onSold: () => void;
  outside: boolean;
  pauseText: string | null;
  promo: { promo: RunningPromotion; offCents: number } | null;
  usePromo: boolean;
  setUsePromo: (v: boolean) => void;
  /** Base do desconto da promoção em %: só o serviço (false) ou serviço + valor adicional (true) */
  promoOnExtra: boolean;
  setPromoOnExtra: (v: boolean) => void;
  gift: { pct: number; validUntil: string; offCents: number } | null;
  useGift: boolean;
  setUseGift: (v: boolean) => void;
  kind: DiscountKind | "";
  raw: string;
  discountInvalid: boolean;
  /** Desconto zera ou passa do pacote */
  discountTooBig: boolean;
  onDiscount: (k: DiscountKind | "", raw: string) => void;
  pay: Pay;
  setPay: (p: Pay) => void;
  today: string;
  /** WhatsApp ligado e cliente com telefone: dá para escolher quando o link sai */
  canScheduleLink: boolean;
  /** Dia e hora do link já conferidos (null = sai na hora) */
  linkAt: { date: string; time: string } | null;
  /** Respondeu SAIR: o pedido do sinal não vai no WhatsApp */
  optedOut: boolean;
  depositPct: number;
  depositError: boolean;
  notes: string;
  setNotes: (n: string) => void;
  preview: string | null;
  notice: NoticeBlock;
  /** A mensagem de agendamento sai agora: dá para ler antes. */
  showPreview: boolean;
  onEdit: (s: StepIx) => void;
  fieldErr: { code: ErrorCode; field?: string } | null;
}) {
  const { pay, totalCents } = props;
  const [sheet, setSheet] = useState<"extra" | "discount" | "deposit" | "full" | "preview" | "package" | null>(
    props.depositError ? "deposit" : props.discountInvalid && props.kind ? "discount" : null,
  );
  const [showNotes, setShowNotes] = useState(!!props.notes);
  const first = props.client ? firstName(props.client.label) : "o cliente";
  const { sale, plan } = props;
  const { payout, status: payoutStatus } = props.payoutState;
  const expires = sale && props.validDays ? packageExpiresOn(props.today, props.validDays) : null;
  const depositCents = pay.choice === "request" || pay.choice === "deposit" ? fieldToCents(pay.amount) : null;
  const depositOver = depositCents !== null && depositCents > props.owedCents;

  return (
    <div>
      <Heading
        headRef={props.headRef}
        title="Tudo certo?"
        hint={props.client ? `${props.client.label} · ${shortDay(props.date)} às ${props.time}` : undefined}
      />
      <div className="glass grid grid-cols-1 gap-1 rounded-2xl px-4 py-3">
        <EditLine label="Cliente" value={props.client?.label ?? "—"} onEdit={() => props.onEdit(CLIENT)} />
        <EditLine
          label="Quando"
          value={`${shortDay(props.date)} · ${props.time}–${endTime(props.time, props.minutes)}`}
          onEdit={() => props.onEdit(WHEN)}
        />
        <DurationStepper minutes={props.minutes} changed={props.durChanged} onChange={props.onDuration} />
        <div className="mt-1 min-w-0 border-t border-line pt-2">
          {props.picked.map((s) => (
            <p key={s.id} className="flex justify-between gap-3 py-0.5 text-sm font-semibold">
              <span className="truncate">{s.label}</span>
              {sale && s.id === props.coveredId ? (
                <span className="text-muted">sessão 1 de {sale.sessionsTotal}</span>
              ) : (
                <span className="tabular-nums">{formatBRL(s.priceCents)}</span>
              )}
            </p>
          ))}
          {sale ? (
            <>
              <p className="flex justify-between gap-3 py-0.5 text-sm font-semibold">
                <span className="truncate">
                  Pacote {sale.name} · {sale.sessionsTotal} sessões
                </span>
                <span className="tabular-nums">{formatBRL(sale.pricedCents)}</span>
              </p>
              {expires ? (
                <p className="py-0.5 text-sm font-semibold text-muted">
                  Vale até {expires.slice(8)}/{expires.slice(5, 7)}
                </p>
              ) : null}
            </>
          ) : null}
          {props.extraCents ? (
            <p className="flex justify-between gap-3 py-0.5 text-sm font-semibold">
              <span className="truncate">{props.extra.label.trim() || "Valor adicional"}</span>
              <span className="tabular-nums">+ {formatBRL(props.extraCents)}</span>
            </p>
          ) : null}
          {props.discountCents ? (
            <p className="flex justify-between py-0.5 text-sm font-semibold text-ok">
              <span>Desconto{props.discountLabel ? ` ${props.discountLabel}` : ""}</span>
              <span className="tabular-nums">−{formatBRL(props.discountCents)}</span>
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => props.onEdit(SERVICE)}
            className="min-h-11 text-sm font-bold text-primary-text"
          >
            Trocar serviços
          </button>
        </div>
        <p
          className="mt-1 flex items-baseline justify-between border-t border-dashed border-line pt-2"
          aria-live="polite"
        >
          <span className="font-bold">Total</span>
          <b className="text-3xl tabular-nums tracking-tight text-primary-text">
            <Contador value={totalCents / 100} format={BRL}>
              {formatBRL(totalCents)}
            </Contador>
          </b>
        </p>
      </div>
      {props.conflict ? (
        <p
          role="alert"
          className="mt-2 flex items-start gap-2 rounded-2xl bg-wait-bg px-4 py-3 text-sm font-semibold text-wait"
        >
          <Icon name="alert" size={18} />
          <span>
            Esse horário esbarra no próximo: {props.conflict.label} às {props.conflict.at}. Diminua a duração ou escolha
            outro horário.
          </span>
        </p>
      ) : null}
      {props.outside ? (
        <p
          role="status"
          className="mt-2 flex items-center gap-2 rounded-2xl bg-wait-bg px-4 py-3 text-sm font-semibold text-wait"
        >
          <Icon name="alert" size={18} />
          {OUTSIDE_HOURS}. Dá para agendar mesmo assim.
        </p>
      ) : null}
      {props.pauseText ? (
        <p
          role="status"
          className="mt-2 flex items-center gap-2 rounded-2xl bg-wait-bg px-4 py-3 text-sm font-semibold text-wait"
        >
          <Icon name="alert" size={18} />
          {props.pauseText}. Dá para agendar mesmo assim.
        </p>
      ) : null}
      {props.pkg ? (
        <div
          className="mt-3 grid gap-2 rounded-2xl border-2 border-primary/30 bg-soft px-4 py-3"
          role="group"
          aria-label="Pacote do cliente"
        >
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-primary-text">
              <Icon name="ticket" size={18} />
            </span>
            <p className="min-w-0 flex-1 text-sm font-semibold">
              <span className="block text-muted">
                Pelo pacote {props.pkg.name}
                {props.pkg.pending ? " · aguardando pagamento" : ""}
              </span>
              <b className="block text-lg text-primary-text">
                {sessionUseText({ n: props.pkg.total - props.pkg.left, total: props.pkg.total, left: props.pkg.left })}
              </b>
              {props.usePkg
                ? // Sem valor: quem não vê o dinheiro do salão recebe o pacote pago sem preço
                  `${props.pkg.valueCents > 0 ? `${formatBRL(props.pkg.valueCents)} já pago` : "Coberto"} pelo pacote${
                    props.owedCents > 0 ? ` · falta ${formatBRL(props.owedCents)}` : ""
                  }`
                : "Desligado: cobra o serviço normal e a sessão fica no pacote."}
            </p>
          </div>
          <div className="flex min-h-11 items-center justify-between gap-3 text-sm font-bold">
            Usar sessão do pacote
            <Switch checked={props.usePkg} onChange={props.setUsePkg} label="Usar sessão do pacote" />
          </div>
        </div>
      ) : props.offerTo ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-soft px-4 py-3">
          <p className="min-w-0 flex-1 text-sm font-semibold text-muted">Sem pacote ativo. Oferecer um pacote?</p>
          <SellPackageSheet
            clientId={props.offerTo.id}
            clientName={props.offerTo.name}
            phone={props.phone}
            linkEnabled={props.linkEnabled}
            nested
            onSold={props.onSold}
            triggerClassName="btn-tint min-h-11 shrink-0 rounded-full px-4 text-sm font-bold"
            label="Oferecer pacote"
            askSessions={false}
          />
        </div>
      ) : null}
      {props.outOfScope ? (
        <div
          className="mt-3 grid gap-2 rounded-2xl border-2 border-line bg-surface px-4 py-3"
          role="group"
          aria-label="Pacote do cliente"
        >
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-soft text-primary-text">
              <Icon name="ticket" size={18} />
            </span>
            <div className="grid min-w-0 flex-1 gap-1">
              <p className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-muted">
                <span>Pacote {props.outOfScope.name}</span>
                <span className="rounded-full bg-wait-bg px-2.5 py-1 text-xs font-bold text-wait">
                  Só com {props.outOfScope.only}
                </span>
              </p>
              <p className="text-sm font-semibold">
                Este pacote vale só com a {props.outOfScope.only}.{" "}
                {props.outOfScope.current ? `Com a ${props.outOfScope.current}` : "Neste atendimento"} o serviço é
                cobrado normal e {props.outOfScope.forSale ? "o pacote não é vendido" : "a sessão fica guardada"}.
              </p>
            </div>
          </div>
          {props.outOfScope.switchTo ? (
            <Botao
              type="button"
              onClick={props.onSwitchProfessional}
              className="btn-glass min-h-11 rounded-full px-4 text-sm font-bold"
            >
              Trocar para a {props.outOfScope.switchTo}
            </Botao>
          ) : null}
        </div>
      ) : null}
      {props.promo ? (
        <div
          className="mt-3 grid gap-2 rounded-2xl border-2 border-primary/30 bg-soft px-4 py-3"
          role="group"
          aria-label="Promoção"
        >
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-primary-text">
              <Icon name="percent" size={18} />
            </span>
            <p className="min-w-0 flex-1 text-sm font-semibold">
              <b className="block text-base">
                {props.promo.promo.name ? `${props.promo.promo.name}: ` : "Promoção: "}−{props.promo.promo.label}
              </b>
              −{formatBRL(props.promo.offCents)} neste agendamento
              {props.promo.promo.left !== null
                ? ` · restam ${props.promo.promo.left} de ${props.promo.promo.maxClients}`
                : ""}
            </p>
          </div>
          <div className="flex min-h-11 items-center justify-between gap-3 text-sm font-bold">
            Usar a promoção
            <Switch checked={props.usePromo} onChange={props.setUsePromo} label="Usar a promoção" />
          </div>
          {props.promo.promo.discount.kind === "pct" &&
          props.usePromo &&
          (props.extraCents > 0 || props.promoOnExtra) ? (
            <div role="radiogroup" aria-label="Base do desconto" className="grid grid-cols-2 gap-2">
              {[
                { on: false, label: "Só o serviço" },
                { on: true, label: "Serviço + adicional" },
              ].map((o) => (
                <button
                  key={o.label}
                  type="button"
                  role="radio"
                  aria-checked={props.promoOnExtra === o.on}
                  onClick={() => props.setPromoOnExtra(o.on)}
                  className={`min-h-11 rounded-xl border-2 px-2 text-sm font-bold ${
                    props.promoOnExtra === o.on
                      ? "border-primary bg-surface text-primary-text"
                      : "border-line bg-surface"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          ) : null}
          <p className="text-xs font-semibold text-muted">Vale 1 vez por cliente e não soma com sessão de pacote.</p>
        </div>
      ) : null}
      {props.gift ? (
        <div
          className="mt-3 grid gap-2 rounded-2xl border-2 border-primary/30 bg-soft px-4 py-3"
          role="group"
          aria-label="Presente de aniversário"
        >
          <div className="flex items-start gap-3">
            <span
              className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-lg"
              aria-hidden="true"
            >
              🎂
            </span>
            <p className="min-w-0 flex-1 text-sm font-semibold">
              <b className="block text-base">Presente de aniversário · {props.gift.pct}%</b>
              {props.useGift
                ? `−${formatBRL(props.gift.offCents)} neste agendamento · vale até ${props.gift.validUntil.slice(8, 10)}/${props.gift.validUntil.slice(5, 7)}`
                : "Desligado: cobra o valor normal e o presente continua com ela."}
            </p>
          </div>
          <div className="flex min-h-11 items-center justify-between gap-3 text-sm font-bold">
            Usar o presente
            <Switch checked={props.useGift} onChange={props.setUseGift} label="Usar o presente de aniversário" />
          </div>
        </div>
      ) : null}

      <div className="grid gap-2 pt-3">
        {sale && plan ? (
          <>
            <OptionButton
              icon={<Icon name="ticket" size={16} />}
              label="Pagamento do pacote"
              value={planValue(plan).text}
              tone={planValue(plan).tone}
              onClick={() => setSheet("package")}
            />
            {planDetail(plan) ? <p className="px-1 text-sm font-semibold text-muted">{planDetail(plan)}</p> : null}
            {payoutStatus === "loading" || payoutStatus === "failed" ? (
              <PayoutStatusLine status={payoutStatus} onRetry={props.payoutState.retry} />
            ) : planUsesLink(plan) && payout ? (
              <PayoutChip payout={payout} />
            ) : null}
          </>
        ) : null}
        <OptionButton
          icon="+"
          label={props.extraCents ? "Valor adicional" : "+ Valor adicional"}
          value={props.extraCents ? `+ ${formatBRL(props.extraCents)}` : null}
          onClick={() => setSheet("extra")}
        />
        <OptionButton
          icon="%"
          label="Desconto"
          value={props.discountCents ? `− ${formatBRL(props.discountCents)}` : null}
          onClick={() => setSheet("discount")}
        />
        {pay.choice === "full" || (props.owedCents === 0 && !depositOver) ? null : (
          <OptionButton
            icon="💜"
            label="Sinal"
            value={
              depositCents
                ? pay.choice === "request"
                  ? `Pedir ${formatBRL(depositCents)}${props.linkAt ? ` · link ${linkPill(props.linkAt.date, props.linkAt.time)}` : ""}`
                  : `Recebido ${formatBRL(depositCents)}`
                : null
            }
            tone={pay.choice === "request" ? "wait" : "ok"}
            onClick={() => setSheet("deposit")}
          />
        )}
        {pay.choice === "request" || pay.choice === "deposit" || props.owedCents === 0 ? null : (
          <OptionButton
            icon="✓"
            label="Já pagou tudo?"
            value={pay.choice === "full" ? `Pago${pay.method ? ` · ${METHOD_LABEL[pay.method]}` : ""}` : null}
            tone="ok"
            onClick={() => setSheet("full")}
          />
        )}
        {showNotes ? (
          <label className="grid gap-1 text-sm font-bold">
            Observação
            <input
              value={props.notes}
              onChange={(e) => props.setNotes(e.target.value.slice(0, 300))}
              maxLength={300}
              autoComplete="off"
              placeholder="Ex.: desconto de aniversário"
              className={field}
            />
          </label>
        ) : (
          <OptionButton icon="✎" label="Observação" value={null} onClick={() => setShowNotes(true)} />
        )}
        {props.client?.noPhone ? (
          <p role="note" className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold text-muted">
            <b className="text-fg">Sem WhatsApp.</b> {first} não recebe confirmação nem lembretes. Avise por onde vocês
            conversam.
          </p>
        ) : (
          <BookingNoticeBlock
            first={first}
            notice={
              props.notice.status === "ready" && props.showPreview && props.preview
                ? { ...props.notice, onPreview: () => setSheet("preview") }
                : props.notice
            }
          />
        )}
      </div>

      {depositOver ? (
        <p role="alert" className="mt-2 rounded-2xl bg-soft px-4 py-3 text-sm font-semibold text-fail">
          O sinal de {formatBRL(depositCents)} é maior que o total de {formatBRL(props.owedCents)}. Toque em Sinal
          para ajustar.
        </p>
      ) : null}

      {props.fieldErr &&
      !["discountValue", "time", "date"].includes(props.fieldErr.field ?? "") &&
      !(props.fieldErr.field === "depositAmount" && (depositOver || sheet === "deposit")) ? (
        <p role="alert" className="mt-2 rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
          {props.fieldErr.field === "depositLinkDate"
            ? "Esse horário do link já passou. Escolha outro."
            : messageFor(props.fieldErr.code)}
        </p>
      ) : null}

      <ExtraSheet
        open={sheet === "extra"}
        onOpenChange={(o) => setSheet(o ? "extra" : null)}
        saved={props.extraCents ? props.extra : null}
        onSave={props.onExtra}
      />
      <DiscountSheet
        open={sheet === "discount"}
        onOpenChange={(o) => setSheet(o ? "discount" : null)}
        subtotal={sale ? sale.pricedCents : props.subtotal}
        onPackage={!!sale}
        tooBig={props.discountTooBig}
        kind={props.kind}
        raw={props.raw}
        invalid={props.discountInvalid}
        onSave={props.onDiscount}
      />
      {sale && plan ? (
        <PackagePaySheet
          open={sheet === "package"}
          onOpenChange={(o) => setSheet(o ? "package" : null)}
          totalCents={plan.priceCents}
          depositPct={props.depositPct}
          canLink={props.canLink}
          noPhone={!!props.client?.noPhone}
          optedOut={props.optedOut}
          payout={payout}
          payoutStatus={payoutStatus}
          today={props.today}
          apptDate={props.date}
          value={plan}
          onSave={props.setPlan}
        />
      ) : null}
      <DepositSheet
        open={sheet === "deposit"}
        onOpenChange={(o) => setSheet(o ? "deposit" : null)}
        totalCents={props.owedCents}
        depositPct={props.depositPct}
        pay={pay}
        apptDate={props.date}
        today={props.today}
        canScheduleLink={props.canScheduleLink}
        noPhone={!!props.client?.noPhone}
        optedOut={props.optedOut}
        serverError={props.depositError}
        onSave={props.setPay}
      />
      <OptionSheet
        open={sheet === "full"}
        onOpenChange={(o) => setSheet(o ? "full" : null)}
        title="Já pagou tudo?"
        description={`${formatBRL(props.owedCents)} · a forma é opcional`}
        footer={
          <div className="flex gap-2">
            {pay.choice === "full" ? (
              <Botao
                type="button"
                onClick={() => {
                  props.setPay({ choice: "none", amount: "", method: null });
                  setSheet(null);
                }}
                className="btn-glass min-h-13 flex-1 rounded-full font-bold"
              >
                Ainda não pagou
              </Botao>
            ) : null}
            <Botao
              type="button"
              onClick={() => {
                props.setPay({ ...pay, choice: "full" });
                setSheet(null);
              }}
              className="btn-tint min-h-13 flex-1 rounded-full font-bold"
            >
              Marcar como pago
            </Botao>
          </div>
        }
      >
        <MethodChips value={pay.method} onChange={(m) => props.setPay({ ...pay, method: m })} />
      </OptionSheet>
      <OptionSheet
        open={sheet === "preview"}
        onOpenChange={(o) => setSheet(o ? "preview" : null)}
        title={`O que ${first} recebe`}
        description="Sai pelo WhatsApp do estabelecimento assim que agendar."
        footer={
          <Botao
            type="button"
            onClick={() => setSheet(null)}
            className="btn-glass min-h-13 w-full rounded-full font-bold"
          >
            Voltar ao resumo
          </Botao>
        }
      >
        <p className="whitespace-pre-line rounded-2xl rounded-bl-md bg-[#e7f8dc] px-4 py-3 text-sm font-semibold leading-relaxed text-[#1f2a1a]">
          {props.preview}
        </p>
        <p className="pt-3 text-xs font-semibold text-muted">
          Sem WhatsApp conectado, você é avisada e o agendamento é feito mesmo assim.
        </p>
      </OptionSheet>
    </div>
  );
}

function EditLine({ label, value, onEdit }: { label: string; value: string; onEdit: () => void }) {
  return (
    <button
      type="button"
      onClick={onEdit}
      aria-label={`${label}: ${value}. Trocar`}
      className="flex min-h-11 items-center justify-between gap-3 text-left"
    >
      <span className="text-xs font-bold uppercase tracking-wide text-muted">{label}</span>
      <span className="flex min-w-0 items-center gap-1 text-sm font-bold">
        <span className="truncate">{value}</span>
        <svg
          viewBox="0 0 24 24"
          className="size-4 shrink-0 text-muted"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="m9 6 6 6-6 6" />
        </svg>
      </span>
    </button>
  );
}

function OptionButton({
  icon,
  label,
  value,
  tone = "primary",
  onClick,
}: {
  icon: ReactNode;
  label: string;
  value: string | null;
  tone?: "primary" | "wait" | "ok";
  onClick: () => void;
}) {
  const pill =
    tone === "wait" ? "bg-wait-bg text-wait" : tone === "ok" ? "bg-ok-bg text-ok" : "bg-soft text-primary-text";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${optionRow} ${value ? "border-line bg-surface text-fg" : "border-dashed border-[color-mix(in_srgb,var(--primary)_35%,transparent)] text-primary-text"}`}
    >
      <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-soft text-sm">
        {icon}
      </span>
      <span className="flex-1">{label}</span>
      {value ? (
        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${pill}`}>{value}</span>
      ) : (
        <span className="text-xs font-semibold text-muted">Opcional</span>
      )}
    </button>
  );
}

function DiscountSheet({
  open,
  onOpenChange,
  subtotal,
  kind: savedKind,
  raw: savedRaw,
  invalid,
  onPackage = false,
  tooBig = false,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  subtotal: number;
  /** Com pacote escolhido o desconto é sobre o preço do pacote (`subtotal` é o preço dele) */
  onPackage?: boolean;
  /** O desconto já salvo zera ou passa do pacote */
  tooBig?: boolean;
  kind: DiscountKind | "";
  raw: string;
  invalid: boolean;
  onSave: (k: DiscountKind | "", raw: string) => void;
}) {
  const [kind, setKind] = useState<DiscountKind | "">(savedKind || "pct");
  const [raw, setRaw] = useState(savedRaw);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setKind(savedKind || "pct");
      setRaw(savedRaw);
    }
  }
  const d = parseDiscount(kind, raw);
  const pkg = onPackage ? packageDiscount(subtotal, d) : null;
  const tooBigNow = pkg ? pkg.tooBig : false;
  const unchanged = raw === savedRaw && kind === savedKind && !!kind;
  const bad = d === "invalid" || tooBigNow || (invalid && unchanged) || (tooBig && unchanged);
  const { discountCents, totalCents } = pkg
    ? { discountCents: pkg.discountCents, totalCents: pkg.priceCents }
    : applyDiscount(subtotal, d === "invalid" ? null : d);
  return (
    <OptionSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Desconto"
      description={`${onPackage ? "Pacote" : "Serviços"}: ${formatBRL(subtotal)}`}
      footer={
        <div className="flex gap-2">
          {savedKind ? (
            <Botao
              type="button"
              onClick={() => {
                onSave("", "");
                onOpenChange(false);
              }}
              className="btn-glass min-h-13 flex-1 rounded-full font-bold"
            >
              Sem desconto
            </Botao>
          ) : null}
          <Botao
            type="button"
            disabled={bad || !raw}
            onClick={() => {
              onSave(kind, raw);
              onOpenChange(false);
            }}
            className="btn-tint min-h-13 flex-1 rounded-full font-bold disabled:opacity-50"
          >
            Aplicar
          </Botao>
        </div>
      }
    >
      <Abas
        papel="group"
        label="Tipo de desconto"
        value={kind}
        antes="grid grid-cols-2 gap-1 rounded-2xl bg-soft p-1"
        className="grid grid-cols-2"
      >
        {(
          [
            ["pct", "Em %"],
            ["brl", "Em R$"],
          ] as const
        ).map(([k, label]) => (
          <Aba
            key={k}
            on={kind === k}
            aria-pressed={kind === k}
            onClick={() => {
              setKind(k);
              setRaw("");
            }}
            antes="min-h-11 rounded-xl text-sm font-bold text-primary-text aria-pressed:bg-surface aria-pressed:text-fg aria-pressed:shadow-sm"
            className="text-sm"
          >
            {label}
          </Aba>
        ))}
      </Abas>
      <input
        inputMode={kind === "pct" ? "numeric" : "decimal"}
        autoComplete="off"
        value={raw}
        onChange={(e) => setRaw(e.target.value)}
        placeholder={kind === "pct" ? "10" : "15,00"}
        aria-label={kind === "pct" ? "Desconto em porcentagem" : "Desconto em reais"}
        aria-invalid={bad || undefined}
        className="mt-3 min-h-14 w-full rounded-2xl border border-line bg-surface px-4 text-center text-2xl font-bold tabular-nums"
      />
      {bad ? (
        <p role="alert" className="pt-1 text-sm font-semibold text-fail">
          {d !== "invalid" && (tooBigNow || tooBig)
            ? "Desconto maior que o pacote"
            : kind === "pct"
              ? "Use um número de 1 a 100."
              : "Use um valor em reais, como 15 ou 15,50."}
        </p>
      ) : discountCents ? (
        <p className="pt-2 text-center text-sm font-semibold text-muted">
          − {formatBRL(discountCents)} · fica <b className="text-lg text-primary-text">{formatBRL(totalCents)}</b>
        </p>
      ) : null}
    </OptionSheet>
  );
}

/** Folha do extra (prancha D1), no padrão da DiscountSheet: descrição opcional + valor em R$ que só aceita números. */
function ExtraSheet({
  open,
  onOpenChange,
  saved,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Extra já aplicado (null = ainda não tem) */
  saved: { raw: string; label: string } | null;
  onSave: (e: { raw: string; label: string }) => void;
}) {
  const [draft, setDraft] = useState(saved ?? { raw: "", label: "" });
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setDraft(saved ?? { raw: "", label: "" });
  }
  return (
    <OptionSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Valor adicional"
      description="Soma no total deste agendamento. O valor do serviço não muda."
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          {saved ? (
            <Botao
              type="button"
              onClick={() => {
                onSave({ raw: "", label: "" });
                onOpenChange(false);
              }}
              className="btn-glass min-h-13 w-full rounded-full font-bold sm:flex-1"
            >
              Remover valor adicional
            </Botao>
          ) : null}
          <Botao
            type="button"
            disabled={!canApplyExtra(draft.raw)}
            onClick={() => {
              onSave({ raw: draft.raw, label: draft.label.trim() });
              onOpenChange(false);
            }}
            className="btn-tint min-h-13 w-full rounded-full font-bold disabled:opacity-50 sm:flex-1"
          >
            Aplicar
          </Botao>
        </div>
      }
    >
      <ExtraFields
        label={draft.label}
        raw={draft.raw}
        onLabel={(label) => setDraft((d) => ({ ...d, label }))}
        onRaw={(raw) => setDraft((d) => ({ ...d, raw }))}
      />
    </OptionSheet>
  );
}

function DepositSheet({
  open,
  onOpenChange,
  totalCents,
  depositPct,
  pay,
  apptDate,
  today,
  canScheduleLink,
  noPhone,
  optedOut,
  serverError,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  totalCents: number;
  depositPct: number;
  pay: Pay;
  /** Dia do horário (o link sai até a véspera), hoje, e se dá para mandar WhatsApp */
  apptDate: string;
  today: string;
  canScheduleLink: boolean;
  /** Cliente sem telefone: o pedido não vai no WhatsApp, a dona combina o Pix por fora */
  noPhone: boolean;
  /** Respondeu SAIR: idem, combina por fora */
  optedOut: boolean;
  serverError: boolean;
  onSave: (p: Pay) => void;
}) {
  const initial = (): Pay =>
    pay.choice === "request" || pay.choice === "deposit"
      ? pay
      : {
          choice: "request",
          amount: centsToField(suggestedDeposit(totalCents, depositPct)),
          method: null,
          pct: depositPct,
        };
  const [draft, setDraft] = useState<Pay>(initial);
  const [wasOpen, setWasOpen] = useState(open);
  // Hora de referência dos horários do link (a de abrir a folha de agendar; o servidor confere de novo ao salvar)
  const [nowMs] = useState(() => Date.now());
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setDraft(initial());
  }
  const linkDays = useMemo(() => linkOptions(today, apptDate, nowMs), [today, apptDate, nowMs]);
  // Mostra por onde o dinheiro entra (Pix próprio ou Mercado Pago) só quando a folha está aberta
  const payout = usePayout(!open);
  const later = !!draft.linkDate;
  const dayHours = linkDays.find((o) => o.day === draft.linkDate)?.hours ?? [];
  const cents = fieldToCents(draft.amount);
  // Pedir pode ir até o total (pagamento total); "já recebi" o total é o "Já pagou tudo?"
  const requesting = draft.choice === "request";
  const bad = draft.choice !== "none" && (cents === null || (requesting ? cents > totalCents : cents >= totalCents));
  const rest = cents !== null ? Math.max(0, totalCents - cents) : null;
  const isTotal = requesting && cents !== null && cents > 0 && cents >= totalCents;
  return (
    <OptionSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Sinal"
      description={`Total ${formatBRL(totalCents)} · sugestão ${depositPct}%`}
      footer={
        <Botao
          type="button"
          disabled={bad}
          onClick={() => {
            onSave(
              draft.choice === "none"
                ? { choice: "none", amount: "", method: null }
                : draft.choice === "request" && later && draft.linkTime
                  ? draft
                  : // Já recebido é dinheiro na mão: não guarda %
                    { ...draft, pct: draft.choice === "request" ? draft.pct : undefined, linkDate: "", linkTime: "" },
            );
            onOpenChange(false);
          }}
          className="btn-tint min-h-13 w-full rounded-full font-bold disabled:opacity-50"
        >
          Pronto
        </Botao>
      }
    >
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-soft p-1" role="group" aria-label="Sinal">
        {(
          [
            ["none", "Sem sinal"],
            ["request", "Pedir ao cliente"],
            ["deposit", "Já recebi"],
          ] as const
        ).map(([c, label]) => (
          <button
            key={c}
            type="button"
            aria-pressed={draft.choice === c}
            onClick={() =>
              setDraft({
                ...draft,
                choice: c,
                ...(draft.amount
                  ? null
                  : { amount: centsToField(suggestedDeposit(totalCents, depositPct)), pct: depositPct }),
              })
            }
            className="min-h-11 rounded-xl px-1 text-sm font-bold text-primary-text aria-pressed:bg-surface aria-pressed:text-fg aria-pressed:shadow-sm"
          >
            {label}
          </button>
        ))}
      </div>
      {draft.choice === "none" ? (
        <p className="pt-4 text-center text-sm font-semibold text-muted">O cliente paga tudo no dia.</p>
      ) : (
        <>
          <label className="relative mx-auto mt-4 block w-52">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-xl font-bold text-muted">
              R$
            </span>
            <input
              inputMode="numeric"
              autoComplete="off"
              aria-label="Valor do sinal"
              aria-invalid={bad || serverError || undefined}
              value={draft.amount}
              placeholder="0,00"
              onChange={(e) => setDraft({ ...draft, amount: maskMoney(e.target.value), pct: undefined })}
              className="min-h-15 w-full rounded-2xl border border-line bg-surface pl-12 pr-4 text-center text-3xl font-bold tabular-nums text-primary-text"
            />
          </label>
          {bad ? (
            <p role="alert" className="pt-1 text-center text-sm font-semibold text-fail">
              {requesting
                ? "Digite um valor até o total (ex.: 30,00)."
                : "Digite o valor do sinal, menor que o total (ex.: 30,00)."}
            </p>
          ) : isTotal ? (
            <p className="pt-1 text-center text-sm font-semibold text-muted">
              Pagamento total: pago, o horário fica confirmado e quitado
            </p>
          ) : rest !== null ? (
            <p className="pt-1 text-center text-sm font-semibold text-muted">
              Falta <b className="text-fg">{formatBRL(rest)}</b> no dia
            </p>
          ) : null}
          <div className="flex justify-center gap-2 pt-3" role="group" aria-label="Atalhos do valor">
            {[...new Set([...DEPOSIT_PCTS, depositPct])]
              .sort((a, b) => a - b)
              .map((pct) => ({ pct, label: `${pct}%`, v: centsToField(suggestedDeposit(totalCents, pct)) }))
              .concat(requesting && totalCents > 0 ? [{ pct: 100, label: "Total", v: centsToField(totalCents) }] : [])
              .map(({ pct, label, v }) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={draft.amount === v}
                  onClick={() => setDraft({ ...draft, amount: v, pct })}
                  className={`${chip} flex-col gap-0 py-1.5 leading-tight`}
                >
                  {label}
                  <span className="text-xs font-semibold opacity-80">R$ {v}</span>
                </button>
              ))}
          </div>
          {draft.choice === "request" && canScheduleLink && linkDays.length > 0 ? (
            <div className="grid gap-2 pt-4" role="group" aria-label="Quando mandar o link?">
              <p className="text-sm font-bold">Quando mandar o link?</p>
              <Abas
                value={String(later)}
                antes="grid grid-cols-2 gap-1 rounded-2xl bg-soft p-1"
                className="grid grid-cols-2"
              >
                <Aba
                  on={!later}
                  aria-pressed={!later}
                  onClick={() => setDraft({ ...draft, linkDate: "", linkTime: "" })}
                  antes="min-h-11 rounded-xl px-1 text-sm font-bold text-primary-text aria-pressed:bg-surface aria-pressed:text-fg aria-pressed:shadow-sm"
                  className="px-1 text-sm"
                >
                  Agora
                </Aba>
                <Aba
                  on={later}
                  aria-pressed={later}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      linkDate: draft.linkDate || linkDays[0]!.day,
                      linkTime: draft.linkTime || linkDays[0]!.hours[0]!,
                    })
                  }
                  antes="min-h-11 rounded-xl px-1 text-sm font-bold text-primary-text aria-pressed:bg-surface aria-pressed:text-fg aria-pressed:shadow-sm"
                  className="px-1 text-sm"
                >
                  Escolher dia
                </Aba>
              </Abas>
              {later ? (
                <>
                  <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Dia do link">
                    {linkDays.map(({ day, hours }) => (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={draft.linkDate === day}
                        onClick={() =>
                          setDraft({
                            ...draft,
                            linkDate: day,
                            // Mantém a hora se ainda couber naquele dia; senão a primeira que cabe
                            linkTime:
                              draft.linkTime && hours.some((h) => h === draft.linkTime) ? draft.linkTime : hours[0]!,
                          })
                        }
                        className={`${chip} shrink-0`}
                      >
                        {shortDay(day)}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2" role="group" aria-label="Hora do link">
                    {LINK_HOURS.map((h) => (
                      <button
                        key={h}
                        type="button"
                        disabled={!dayHours.some((x) => x === h)}
                        aria-pressed={draft.linkTime === h}
                        onClick={() => setDraft({ ...draft, linkTime: h })}
                        className={`${chip} flex-1 tabular-nums`}
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                  <p className="text-sm font-semibold text-muted">
                    Hoje a cliente recebe só o aviso de que o link chega nesse dia. O horário fica reservado.
                  </p>
                </>
              ) : null}
            </div>
          ) : null}
          {draft.choice === "request" ? (
            <div className="grid justify-items-center gap-2 pt-4">
              <PayoutChip payout={payout} />
              <p className="text-center text-sm font-semibold text-muted">
                {noPhone
                  ? "Ele não tem WhatsApp: combine o pagamento por onde vocês conversam."
                  : optedOut
                    ? "Nada vai no WhatsApp: combine o pagamento por onde vocês conversam."
                  : payout?.kind === "mercadopago"
                    ? "Vai um link de pagamento no WhatsApp. Pago, o horário confirma sozinho."
                    : payout?.kind === "pix"
                      ? "Vai no WhatsApp com a sua chave Pix."
                      : "Vai no WhatsApp."}{" "}
                {payout?.kind === "mercadopago" && !noPhone && !optedOut ? null : (
                  <>
                    Fica <b className="text-wait">a receber</b> até você marcar &quot;Sinal recebido&quot;.
                  </>
                )}
              </p>
            </div>
          ) : (
            <div className="pt-4">
              <MethodChips value={draft.method} onChange={(m) => setDraft({ ...draft, method: m })} />
            </div>
          )}
        </>
      )}
    </OptionSheet>
  );
}
