"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { Icon } from "@/components/ui/Icon";
import { fieldClass, maskBirthday } from "@/features/clients/ContactFields";
import { SHIFT_LABEL, type Shift } from "@/features/waitlist/rules";
import { formatBRL } from "@/lib/dates";
import { messageFor, type ActionResult } from "@/lib/errors";
import { firstName } from "@/lib/names";
import { maskPhone } from "@/lib/phone";
import { bookAction, joinWaitlistAction, loadSlotsAction, requestCodeAction, verifyCodeAction } from "./actions";

type Service = { id: string; name: string; durationMin: number; priceCents: number; needsDeposit: boolean };
type Day = { date: string; times: string[] };
type Step = "service" | "slot" | "none" | "verify" | "details" | "done" | "wait-prefs" | "wait-done" | "closed";
type Fail = Extract<ActionResult, { ok: false }>;

const RESEND_SECONDS = 30;
const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const SHIFTS: Shift[] = ["manha", "tarde", "noite"];
const chip =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary";
const linkButton = "grid min-h-11 place-items-center text-sm font-bold text-primary-text underline disabled:opacity-60 disabled:no-underline";
const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

// Datas "YYYY-MM-DD" são do calendário do estabelecimento: UTC ao meio-dia evita qualquer virada de dia
const asDate = (date: string) => new Date(`${date}T12:00:00Z`);
const weekdayLong = (date: string) => {
  const w = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long" }).format(asDate(date)).replace("-feira", "");
  return w.charAt(0).toUpperCase() + w.slice(1);
};
const weekdayShort = (date: string) => WEEKDAYS[asDate(date).getUTCDay()].toLowerCase();
const dayMonth = (date: string) => date.slice(8, 10) + "/" + date.slice(5, 7);
/** "14:00" → "14h"; "14:30" → "14h30". */
const hourLabel = (time: string) => (time.endsWith(":00") ? `${Number(time.slice(0, 2))}h` : `${Number(time.slice(0, 2))}h${time.slice(3)}`);
const when = (date: string, time: string) => `${weekdayLong(date)}, ${dayMonth(date)} às ${hourLabel(time)}`;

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

function whatsappLink(phone: string | null, text: string): string | null {
  const digits = phone?.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null;
}

