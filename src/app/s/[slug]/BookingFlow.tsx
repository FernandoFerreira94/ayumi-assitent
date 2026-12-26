"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { Icon, TileTitle } from "@/components/ui/Icon";
import { fieldClass, maskBirthday } from "@/features/clients/ContactFields";
import type { ClientHome } from "@/features/public-booking/home";
import type { RatingAsk } from "@/features/public-booking/rating";
import { canPayFor, payChoices, type PayWay, type PixCharge, type PublicPay } from "@/features/public-booking/pay-rules";
import type { SalonInfo } from "@/features/public-booking/salon-info";
import { SHIFT_LABEL, type Shift } from "@/features/waitlist/rules";
import { formatBRL, toInstant } from "@/lib/dates";
import { messageFor, type ActionResult } from "@/lib/errors";
import { firstName } from "@/lib/names";
import { maskPhone } from "@/lib/phone";
import { bookAction, forgetDeviceAction, joinWaitlistAction, loadSlotsAction, requestCodeAction, verifyCodeAction } from "./actions";
import { ChangeSheets, type DoneTone } from "./ChangeSheets";
import { ClientHomeCard } from "./ClientHomeCard";
import { DayLabel } from "./DayLabel";
import { dayMonth, monthLong, weekdayShort, whatsappLink, when, WEEKDAYS } from "./dates";
import { Choice, CodeField, LinkButton, LinkField, loadCodeField, MultiChoice, Steps, useLinkGlass } from "@/features/public-booking/LinkGlass";
import { sweepTo } from "@/components/ui/ondaVerde";
import { LinkSubmit } from "./LinkSubmit";
import type { ChangeKind } from "./NextAppointment";
import { asksPayment, PayStep } from "./PayStep";
import { PixStep } from "./PixStep";
import { SalonInfoCard } from "./SalonInfo";

type Service = {
  id: string;
  name: string;
  durationMin: number;
  priceCents: number;
  needsDeposit: boolean;
  way: PayWay | null;
  waitlist: boolean;
  payOptions: PublicPay[];
  depositCents: number;
  /** Quem faz, com o preço e o tempo de cada um; vazio = estabelecimento de uma pessoa só. */
  pros: { id: string; name: string; priceCents: number; durationMin: number; depositCents: number }[];
};
/** `who`: sem preferência, quem fica com cada horário. */
type Day = { date: string; times: string[]; who?: Record<string, string> };
type Step = "service" | "slot" | "none" | "verify" | "confirm" | "done" | "pix" | "wait-prefs" | "wait-done" | "closed";
type Fail = Extract<ActionResult, { ok: false }>;
type Preselect = { serviceId: string; date: string; time: string } | null;

const RESEND_SECONDS = 30;
/** "Sem preferência" na lista de profissionais. */
const ANY = "any";
const SHIFTS: Shift[] = ["manha", "tarde", "noite"];
const linkButton = "grid min-h-11 place-items-center text-sm font-bold text-primary-text underline disabled:opacity-60 disabled:no-underline";
const card = "glass grid gap-3 rounded-[1.75rem] p-4";
/** "R$ 90,00" ou "a partir de R$ 90,00" quando muda de um profissional para outro. */
const from = (values: number[], show: (n: number) => string) => {
  const min = Math.min(...values);
  return values.some((v) => v !== min) ? `a partir de ${show(min)}` : show(min);
};
const priceOf = (s: Service) => from(s.pros.length ? s.pros.map((p) => p.priceCents) : [s.priceCents], formatBRL);
const minutesOf = (s: Service) => from(s.pros.length ? s.pros.map((p) => p.durationMin) : [s.durationMin], (n) => `${n} min`);
/** Serviço com sinal sem como cobrar online só se agenda pelo WhatsApp. */
const bookable = (s: Service) => !s.needsDeposit || s.payOptions.length > 0;