/** Os 4 passos numa tela só (estado no cliente): serviço → dia e horário → telefone e código → nome. Sem login. */
export function BookingFlow({
  slug,
  salon,
  contactPhone,
  services,
}: {
  slug: string;
  salon: string;
  contactPhone: string | null;
  services: Service[];
}) {
  const [step, setStep] = useState<Step>("service");
  const [mode, setMode] = useState<"book" | "waitlist">("book");
  const [service, setService] = useState<Service | null>(null);
  const [days, setDays] = useState<Day[] | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [phone, setPhone] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [ticket, setTicket] = useState<string | null>(null);
  const [knownName, setKnownName] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [birthday, setBirthday] = useState("");
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [status, setStatus] = useState<"confirmed" | "pending_confirmation">("confirmed");
  const [closedCode, setClosedCode] = useState<"WHATSAPP_OFF" | "NEEDS_WHATSAPP">("WHATSAPP_OFF");
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [pending, start] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Cada passo novo começa no topo, com o foco no título (leitor de tela e teclado acompanham)
  const firstStep = useRef(true);
  useEffect(() => {
    // Na abertura da página não rouba o foco (apareceria um contorno no título sem a pessoa ter feito nada)
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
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
  const summary = service ? (mode === "book" && date ? `${when(date, time)} · ${service.name}` : service.name) : "";

  /** Roda a ação do servidor; falha de rede vira a mensagem de sem conexão. */
  async function call<T>(run: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
    try {
      return await run();
    } catch {
      return { ok: false, code: "NETWORK" };
    }
  }

  async function loadDays(s: Service): Promise<Day[] | null> {
    const r = await call(() => loadSlotsAction(slug, s.id));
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
      setTicket(null);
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
      r.code === "CODE_RATE_LIMITED"
        ? "Muitos pedidos. Tente de novo mais tarde."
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

  function pickService(s: Service) {
    setService(s);
    setMode("book");
    setDate("");
    setTime("");
    setError(null);
    setDays(null);
    setStep("slot");
    start(async () => {
      const list = await loadDays(s);
      // Falha ao buscar: volta para a lista de serviços (a mensagem de erro fica visível), sem ficar carregando
      if (!list) return setStep((cur) => (cur === "slot" ? "service" : cur));
      if (list.length === 0) return setStep("none");
      setDate(list[0].date);
    });
  }

  function startWaitlist() {
    setMode("waitlist");
    // Quem já confirmou o telefone (horário ocupado e sem outro) segue direto para os dias e turnos
    go(ticket ? "wait-prefs" : "verify");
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
    setError(null);
    start(async () => {
      const r = await call(() => verifyCodeAction(slug, phone, code, false));
      if (!r.ok) return onFail(r);
      setTicket(r.data.ticket);
      setKnownName(r.data.knownName);
      go(mode === "book" ? "details" : "wait-prefs");
    });
  }

  function book(e: React.FormEvent) {
    e.preventDefault();
    if (!service || !ticket) return;
    const bday = parseBirthday(birthday);
    if (bday === null) return setError({ message: "Data inválida. Use dia e mês, como 05/03.", field: "birthday" });
    if (needsName && !name.trim()) return setError({ message: "Informe seu nome.", field: "name" });
    setError(null);
    start(async () => {
      const r = await call(() =>
        bookAction({ slug, ticket, serviceId: service.id, date, time, name: needsName ? name : undefined, birthday: bday }),
      );
      if (r.ok) {
        setStatus(r.data.status);
        return go("done");
      }
      if (r.code === "SLOT_TAKEN") {
        // O telefone já está confirmado (o ticket segue valendo): volta para a lista atualizada
        setTime("");
        setStep("slot");
        const list = await loadDays(service);
        if (!list) return;
        if (list.length === 0) return setStep("none");
        setDate(list.some((d) => d.date === date) ? date : list[0].date);
        return setError({ message: messageFor("SLOT_TAKEN") });
      }
      onFail(r);
    });
  }

  function joinWaitlist(e: React.FormEvent) {
    e.preventDefault();
    if (!service || !ticket) return;
    if (needsName && !name.trim()) return setError({ message: "Informe seu nome.", field: "name" });
    setError(null);
    start(async () => {
      const r = await call(() =>
        joinWaitlistAction({ slug, ticket, serviceId: service.id, weekdays, shifts, name: needsName ? name : undefined }),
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
  const heading = (text: string) => (
    <h2 ref={headingRef} tabIndex={-1} className="text-lg font-bold outline-none">
      {text}
    </h2>
  );
  const back = (to: Step, label = "Voltar") => (
    <button type="button" onClick={() => go(to)} className={linkButton}>
      {label}
    </button>
  );
  const dayTimes = days?.find((d) => d.date === date)?.times ?? [];

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-md content-start gap-4 px-5 py-8">
      <header className="flex items-center gap-3">
        <span aria-hidden="true" className="grid size-10 flex-none place-items-center rounded-full bg-soft text-sm font-bold text-primary-text">
          {initials(salon)}
        </span>
        <h1 className="text-xl font-bold">{salon}</h1>
      </header>

      <section className="glass grid gap-4 rounded-[1.75rem] p-5" aria-live="polite">
        {step === "service" ? (
          <>
            {heading("Escolha o serviço")}
            {alert}
            {services.length === 0 ? (
              <p className="font-semibold text-muted">Nenhum serviço disponível para agendar por aqui no momento.</p>
            ) : (
              <ul className="grid gap-2">
                {services.map((s) => {
                  const wa = whatsappLink(contactPhone, `Olá! Quero agendar ${s.name}.`);
                  return (
                    <li key={s.id}>
                      {s.needsDeposit ? (
                        <div className="grid gap-1 rounded-2xl border border-line bg-surface px-4 py-3">
                          <span className="font-bold">{s.name}</span>
                          <span className="text-sm font-semibold text-muted">
                            {s.durationMin} min · pede sinal · {formatBRL(s.priceCents)}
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
                            {s.durationMin} min · {formatBRL(s.priceCents)}
                          </span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : null}

        {step === "slot" && service ? (
          <>
            {heading("Escolha o dia e o horário")}
            <p className="text-sm font-semibold text-muted">
              {service.name} · {service.durationMin} min · {formatBRL(service.priceCents)}
            </p>
            {alert}
            {days === null ? (
              <p role="status" className="flex items-center gap-2 font-semibold text-muted">
                <span className="spin" aria-hidden="true" /> Buscando horários…
              </p>
            ) : (
              <>
                <div role="group" aria-label="Dia" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                  {days.map((d) => (
                    <button
                      key={d.date}
                      type="button"
                      aria-pressed={d.date === date}
                      onClick={() => {
                        setDate(d.date);
                        setTime("");
                        setError(null);
                      }}
                      className={`${chip} flex-none flex-col gap-0 py-1 leading-tight`}
                    >
                      <span className="text-xs font-semibold">{weekdayShort(d.date)}</span>
                      <span>{dayMonth(d.date)}</span>
                    </button>
                  ))}
                </div>
                <p className="text-xs font-bold uppercase tracking-wide text-muted">Horários livres</p>
                <div role="group" aria-label="Horários livres" className="flex flex-wrap gap-2">
                  {dayTimes.map((t) => (
                    <button key={t} type="button" aria-pressed={t === time} onClick={() => setTime(t)} className={chip}>
                      {t}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!time}
                  // Telefone já confirmado (voltou por horário ocupado): segue direto para o nome
                  onClick={() => go(ticket ? "details" : "verify")}
                  className="btn-tint min-h-13 rounded-2xl px-5 font-bold disabled:opacity-60"
                >
                  Continuar
                </button>
              </>
            )}
            {back("service")}
          </>
        ) : null}

        {step === "none" && service ? (
          <>
            {heading("Sem horário nos próximos 14 dias")}
            <p className="font-semibold text-muted">
              Entre na lista de espera e o estabelecimento avisa você se abrir uma vaga para {service.name}.
            </p>
            {alert}
            <button type="button" onClick={startWaitlist} className="btn-tint min-h-13 rounded-2xl px-5 font-bold">
              Entrar na lista de espera
            </button>
            <p className="text-sm font-semibold text-muted">Depois você escolhe dias e turnos, e confirma o WhatsApp com o código.</p>
            {back("service")}
          </>
        ) : null}

        {step === "verify" && service ? (
          <>
            {heading(mode === "book" ? "Confirme seu WhatsApp" : "Lista de espera: confirme seu WhatsApp")}
            <p className="text-sm font-semibold text-muted">{summary}</p>
            {alert}
            <form onSubmit={codeSent ? confirmCode : sendCode} className="grid gap-4" noValidate>
              <label className="grid gap-1 text-sm font-bold">
                Seu WhatsApp
                <input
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
                  <label className="grid gap-1 text-sm font-bold">
                    Código que chegou no WhatsApp
                    <input
                      name="code"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="000000"
                      className={`${fieldClass} tracking-[0.4em]`}
                    />
                    <span className="text-xs font-semibold text-muted">O código vale 10 minutos.</span>
                  </label>
                  <SubmitButton pending={pending} pendingLabel="Conferindo…" disabled={code.length !== 6}>
                    Confirmar
                  </SubmitButton>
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
                <SubmitButton pending={pending} pendingLabel="Enviando…" disabled={maskPhone(phone).replace(/\D/g, "").length < 10}>
                  Enviar código
                </SubmitButton>
              )}
            </form>
            {back(mode === "book" ? "slot" : "none")}
          </>
        ) : null}

        {step === "details" && service ? (
          <>
            {heading("Falta pouco")}
            <p className="text-sm font-semibold text-muted">
              {summary} · {formatBRL(service.priceCents)}
            </p>
            {alert}
            <form onSubmit={book} className="grid gap-4" noValidate>
              {needsName ? (
                <label className="grid gap-1 text-sm font-bold">
                  Seu nome
                  <input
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
              <label className="grid gap-1 text-sm font-bold">
                Aniversário (opcional)
                <input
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
              <SubmitButton pending={pending} pendingLabel="Agendando…">
                Agendar
              </SubmitButton>
            </form>
          </>
        ) : null}

        {step === "wait-prefs" && service ? (
          <>
            {heading("Quando você pode?")}
            <p className="text-sm font-semibold text-muted">{service.name}. Sem marcar nada, serve qualquer dia e turno.</p>
            {alert}
            <form onSubmit={joinWaitlist} className="grid gap-4" noValidate>
              <div className="grid gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-muted">Dias</p>
                <div role="group" aria-label="Dias" className="flex flex-wrap gap-2">
                  {WEEKDAYS.map((label, i) => (
                    <button key={label} type="button" aria-pressed={weekdays.includes(i)} onClick={() => setWeekdays(toggle(weekdays, i))} className={chip}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-muted">Turno</p>
                <div role="group" aria-label="Turno" className="flex flex-wrap gap-2">
                  {SHIFTS.map((s) => (
                    <button key={s} type="button" aria-pressed={shifts.includes(s)} onClick={() => setShifts(toggle(shifts, s))} className={chip}>
                      {SHIFT_LABEL[s]}
                    </button>
                  ))}
                </div>
              </div>
              {needsName ? (
                <label className="grid gap-1 text-sm font-bold">
                  Seu nome
                  <input name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={fieldClass} aria-invalid={error?.field === "name"} />
                </label>
              ) : null}
              <SubmitButton pending={pending} pendingLabel="Entrando…">
                Entrar na lista de espera
              </SubmitButton>
            </form>
          </>
        ) : null}

        {step === "done" && service ? (
          <div role="status" className="grid justify-items-center gap-2 py-2 text-center">
            <span aria-hidden="true" className={`grid size-14 place-items-center rounded-full ${status === "confirmed" ? "bg-ok-bg text-ok" : "bg-wait-bg text-wait"}`}>
              <Icon name={status === "confirmed" ? "checkCircle" : "reschedule"} size={30} />
            </span>
            <h2 ref={headingRef} tabIndex={-1} className="text-xl font-bold outline-none">
              {status === "confirmed" ? "Agendamento confirmado" : "Aguardando o ok do estabelecimento"}
            </h2>
            <p className="font-bold">{when(date, time)}</p>
            <p className="font-semibold text-muted">
              {service.name} · {salon}
            </p>
            <p className="font-semibold text-muted">
              {status === "confirmed"
                ? "Você recebe a confirmação no seu WhatsApp. Para remarcar ou cancelar, responda por lá."
                : "Você recebe a resposta no WhatsApp assim que o estabelecimento confirmar."}
            </p>
          </div>
        ) : null}

        {step === "wait-done" && service ? (
          <div role="status" className="grid justify-items-center gap-2 py-2 text-center">
            <span aria-hidden="true" className="grid size-14 place-items-center rounded-full bg-ok-bg text-ok">
              <Icon name="checkCircle" size={30} />
            </span>
            <h2 ref={headingRef} tabIndex={-1} className="text-xl font-bold outline-none">
              Você está na lista de espera
            </h2>
            <p className="font-semibold text-muted">
              {service.name} · {salon}
            </p>
            <p className="font-semibold text-muted">Se abrir uma vaga, o estabelecimento avisa você pelo WhatsApp.</p>
          </div>
        ) : null}

        {step === "closed" ? (
          <div className="grid gap-3 py-2 text-center">
            <h2 ref={headingRef} tabIndex={-1} className="text-xl font-bold outline-none">
              {closedCode === "NEEDS_WHATSAPP" ? "Esse serviço pede sinal" : "Agendamento online indisponível no momento"}
            </h2>
            <p className="font-semibold text-muted">
              {closedCode === "NEEDS_WHATSAPP"
                ? messageFor("NEEDS_WHATSAPP")
                : "Chame o estabelecimento no WhatsApp para agendar."}
            </p>
            {(() => {
              const wa = whatsappLink(contactPhone, service ? `Olá! Quero agendar ${service.name}.` : "Olá! Quero agendar um horário.");
              return wa ? (
                <a href={wa} target="_blank" rel="noopener noreferrer" className="btn-tint grid min-h-13 place-items-center rounded-2xl px-5 font-bold">
                  Chamar no WhatsApp
                </a>
              ) : null;
            })()}
          </div>
        ) : null}
      </section>
    </main>
  );
}