/** "05/12" → { day, month }; vazio → undefined; formato errado → null. A validade do dia fica com o servidor. */
function parseBirthday(text: string): { day: number; month: number } | undefined | null {
  if (!text.trim()) return undefined;
  const m = /^(\d{2})\/(\d{2})$/.exec(text.trim());
  return m ? { day: Number(m[1]), month: Number(m[2]) } : null;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

/** Os passos numa tela só (estado no cliente): serviço → dia e horário → telefone e código (só 1ª vez no celular) → confirmar e pagar. Sem login. */
export function BookingFlow({
  slug,
  salon,
  contactPhone,
  windowDays,
  waitlistOn,
  services,
  info,
  home: initialHome,
  rating = null,
  preselect,
}: {
  slug: string;
  salon: string;
  contactPhone: string | null;
  windowDays: number;
  waitlistOn: boolean;
  services: Service[];
  info: SalonInfo;
  /** Resumo da cliente do aparelho lembrado (lido no servidor pelo cookie; o token nunca chega aqui). */
  home: ClientHome | null;
  /** Última visita ainda sem nota; só com o link em vidro */
  rating?: RatingAsk | null;
  preselect: Preselect;
}) {
  const glass = useLinkGlass();
  const [home, setHome] = useState(initialHome);
  const [serverHome, setServerHome] = useState(initialHome);
  /** Folha aberta sobre o próximo horário. */
  const [change, setChange] = useState<ChangeKind | null>(null);
  /** Faixa acima do cartão com o resultado da folha. */
  const [notice, setNotice] = useState<{ message: string; tone: DoneTone } | null>(null);
  const [step, setStep] = useState<Step>("service");
  const [mode, setMode] = useState<"book" | "waitlist">("book");
  const [service, setService] = useState<Service | null>(null);
  /** Profissional escolhido; null = sem preferência. */
  const [proId, setProId] = useState<string | null>(null);
  const [days, setDays] = useState<Day[] | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [phone, setPhone] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [remember, setRemember] = useState(true);
  const [cooldown, setCooldown] = useState(0);
  const [ticket, setTicket] = useState<string | null>(null);
  const [knownName, setKnownName] = useState<string | null>(initialHome?.firstName ?? null);
  const [name, setName] = useState("");
  const [birthday, setBirthday] = useState("");
  // null = a cliente ainda não escolheu (vale a 1ª opção do horário); `payReset` = a escolha caiu ao trocar de horário
  const [pay, setPay] = useState<PublicPay | null>(null);
  const [payReset, setPayReset] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  /** Pix próprio do agendamento que acabou de ser reservado. */
  const [pix, setPix] = useState<PixCharge | null>(null);
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [status, setStatus] = useState<"confirmed" | "pending_confirmation">("confirmed");
  const [closedCode, setClosedCode] = useState<"WHATSAPP_OFF" | "NEEDS_WHATSAPP">("WHATSAPP_OFF");
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [pending, start] = useTransition();
  const mainRef = useRef<HTMLElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (glass && step === "verify") loadCodeField().catch(() => {});
  }, [glass, step]);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const router = useRouter();

  // Depois de uma mudança (router.refresh) o servidor manda o início atualizado
  if (initialHome !== serverHome) {
    setServerHome(initialHome);
    setHome(initialHome);
    if (initialHome) setKnownName(initialHome.firstName);
    else if (!ticket) setKnownName(null);
  }

  // Voltar pelo botão do navegador restaura a página do cache: sem isso o botão ficaria preso em "Abrindo o pagamento…"
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setRedirecting(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  // Cada passo novo começa no topo, com o foco no título (leitor de tela e teclado acompanham)
  const firstStep = useRef(true);
  useEffect(() => {
    // Na abertura da página não rouba o foco (apareceria um contorno no título sem a pessoa ter feito nada)
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    const h = mainRef.current?.querySelector<HTMLElement>("h2");
    if (h) {
      h.tabIndex = -1;
      h.classList.add("outline-none");
      h.focus({ preventScroll: true });
    }
  }, [step]);

  // Reenviar o código só depois de alguns segundos
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const go = (next: Step) => {
    setError(null);
    setStep(next);
  };
  const needsName = knownName === null;
  const identified = home !== null || ticket !== null;
  // Quem atende o horário marcado: o escolhido ou, sem preferência, o que o servidor indicou. Preço, tempo e sinal são os dele
  const whoId = proId ?? days?.find((d) => d.date === date)?.who?.[time];
  const pro = service?.pros.find((p) => p.id === whoId) ?? null;
  const offer = pro ?? service;
  const withPro = pro ? ` com ${pro.name}` : "";
  const summary = service ? (mode === "book" && date ? `${when(date, time)} · ${service.name}${withPro}` : service.name) : "";
  function openChange(kind: ChangeKind) {
    openerRef.current = document.activeElement as HTMLElement | null;
    setNotice(null);
    setChange(kind);
  }
  function changeDone(message: string, tone: DoneTone = "ok") {
    setChange(null);
    setNotice({ message, tone });
    // Na transição o cartão segue travado até chegar o horário novo: um 2º toque no antigo só daria erro
    start(() => router.refresh());
  }
  /** Roda a ação do servidor; falha de rede vira a mensagem de sem conexão. */
  async function call<T>(run: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
    try {
      return await run();
    } catch {
      return { ok: false, code: "NETWORK" };
    }
  }

  async function loadDays(s: Service, pid: string | null): Promise<Day[] | null> {
    const r = await call(() => loadSlotsAction(slug, s.id, pid ?? undefined));
    if (!r.ok) {
      onFail(r);
      return null;
    }
    const list = r.data.filter((d) => d.times.length > 0);
    setDays(list);
    return list;
  }

  function onFail(r: Fail) {
    if (r.code === "WHATSAPP_OFF" || r.code === "WHATSAPP_UNAVAILABLE" || r.code === "NEEDS_WHATSAPP") {
      setClosedCode(r.code === "NEEDS_WHATSAPP" ? "NEEDS_WHATSAPP" : "WHATSAPP_OFF");
      return go("closed");
    }
    if (r.code === "TICKET_INVALID") {
      // Sem ticket quem valia era o aparelho lembrado: ele venceu, então volta a pedir o telefone
      setTicket(null);
      setHome(null);
      setKnownName(null);
      setCodeSent(false);
      setCode("");
      setStep("verify");
      return setError({ message: messageFor("TICKET_INVALID") });
    }
    // Sem `field`: o link inteiro saiu do ar no meio do fluxo (desligado ou conta em só consulta), não o serviço
    if (r.code === "NOT_FOUND" && r.field !== "serviceId") {
      setClosedCode("WHATSAPP_OFF");
      return go("closed");
    }
    if (r.code === "NOT_FOUND") {
      setStep("service");
      return setError({ message: "Esse serviço não está mais disponível." });
    }
    const message =
      r.code === "PUBLIC_LIMIT"
        ? messageFor("PUBLIC_LIMIT")
        : r.code === "CODE_RATE_LIMITED"
        ? "Muitos pedidos. Tente de novo mais tarde."
        : r.code === "PAY_LINK_OFF"
          ? "Não foi possível abrir o pagamento agora. Tente outro horário ou chame o estabelecimento no WhatsApp."
          : r.code === "WAITLIST_DUPLICATE"
            ? "Você já está na lista para esse serviço."
            : r.code === "VALIDATION" && r.field === "phone"
              ? "Confira o telefone com DDD."
              : r.code === "VALIDATION" && r.field === "name"
                ? "Informe seu nome."
                : r.code === "VALIDATION" && r.field === "birthday"
                  ? "Data inválida. Use dia e mês, como 05/03."
                  : messageFor(r.code);
    setError({ message, field: r.field });
  }

  function pickService(s: Service, pre?: Preselect) {
    // Só um faz o serviço: não há o que perguntar
    const only = s.pros.length === 1 ? s.pros[0].id : null;
    setService(s);
    setProId(only);
    setMode("book");
    setDate("");
    setTime("");
    setPay(null);
    setPayReset(false);
    setError(null);
    setNotice(null);
    setDays(null);
    setStep("slot");
    start(async () => {
      const list = await loadDays(s, only);
      // Falha ao buscar: volta para a lista de serviços (a mensagem de erro fica visível), sem ficar carregando
      if (!list) return setStep((cur) => (cur === "slot" ? "service" : cur));
      if (list.length === 0) return setStep("none");
      if (pre) {
        const day = list.find((d) => d.date === pre.date);
        if (day?.times.includes(pre.time)) {
          setDate(pre.date);
          return setTime(pre.time);
        }
        setError({ message: "Esse horário já foi pego" });
        // Mostra os outros horários do mesmo dia do convite, quando ainda houver
        if (day) return setDate(day.date);
      }
      setDate(list[0].date);
    });
  }

  // Convite do WhatsApp (?servico=&dia=&hora=): já abre no serviço, com o horário marcado se ainda estiver livre
  const preselected = useRef(false);
  useEffect(() => {
    if (preselected.current || !preselect) return;
    preselected.current = true;
    const s = services.find((x) => x.id === preselect.serviceId);
    // Depois do efeito, para não encadear renderizações na abertura
    if (s && bookable(s)) queueMicrotask(() => pickService(s, preselect));
    // Roda só na abertura da página
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Troca de profissional: mantém o dia e o horário marcados se ele também estiver livre. */
  function pickPro(id: string | null) {
    if (!service || id === proId) return;
    const s = service;
    setProId(id);
    setError(null);
    setDays(null);
    start(async () => {
      const list = await loadDays(s, id);
      if (!list) return setStep((cur) => (cur === "slot" ? "service" : cur));
      if (id === null && list.length === 0) return setStep("none");
      const day = list.find((d) => d.date === date);
      if (!day?.times.includes(time)) setTime("");
      setDate(day?.date ?? list[0]?.date ?? "");
    });
  }

  function startWaitlist() {
    setMode("waitlist");
    // Quem já está identificada (celular lembrado ou telefone confirmado) segue direto para os dias e turnos
    go(identified ? "wait-prefs" : "verify");
  }

  function forget() {
    setError(null);
    setNotice(null);
    start(async () => {
      const r = await call(() => forgetDeviceAction(slug));
      if (!r.ok) return onFail(r);
      setHome(null);
      setKnownName(null);
      setTicket(null);
      go("service");
    });
  }

  function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    start(async () => {
      const r = await call(() => requestCodeAction(slug, phone));
      if (!r.ok) return onFail(r);
      setCodeSent(true);
      setCode("");
      setCooldown(RESEND_SECONDS);
    });
  }

  function confirmCode(e: React.FormEvent) {
    e.preventDefault();
    checkCode(code);
  }

  function checkCode(full: string) {
    setError(null);
    start(async () => {
      const r = await call(() => verifyCodeAction(slug, phone, full, remember));
      if (!r.ok) {
        // No vidro o último número já confere: com o código errado ainda na tela, apagar um número e corrigir seria outro envio
        if (glass) setCode("");
        return onFail(r);
      }
      setTicket(r.data.ticket);
      setKnownName(r.data.knownName);
      go(mode === "book" ? "confirm" : "wait-prefs");
    });
  }

  // O que a cliente pode escolher para ESTE horário: perto demais (menos de 2h30) não dá para pagar pelo link
  const startsAt = date && time ? toInstant(date, time) : null;
  const choices = service && startsAt ? payChoices(service.payOptions, canPayFor(startsAt, new Date(), service.way ?? "mercadopago")) : [];
  // Escolha que não existe mais neste horário não vira outra em silêncio: fica sem escolha até a cliente decidir
  const chosen: PublicPay | null = pay && choices.includes(pay) ? pay : payReset ? null : (choices[0] ?? "local");
  const showPay = asksPayment(choices) || (payReset && choices.length > 0);
  const choosePay = (p: PublicPay) => {
    setPay(p);
    setPayReset(false);
  };
  function pickTime(t: string) {
    setTime(t);
    if (!service || !pay) return;
    const next = payChoices(service.payOptions, canPayFor(toInstant(date, t), new Date(), service.way ?? "mercadopago"));
    if (!next.includes(pay)) {
      setPay(null);
      setPayReset(true);
    }
  }
  const tooClose = !!service && service.needsDeposit && service.payOptions.length > 0 && choices.length === 0;

  function book(e: React.FormEvent) {
    e.preventDefault();
    if (!service || !identified || tooClose || !chosen) return;
    const bday = parseBirthday(birthday);
    if (bday === null) return setError({ message: "Data inválida. Use dia e mês, como 05/03.", field: "birthday" });
    if (needsName && !name.trim()) return setError({ message: "Informe seu nome.", field: "name" });
    setError(null);
    start(async () => {
      const r = await call(() =>
        bookAction({
          slug,
          ticket: ticket ?? undefined,
          serviceId: service.id,
          professionalId: pro?.id,
          date,
          time,
          name: needsName ? name : undefined,
          birthday: home ? undefined : bday,
          pay: chosen,
        }),
      );
      if (r.ok) {
        if (r.data.payUrl) {
          // Reserva de 30 min feita: segue para a página de pagamento (o botão fica "Abrindo…" até sair daqui)
          setRedirecting(true);
          return window.location.assign(r.data.payUrl);
        }
        if (r.data.pix) {
          setPix(r.data.pix);
          return go("pix");
        }
        const done = r.data.status;
        const land = () => {
          setStatus(done);
          go("done");
        };
        // Só o horário já confirmado ganha a onda
        if (glass && done === "confirmed" && (await sweepTo(submitRef.current, () => flushSync(land)))) return;
        return land();
      }
      if (r.code === "SLOT_TAKEN") {
        // A identificação segue valendo (ticket vivo ou aparelho lembrado): volta para a lista atualizada
        setTime("");
        setStep("slot");
        const list = await loadDays(service, proId);
        if (!list) return;
        // Com outros para escolher, a tela do horário mostra que este não tem mais vaga
        if (list.length === 0 && !(proId && service.pros.length > 1)) return setStep("none");
        setDate(list.some((d) => d.date === date) ? date : (list[0]?.date ?? ""));
        return setError({ message: messageFor("SLOT_TAKEN") });
      }
      onFail(r);
    });
  }

  function joinWaitlist(e: React.FormEvent) {
    e.preventDefault();
    if (!service || !identified) return;
    if (needsName && !name.trim()) return setError({ message: "Informe seu nome.", field: "name" });
    setError(null);
    start(async () => {
      const r = await call(() =>
        joinWaitlistAction({ slug, ticket: ticket ?? undefined, serviceId: service.id, weekdays, shifts, name: needsName ? name : undefined }),
      );
      if (!r.ok) return onFail(r);
      go("wait-done");
    });
  }

  const alert = error ? (
    <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-sm font-bold text-fail">
      {error.message}
    </p>
  ) : null;
  /** Topo dos passos: voltar (‹) e o título, como na prancha. */
  const stepHeader = (title: string, to: Step) => (
    <div className={`flex items-center ${glass ? "gap-3" : "gap-1"}`}>
      <LinkButton aria-label="Voltar" onClick={() => go(to)} className="-ml-2 grid size-11 place-items-center rounded-full text-3xl font-bold leading-none text-primary-text" glass="size-11 px-0! text-3xl leading-none">
        <span aria-hidden="true">‹</span>
      </LinkButton>
      <h2 className="min-w-0 truncate text-lg font-bold">{title}</h2>
    </div>
  );
  /** Botão principal sempre à vista, colado embaixo, com o resumo do que vai acontecer. */
  const bar = (node: React.ReactNode) =>
    node ? (
      <div className="sticky bottom-0 z-10 -mx-5 mt-auto border-t border-line/60 bg-white/75 px-5 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 backdrop-blur-md">
        {node}
      </div>
    ) : null;
  const dayTimes = days?.find((d) => d.date === date)?.times ?? [];
  const waitCard =
    waitlistOn && service?.waitlist ? (
      <button type="button" onClick={startWaitlist} className="glass flex w-full items-center gap-3 rounded-[1.75rem] p-4 text-left">
        <TileTitle icon="hourglass" tint="orange" className="min-w-0 flex-1 items-start">
          <span className="block">Não achou um bom horário?</span>
          <span className="block text-sm font-semibold text-muted">Entre na fila e receba no WhatsApp se alguém desistir.</span>
        </TileTitle>
        <span aria-hidden="true" className="text-2xl font-bold text-primary-text">›</span>
      </button>
    ) : null;

  return (
    <main ref={mainRef} className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-3 px-5 pb-0 pt-6">
      <header className={step === "service" ? "flex items-center gap-3 pb-1" : "sr-only"}>
        <span aria-hidden="true" className="grid size-10 flex-none place-items-center rounded-full bg-soft text-sm font-bold text-primary-text">
          {initials(salon)}
        </span>
        <div className="min-w-0 break-words">
          <h1 className="text-xl font-bold">{salon}</h1>
          <p className={`text-sm font-semibold ${info.openToday ? "text-ok" : "text-muted"}`}>{info.todayText}</p>
        </div>
      </header>

      {step === "service" ? (
        <>
          {notice ? (
            <p
              ref={noticeRef}
              tabIndex={-1}
              role={notice.tone === "ok" ? "status" : "alert"}
              className={`rounded-2xl px-4 py-3 text-sm font-bold outline-none ${notice.tone === "ok" ? "bg-ok-bg text-ok" : "bg-fail-bg text-fail"}`}
            >
              {notice.message}
            </p>
          ) : null}
          {home ? (
            <ClientHomeCard
              slug={slug}
              salon={salon}
              home={home}
              rating={rating}
              contactPhone={contactPhone}
              onChange={openChange}
              busy={pending}
              canRepeat={(id) => services.some((s) => s.id === id && bookable(s))}
              onRepeat={(id) => {
                const s = services.find((x) => x.id === id);
                if (s) pickService(s);
              }}
              onForget={forget}
            />
          ) : null}
          <Steps current={0} />
          <section className={card}>
            <TileTitle icon="scissors" tint="pink" as="h2">
              {home?.next ? "Agendar outro horário" : "Escolha o serviço"}
            </TileTitle>
            {alert}
            {preselect && !services.some((x) => x.id === preselect.serviceId) ? (
              <p className="text-sm font-semibold text-muted">Esse serviço não está disponível pelo link.</p>
            ) : null}
            {services.length === 0 ? (
              <p className="font-semibold text-muted">Nenhum serviço disponível para agendar por aqui no momento.</p>
            ) : (
              <ul className="grid gap-2">
                {services.map((s) => {
                  const wa = whatsappLink(contactPhone, `Olá! Quero agendar ${s.name}.`);
                  return (
                    <li key={s.id}>
                      {!bookable(s) ? (
                        <div className="grid gap-1 rounded-2xl border border-line bg-surface px-4 py-3">
                          <span className="font-bold">{s.name}</span>
                          <span className="text-sm font-semibold text-muted">
                            {minutesOf(s)} · pede sinal · {priceOf(s)}
                          </span>
                          {wa ? (
                            <a href={wa} target="_blank" rel="noopener noreferrer" className="btn-glass mt-1 grid min-h-11 place-items-center rounded-2xl px-4 text-sm font-bold">
                              Chame no WhatsApp
                            </a>
                          ) : (
                            <span className="text-sm font-bold text-primary-text">Chame o estabelecimento para agendar</span>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => pickService(s)}
                          className="grid min-h-14 w-full gap-0.5 rounded-2xl border border-line bg-surface px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        >
                          <span className="font-bold">{s.name}</span>
                          <span className="text-sm font-semibold text-muted">
                            {minutesOf(s)} · {priceOf(s)}
                            {s.needsDeposit ? " · pede sinal" : ""}
                          </span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <SalonInfoCard info={info} address={home?.address ?? null} />
        </>
      ) : null}

      {step === "slot" && service ? (
        <>
          {stepHeader(`${service.name} · ${pro ? `${pro.durationMin} min` : minutesOf(service)}`, "service")}
          <Steps current={1} />
          {alert}
          {service.pros.length > 1 ? (
            <section className={card}>
              <TileTitle icon="users" tint="lavender">
                Com quem?
              </TileTitle>
              <Choice
                label="Com quem"
                value={proId ?? ANY}
                disabled={pending}
                onPick={(id) => pickPro(id === ANY ? null : id)}
                options={[
                  { value: ANY, label: "Sem preferência" },
                  ...service.pros.map((p) => ({
                    value: p.id,
                    label: (
                      <>
                        {p.name}
                        {service.pros.some((x) => x.priceCents !== p.priceCents) ? (
                          <span className="ml-1.5 text-xs font-semibold">{formatBRL(p.priceCents)}</span>
                        ) : null}
                      </>
                    ),
                  })),
                ]}
              />
            </section>
          ) : null}
          {days === null ? (
            <p role="status" aria-live="polite" className="glass flex items-center gap-2 rounded-[1.75rem] p-4 font-semibold text-muted">
              <span className="spin" aria-hidden="true" /> Buscando horários…
            </p>
          ) : days.length === 0 ? (
            <p role="status" className="glass rounded-[1.75rem] p-4 font-semibold text-muted">
              Sem horário nos próximos {windowDays} dias com esse profissional. Escolha outro ou “Sem preferência”.
            </p>
          ) : (
            <>
              <section className={card}>
                <div className="flex items-center gap-2">
                  <TileTitle icon="calendar" tint="blue" className="flex-1">
                    Escolha o dia
                  </TileTitle>
                  {date ? <span className="text-sm font-semibold text-muted">{monthLong(date)}</span> : null}
                </div>
                <Choice
                  label="Dia"
                  layout="days"
                  value={date}
                  onPick={(d) => {
                    setDate(d);
                    setTime("");
                    setError(null);
                  }}
                  options={days.map((d) => ({ value: d.date, label: <DayLabel date={d.date} /> }))}
                />
                <TileTitle icon="clock" tint="teal" className="pt-1">
                  Escolha o horário
                </TileTitle>
                <Choice key={date} label="Horários livres" layout="times" value={time || null} onPick={pickTime} options={dayTimes.map((t) => ({ value: t, label: t }))} />
              </section>
              {waitCard}
            </>
          )}
          {bar(
            <LinkButton
              tone="primary"
              disabled={!time}
              // Já identificada (celular lembrado ou telefone confirmado): segue direto para confirmar
              onClick={() => go(identified ? "confirm" : "verify")}
              className="btn-tint min-h-13 w-full rounded-2xl px-5 font-bold disabled:opacity-60"
              glass="min-h-13 w-full"
            >
              {time ? `Continuar · ${weekdayShort(date)} ${dayMonth(date)} às ${time}` : "Escolha um horário"}
            </LinkButton>,
          )}
        </>
      ) : null}

      {step === "none" && service ? (
        <>
          {stepHeader(`Sem horário nos próximos ${windowDays} dias`, "service")}
          <section className={card}>
            <p className="font-semibold text-muted">
              {waitlistOn && service.waitlist
                ? `Entre na lista de espera e o estabelecimento avisa você se abrir uma vaga para ${service.name}.`
                : "Chame o estabelecimento no WhatsApp para combinar um horário."}
            </p>
            {alert}
            {waitlistOn && service.waitlist ? (
              <p className="text-sm font-semibold text-muted">Depois você escolhe dias e turnos{identified ? "" : ", e confirma o WhatsApp com o código"}.</p>
            ) : null}
          </section>
          {bar(
            waitlistOn && service.waitlist ? (
              <LinkButton tone="primary" onClick={startWaitlist} className="btn-tint min-h-13 w-full rounded-2xl px-5 font-bold" glass="min-h-13 w-full">
                Entrar na lista de espera
              </LinkButton>
            ) : (
              (() => {
                const wa = whatsappLink(contactPhone, `Olá! Quero agendar ${service.name}.`);
                return wa ? (
                  <a href={wa} target="_blank" rel="noopener noreferrer" className="btn-tint grid min-h-13 place-items-center rounded-2xl px-5 font-bold">
                    Chamar no WhatsApp
                  </a>
                ) : null;
              })()
            ),
          )}
        </>
      ) : null}

      {step === "verify" && service ? (
        <>
          {stepHeader("Seu WhatsApp", mode === "book" ? "slot" : "none")}
          {mode === "book" ? <Steps current={2} /> : null}
          <form id="verify-form" onSubmit={codeSent ? confirmCode : sendCode} noValidate className={card}>
            <TileTitle icon="chat" tint="green">
              Confirme seu número
            </TileTitle>
            <p className="text-sm font-semibold text-muted">{mode === "book" ? summary : `Lista de espera · ${summary}`}</p>
            {alert}
            <label className="grid gap-1 text-sm font-bold">
              Seu WhatsApp
              <LinkField
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                value={phone}
                readOnly={codeSent}
                onChange={(e) => setPhone(maskPhone(e.target.value))}
                placeholder="(11) 98765-4321"
                className={fieldClass}
                aria-invalid={error?.field === "phone"}
              />
            </label>
            {codeSent ? (
              <>
                <CodeField value={code} onChange={setCode} onComplete={checkCode} disabled={pending} className={fieldClass} />
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-bold">
                  <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-5 accent-[var(--primary)]" />
                  Lembrar neste celular
                </label>
                <p className="-mt-2 text-xs font-semibold text-muted">Na próxima vez não pedimos o código de novo.</p>
                <button type="button" onClick={() => sendCode()} disabled={pending || cooldown > 0} className={linkButton}>
                  {cooldown > 0 ? `Reenviar código em ${cooldown}s` : "Reenviar código"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCodeSent(false);
                    setCode("");
                    setError(null);
                  }}
                  className={linkButton}
                >
                  Trocar o número
                </button>
              </>
            ) : (
              <p className="text-sm font-semibold text-muted">Mandamos um código de 6 números no seu WhatsApp.</p>
            )}
          </form>
          {bar(
            codeSent ? (
              <LinkSubmit form="verify-form" pending={pending} pendingLabel="Conferindo…" disabled={code.length !== 6}>
                Confirmar
              </LinkSubmit>
            ) : (
              <LinkSubmit form="verify-form" pending={pending} pendingLabel="Enviando…" disabled={maskPhone(phone).replace(/\D/g, "").length < 10}>
                Enviar código
              </LinkSubmit>
            ),
          )}
        </>
      ) : null}

      {step === "confirm" && service ? (
        <>
          {stepHeader("Confirmar", "slot")}
          <Steps current={2} />
          <form id="confirm-form" onSubmit={book} noValidate className="grid gap-3">
            <section className={card}>
              <TileTitle icon="scissors" tint="pink">
                {service.name}
              </TileTitle>
              <p className="text-sm font-semibold text-muted">
                {when(date, time)} · {(offer ?? service).durationMin} min
                {pro ? ` ·${withPro}` : ""}
              </p>
              {alert}
              {needsName ? (
                <label className="grid gap-1 text-sm font-bold">
                  Seu nome
                  <LinkField
                    name="name"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={fieldClass}
                    aria-invalid={error?.field === "name"}
                  />
                </label>
              ) : (
                <p className="font-bold">Olá, {firstName(knownName)}!</p>
              )}
              {home ? null : (
                <label className="grid gap-1 text-sm font-bold">
                  Aniversário (opcional)
                  <LinkField
                    name="birthday"
                    inputMode="numeric"
                    autoComplete="off"
                    value={birthday}
                    onChange={(e) => setBirthday(maskBirthday(e.target.value))}
                    placeholder="05/12"
                    maxLength={5}
                    className={fieldClass}
                    aria-invalid={error?.field === "birthday"}
                  />
                  <span className="text-xs font-semibold text-muted">Opcional. Só dia e mês.</span>
                </label>
              )}
            </section>
            {tooClose ? (
              <section className={card}>
                <p role="alert" className="font-bold">
                  Esse horário é muito próximo para pagar pelo link. Escolha outro horário ou chame no WhatsApp.
                </p>
                {(() => {
                  const wa = whatsappLink(contactPhone, `Olá! Quero agendar ${service.name} em ${when(date, time)}.`);
                  return wa ? (
                    <a href={wa} target="_blank" rel="noopener noreferrer" className="btn-glass grid min-h-11 place-items-center rounded-2xl px-4 text-sm font-bold">
                      Chame no WhatsApp
                    </a>
                  ) : null;
                })()}
              </section>
            ) : showPay ? (
              <>
                {payReset && !chosen ? (
                  <p role="status" className="px-1 text-sm font-bold text-wait">
                    A forma de pagamento mudou para este horário. Escolha de novo.
                  </p>
                ) : null}
                <PayStep way={service.way} choices={choices} value={chosen} onChange={choosePay} priceCents={(offer ?? service).priceCents} depositCents={(offer ?? service).depositCents} />
              </>
            ) : null}
          </form>
          {tooClose ? null : (
            <p className="text-center text-sm font-semibold text-muted">
              Ao agendar, você aceita receber avisos deste horário pelo WhatsApp.
            </p>
          )}
          {bar(
            tooClose ? (
              <LinkButton tone="primary" onClick={() => go("slot")} className="btn-tint min-h-13 w-full rounded-2xl px-5 font-bold" glass="min-h-13 w-full">
                Escolher outro horário
              </LinkButton>
            ) : (
              <LinkSubmit
                ref={submitRef}
                form="confirm-form"
                disabled={!chosen}
                pending={pending || redirecting}
                pendingLabel={redirecting || chosen !== "local" ? "Abrindo o pagamento…" : "Agendando…"}
              >
                {chosen === "local" ? "Agendar" : "Ir para o pagamento"}
              </LinkSubmit>
            ),
          )}
        </>
      ) : null}

      {step === "pix" && service && pix ? (
        <>
          <Steps current={3} />
          <PixStep
            pix={pix}
            when={`${weekdayShort(date).replace(/^./, (c) => c.toUpperCase())}, ${dayMonth(date)} às ${time}`}
            service={service.name}
            salon={salon}
            contactPhone={contactPhone}
            full={chosen === "full"}
          />
        </>
      ) : null}

      {step === "wait-prefs" && service ? (
        <>
          {stepHeader("Lista de espera", "none")}
          <form id="wait-form" onSubmit={joinWaitlist} noValidate className={card}>
            <TileTitle icon="hourglass" tint="orange">
              Quando você pode?
            </TileTitle>
            <p className="text-sm font-semibold text-muted">{service.name}. Sem marcar nada, serve qualquer dia e turno.</p>
            {alert}
            <div className="grid gap-2">
              <p className="text-xs font-bold uppercase tracking-wide text-muted">Dias</p>
              <MultiChoice label="Dias" value={weekdays.map(String)} onChange={(v) => setWeekdays(v.map(Number))} options={WEEKDAYS.map((label, i) => ({ value: String(i), label }))} />
            </div>
            <div className="grid gap-2">
              <p className="text-xs font-bold uppercase tracking-wide text-muted">Turno</p>
              <MultiChoice label="Turno" value={shifts} onChange={setShifts} options={SHIFTS.map((s) => ({ value: s, label: SHIFT_LABEL[s] }))} />
            </div>
            {needsName ? (
              <label className="grid gap-1 text-sm font-bold">
                Seu nome
                <LinkField name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={fieldClass} aria-invalid={error?.field === "name"} />
              </label>
            ) : null}
          </form>
          {bar(
            <LinkSubmit form="wait-form" pending={pending} pendingLabel="Entrando…">
              Entrar na lista de espera
            </LinkSubmit>,
          )}
        </>
      ) : null}

      {step === "done" && service ? (
        <>
          <Steps current={3} />
          <section className={card}>
            <div role="status" aria-live="polite" className="grid justify-items-center gap-2 py-2 text-center">
              <span aria-hidden="true" className={`grid size-14 place-items-center rounded-full ${status === "confirmed" ? "bg-ok-bg text-ok" : "bg-wait-bg text-wait"}`}>
                <Icon name={status === "confirmed" ? "checkCircle" : "reschedule"} size={30} />
              </span>
              <h2 className="text-xl font-bold">{status === "confirmed" ? "Agendamento confirmado" : "Aguardando o ok do estabelecimento"}</h2>
              <p className="font-bold">{when(date, time)}</p>
              <p className="font-semibold text-muted">
                {service.name}
                {withPro} · {salon}
              </p>
              <p className="font-semibold text-muted">
                {status === "confirmed"
                  ? "Você recebe a confirmação no seu WhatsApp. Para remarcar ou cancelar, responda por lá."
                  : "Você recebe a resposta no WhatsApp assim que o estabelecimento confirmar."}
              </p>
            </div>
          </section>
        </>
      ) : null}

      {step === "wait-done" && service ? (
        <section className={card}>
          <div role="status" aria-live="polite" className="grid justify-items-center gap-2 py-2 text-center">
            <span aria-hidden="true" className="grid size-14 place-items-center rounded-full bg-ok-bg text-ok">
              <Icon name="checkCircle" size={30} />
            </span>
            <h2 className="text-xl font-bold">Você está na lista de espera</h2>
            <p className="font-semibold text-muted">
              {service.name} · {salon}
            </p>
            <p className="font-semibold text-muted">Se abrir uma vaga, o estabelecimento avisa você pelo WhatsApp.</p>
          </div>
        </section>
      ) : null}

      {step === "closed" ? (
        <section className={`${card} text-center`}>
          <h2 className="text-xl font-bold">
            {closedCode === "NEEDS_WHATSAPP" ? "Esse serviço pede sinal" : "Agendamento online indisponível no momento"}
          </h2>
          <p className="font-semibold text-muted">
            {closedCode === "NEEDS_WHATSAPP" ? messageFor("NEEDS_WHATSAPP") : "Chame o estabelecimento no WhatsApp para agendar."}
          </p>
          {(() => {
            const wa = whatsappLink(contactPhone, service ? `Olá! Quero agendar ${service.name}.` : "Olá! Quero agendar um horário.");
            return wa ? (
              <a href={wa} target="_blank" rel="noopener noreferrer" className="btn-tint grid min-h-13 place-items-center rounded-2xl px-5 font-bold">
                Chamar no WhatsApp
              </a>
            ) : null;
          })()}
        </section>
      ) : null}
      <div className="pb-6" aria-hidden="true" />
      <ChangeSheets
        slug={slug}
        kind={change}
        next={home?.next ?? null}
        contactPhone={contactPhone}
        onSwitch={setChange}
        onClose={() => setChange(null)}
        onDone={changeDone}
        // Fechou com resultado: foco na faixa; sem resultado: volta para o botão que abriu
        onCloseFocus={() => (noticeRef.current ?? openerRef.current)?.focus()}
      />
    </main>
  );
}
