"use client";

import dynamic from "next/dynamic";
import { lazy, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import type { PickerOption } from "@/components/ui/LetterPicker";
import { Icon } from "@/components/ui/Icon";
import { LoadingRegion, Skeleton } from "@/components/ui/Skeleton";
import { formatBRL, formatDayTitle } from "@/lib/dates";
import { notify } from "@/components/feedback/toast";
import type { Day } from "@/features/hours/slots";
import type { ErrorCode } from "@/lib/errors";
import { whatsappStatus } from "@/features/whatsapp/actions";
import { DEFAULT_POLICY } from "@/features/wallet/rules";
import { useGlass } from "@/features/glass/useGlass";
import type { AgendarRef } from "./AgendarGlass";
import { BookingOverlay, type Booking, type Step } from "./BookingOverlay";
import { BookingSteps } from "./BookingSteps";
import { NewClientSheet } from "@/features/clients/NewClientSheet";
import type { ServiceOption } from "./options";
import type { ProfessionalOption } from "@/features/team/agenda-scope";
import { warnSync } from "./sync-warning";
import { packageToast } from "./package-pay";
import { parsePackageSale } from "@/features/wallet/package-sale";
import { createAppointment, loadBookingOptions } from "./actions";
import { orOffline } from "@/lib/or-offline";
import { Reserva } from "@/components/ui/Reserva";

const AgendarGlass = lazy(() => import("./AgendarGlass").then((m) => ({ default: m.AgendarGlass })));

/** Só carrega quando a dona toca em "Criar serviço" (caso raro): não pesa na folha de agendar. */
const ServiceForm = dynamic(() => import("@/features/services/ServiceForm").then((m) => m.ServiceForm), {
  loading: () => <Skeleton className="h-64 w-full rounded-2xl" />,
});

/** Mesmo com resposta instantânea a Bolha trabalha um pouco, para a tela não piscar. */
const MIN_MS = 900;
const SLOW_MS = 4000;
const GIVE_UP_MS = 15000;
/** Tempo do "Agendado!" antes de a tela fechar sozinha. */
const DONE_MS = 2500;
/** Com a onda: ela passa, o botão fica verde e ainda dá para ler e tocar em "Ver na agenda". */
const DONE_GLASS_MS = 5000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Resolve com o valor, "network" se a chamada falhar ou "timeout" se passar do prazo. */
const settle = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([
    p.then(
      (v) => ({ v }),
      () => "network" as const,
    ),
    sleep(ms).then(() => "timeout" as const),
  ]);

/** Faz o horário recém-criado piscar na linha do dia (se o dia estiver na tela). */
function flash(id: string) {
  requestAnimationFrame(() =>
    document.querySelector(`[data-appointment="${CSS.escape(id)}"]`)?.classList.add("appt-new"),
  );
}

export function NewAppointmentSheet({
  date,
  keepDay,
  clients: clientsProp,
  services: servicesProp,
  servicesByPro: byProProp,
  openKey,
  time,
  timeTapped = true,
  clientId: clientIdProp,
  serviceIds,
  fromBlockId,
  waitlistEntryId,
  week,
  depositPct,
  onClosed,
  professionals,
  professionalId,
}: {
  date: string;
  /** Dia que a pessoa está olhando: o passo "Quando?" não pula para outro. */
  keepDay?: boolean;
  /** null enquanto as opções chegam (a folha do "Novo" do nav busca na hora de abrir). */
  clients: PickerOption[] | null;
  services: ServiceOption[] | null;
  /** Salão com 2+: o que cada profissional faz, com o preço e o tempo dela. */
  servicesByPro?: Record<string, ServiceOption[]>;
  /** Aberta pelo "Novo" do nav: sem botão próprio, e cada valor novo abre a folha. */
  openKey?: number;
  /** Horário já escolhido (toque num vazio da linha do dia). */
  time?: string;
  /** false = o horário é só sugestão (botão Agendar): o passo "Quando?" aparece com ele marcado. */
  timeTapped?: boolean;
  /** Cliente já escolhida (deslizar a linha em Clientes). */
  clientId?: string;
  /** Serviços já escolhidos (toque num horário em Vagas). */
  serviceIds?: string[];
  /** Evento de fora (iPhone/Google) que vira este atendimento: sai da agenda quando salvar. */
  fromBlockId?: string;
  /** Aviso da lista de espera: vai no envio e a entrada sai da fila ao agendar. */
  waitlistEntryId?: string;
  /** Expediente da semana (0 = domingo); com ele a folha avisa quando o horário cai fora (pode agendar mesmo assim). */
  week?: Day[] | null;
  /** Sinal sugerido (% do total), de Ajustes > Pagamentos. */
  depositPct?: number;
  /** Avisa quando a folha fecha, para a agenda tirar o bloco provisório. */
  onClosed?: () => void;
  /** 2+ profissionais ativas: escolha de quem atende. Vazio/ausente: nada muda na folha. */
  professionals?: ProfessionalOption[];
  /** Profissional já marcada (a do filtro da agenda ou a do login). */
  professionalId?: string;
}) {
  const side = useSheetSide();
  const [open, setOpen] = useState(false);
  /** null = formulário; senão, a Bolha trabalhando ou o resultado por cima de tudo. */
  const [booking, setBooking] = useState<Booking | null>(null);
  const [fieldErr, setFieldErr] = useState<{ code: ErrorCode; field?: string; reservedId?: string } | null>(null);
  /** Troca a cada agendamento salvo, para a próxima folha começar vazia. */
  const [formKey, setFormKey] = useState(0);
  const glass = useGlass();
  const agendar = useRef<AgendarRef>(null);
  /** O botão de vidro já carregou. */
  const [glassReady, setGlassReady] = useState(false);
  /** Este agendamento começou pelo botão de vidro (vale até o fim dele). */
  const [glassRun, setGlassRun] = useState(false);
  const [footer, setFooter] = useState({ ready: false, disabled: true });
  const [resetKey, setResetKey] = useState(0);
  const runId = useRef(0);
  const lastData = useRef<FormData | null>(null);
  /** Serviços recarregados depois de criar o primeiro aqui mesmo (a lista que veio estava vazia). */
  const [fresh, setFresh] = useState<ServiceOption[] | null>(null);
  const [freshByPro, setFreshByPro] = useState<Record<string, ServiceOption[]>>();
  /** Formulário de "Criar serviço" aberto dentro da folha, no lugar do aviso. */
  const [creating, setCreating] = useState(false);
  const [serviceKey, setServiceKey] = useState(0);
  const [reloading, setReloading] = useState(false);
  /** "Nova cliente" aberta por cima do agendar; ao salvar, a lista é recarregada e a cliente já vem escolhida. */
  const [newClient, setNewClient] = useState(false);
  const [freshClients, setFreshClients] = useState<PickerOption[] | null>(null);
  const [pickedClient, setPickedClient] = useState<string | null>(null);
  const [prevKey, setPrevKey] = useState(openKey);
  if (openKey !== prevKey) {
    setPrevKey(openKey);
    setOpen(true);
    setBooking(null);
    setFresh(null);
    setFreshByPro(undefined);
    setCreating(false);
    setNewClient(false);
    setFreshClients(null);
    setPickedClient(null);
  }
  const services = fresh && fresh.length > 0 ? fresh : servicesProp;
  const clients = freshClients ?? clientsProp;
  const clientId = pickedClient ?? clientIdProp;
  const loading = clients === null || services === null;
  const missing = !loading && (clients.length === 0 || services.length === 0);
  const noServices = !loading && services.length === 0;
  const noClients = !loading && clients.length === 0;

  /** Cliente cadastrada aqui: busca a lista de novo e já deixa a cliente escolhida (pula o "Para quem?"). */
  async function clientCreated(id: string) {
    const res = await orOffline(loadBookingOptions());
    if (!res.ok) {
      notify.error(res.code, () => void clientCreated(id));
      return;
    }
    setFreshClients(res.data.clients);
    setPickedClient(id);
  }

  /** Serviço criado aqui: busca a lista de novo e, se já dá para agendar, a folha vira o agendar. */
  async function reloadServices() {
    setReloading(true);
    const res = await orOffline(loadBookingOptions());
    setReloading(false);
    if (!res.ok) {
      notify.error(res.code, () => void reloadServices());
      return;
    }
    setFresh(res.data.services);
    setFreshByPro(res.data.servicesByPro);
    setCreating(false);
    if (res.data.services.length === 0)
      notify.info("Serviço fora do agendar", 'Ligue "Disponível para agendar" no serviço para escolher aqui.');
  }
  // O botão Agendar fica fora do <form> (no rodapé fixo) e aponta para ele pelo id
  const formDomId = useId();
  const working = booking !== null && booking.result === null;
  const formId = `${openKey ?? ""}-${formKey}-${date}-${time ?? ""}-${clientId ?? ""}-${serviceIds?.join(",") ?? ""}-${fromBlockId ?? ""}-${professionalId ?? ""}-${waitlistEntryId ?? ""}`;
  const closedRef = useRef(onClosed);
  useEffect(() => {
    closedRef.current = onClosed;
  });
  useEffect(() => {
    if (!open) closedRef.current?.();
  }, [open]);

  /** Volta para o formulário preenchido; o botão de vidro recomeça. */
  function backToForm() {
    setBooking(null);
    setResetKey((k) => k + 1);
  }

  function start(fd: FormData) {
    const withGlass = glassReady && !!agendar.current;
    setGlassRun(withGlass);
    if (!withGlass) return void book(fd).then(land);
    // A Bolha entra antes do toque no botão: ele já está no lugar de onde a onda vai sair
    flushSync(() => setBooking(begin(fd)));
    agendar.current?.start(fd);
  }

  function begin(fd: FormData): Booking {
    const client = clients?.find((c) => c.id === fd.get("clientId"))?.label ?? "";
    const service = fd
      .getAll("serviceIds")
      .map((id) => services?.find((s) => s.id === id)?.label)
      .filter(Boolean)
      .join(" + ");
    return {
      steps: ["run", "wait", "wait"],
      slow: false,
      result: null,
      who: `${client} · ${formatDayTitle(String(fd.get("date")))} às ${fd.get("time")}`,
      service,
    };
  }

  /** Mostra o resultado salvo na Bolha. */
  function land(result: Booking["result"]) {
    if (!result || result.kind === "error") return;
    setBooking((b) => (b ? { ...b, steps: ["done", "done", result.kind === "ok" ? "done" : "warn"], result } : b));
  }

  /** Agenda e devolve o resultado salvo para quem chamou mostrar; erro já aparece aqui; null = nada a mostrar. */
  async function book(fd: FormData): Promise<Booking["result"]> {
    const id = ++runId.current;
    const alive = () => runId.current === id;
    const patch = (fn: (b: Booking) => Booking) => alive() && setBooking((b) => (b ? fn(b) : b));
    const steps = (s: Step[]) => patch((b) => ({ ...b, steps: s }));
    lastData.current = fd;
    setFieldErr(null);
    const client = clients?.find((c) => c.id === fd.get("clientId"))?.label ?? "";
    setBooking(begin(fd));
    const started = Date.now();
    const slow = setTimeout(() => patch((b) => ({ ...b, slow: true })), SLOW_MS);
    const res = await settle(createAppointment(null, fd), GIVE_UP_MS);
    await sleep(MIN_MS - (Date.now() - started));
    clearTimeout(slow);
    if (!alive()) return null;

    const r = typeof res === "string" ? null : res.v;
    if (!r || !r.ok) {
      if (r?.code === "VALIDATION") {
        setFieldErr({ code: r.code, field: r.field });
        backToForm();
        return null;
      }
      // Horário preso por uma reserva: volta ao Quando? e a tela pergunta se mantém ou cancela a reserva
      if (r?.code === "SLOT_RESERVED" && r.reservedId) {
        setFieldErr({ code: r.code, field: "time", reservedId: r.reservedId });
        backToForm();
        return null;
      }
      // A reserva foi paga enquanto a dona decidia: o horário continua com a cliente, escolhe outro
      if (r?.code === "RESERVATION_PAID") {
        notify.error(r.code);
        setFieldErr({ code: r.code, field: "time" });
        backToForm();
        return null;
      }
      const code = r ? r.code : res === "timeout" ? "TIMEOUT" : "NETWORK";
      const result: Booking["result"] = { kind: "error", code };
      steps(["fail", "wait", "wait"]);
      patch((b) => ({ ...b, result }));
      return result;
    }

    const created = r.data;
    warnSync(created.sync);
    // Pacote vendido junto: a sessão é a 1ª dele, então o aviso é o do pagamento (e o do link)
    const salePlan = parsePackageSale(fd.get("packageSale"));
    const pkgToast = packageToast(
      salePlan === "invalid" ? null : salePlan,
      created.packageLink,
      String(client).trim().split(/\s+/)[0] || "o cliente",
    );
    if (pkgToast) notify[pkgToast.kind](pkgToast.title, pkgToast.description);
    else if (created.session)
      notify.success(
        `Usou 1 sessão do pacote ${created.session.name}. Restam ${created.session.left} de ${created.session.total}`,
      );
    if (created.credit > 0) notify.success(`Usou ${formatBRL(created.credit)} do crédito do cliente`);
    if (created.promotion)
      notify.success(
        `Promoção ${created.promotion.name ?? ""} aplicada: −${formatBRL(created.promotion.offCents)}`.replace(
          "  ",
          " ",
        ),
        created.promotion.maxClients !== null
          ? `${created.promotion.used} de ${created.promotion.maxClients} clientes já usaram.`
          : undefined,
      );
    steps(["done", "wait", "wait"]);
    await sleep(200);
    steps(["done", "done", "run"]);
    // Mensagem de agendamento já saiu: o WhatsApp está de pé, não precisa consultar
    const wa = created.message === "sent" ? null : await settle(whatsappStatus(), 8000);
    const reminder = !wa
      ? "ok"
      : typeof wa === "string" || !wa.v.ok
        ? "unavailable"
        : wa.v.data.state === "open"
          ? created.message === "failed"
            ? "unavailable"
            : "ok"
          : "off";
    if (!alive()) return null;
    return reminder === "ok" ? { kind: "ok", id: created.id } : { kind: "warn", id: created.id, reason: reminder };
  }

  function finish(id: string) {
    runId.current++;
    setOpen(false);
    setBooking(null);
    setFormKey((k) => k + 1);
    flash(id);
  }

  function retry() {
    if (lastData.current) start(lastData.current);
  }
  function pickAnother() {
    backToForm();
    setFieldErr({ code: "SLOT_TAKEN", field: "time" });
  }
  /** Toque no botão de vidro depois do resultado. */
  function next() {
    const r = booking?.result;
    if (!r) return;
    if (r.kind !== "error") return finish(r.id);
    return r.code === "SLOT_TAKEN" ? pickAnother() : retry();
  }

  const done = booking?.result?.kind === "ok" ? booking.result.id : null;
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => finish(done), glassRun ? DONE_GLASS_MS : DONE_MS);
    return () => clearTimeout(t);
  }, [done, glassRun]);

  return (
    <Drawer.Root
      direction={side}
      repositionInputs={false}
      open={open}
      dismissible={!working}
      onOpenChange={(next) => {
        // Enquanto salva, arrastar para baixo não pode largar o pedido no meio
        if (!next && working) return;
        if (!next && booking?.result && booking.result.kind !== "error") return finish(booking.result.id);
        runId.current++;
        setOpen(next);
        setBooking(null);
      }}
    >
      {openKey === undefined ? (
        <Botao
          como={Drawer.Trigger}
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
      ) : null}
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          className={
            booking
              ? `booking-ov fixed inset-0 z-50 outline-none ${glassRun ? "flex flex-col" : "overflow-y-auto"}`
              : sheetClass(
                  side,
                  // altura fixa: a folha não pula de tamanho a cada passo
                  "fixed inset-x-0 bottom-0 mx-auto h-[min(88dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl outline-none",
                  // no desktop o painel ganha a coluna do resumo
                  "sheet z-50 flex flex-col md:w-[min(720px,100vw)]!",
                )
          }
        >
          {booking ? null : <SidePanelClose />}
          {/* Passos curtos, uma pergunta por vez; o botão de cada passo fica fixo no rodapé, sempre à vista */}
          <div hidden={booking !== null} className="flex min-h-0 flex-1 flex-col">
            <Drawer.Title className="sr-only">Novo agendamento</Drawer.Title>
            <Drawer.Description className="sr-only">
              {missing
                ? "Cadastre ao menos um cliente (em Clientes) e um serviço (em Serviços)."
                : "Para quem, qual serviço, quando e conferir."}
            </Drawer.Description>
            {loading ? (
              <div className="px-5 pt-6 pb-[max(env(safe-area-inset-bottom),20px)] md:px-0">
                <LoadingRegion label="Carregando clientes e serviços">
                  <div className="grid gap-3">
                    <Skeleton className="h-8 w-40 rounded-xl" />
                    <Skeleton className="h-12 w-full rounded-2xl" />
                    <Skeleton className="h-13 w-full rounded-2xl" />
                    <Skeleton className="h-13 w-full rounded-2xl" />
                  </div>
                </LoadingRegion>
              </div>
            ) : missing && creating && noServices ? (
              // Cria o serviço aqui mesmo, sem sair do agendar; ao salvar volta para o agendar já com ele
              <div className={`${SHEET_SCROLL} pt-6`}>
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm font-bold text-primary"
                >
                  <span aria-hidden="true">‹</span>
                  Voltar
                </button>
                <p className="text-xl font-bold">Novo serviço</p>
                <p className="pb-4 pt-1 text-sm font-semibold text-muted">
                  Preencha nome, duração e preço. Depois é só escolher no agendar.
                </p>
                {reloading ? (
                  <LoadingRegion label="Atualizando serviços">
                    <div className="grid gap-3">
                      <Skeleton className="h-12 w-full rounded-2xl" />
                      <Skeleton className="h-13 w-full rounded-2xl" />
                    </div>
                  </LoadingRegion>
                ) : (
                  <ServiceForm
                    key={serviceKey}
                    services={[]}
                    onSaved={() => void reloadServices()}
                    onDuplicate={() => undefined}
                    onDelete={() => undefined}
                  />
                )}
              </div>
            ) : missing ? (
              <div className="px-5 pt-6 pb-[max(env(safe-area-inset-bottom),20px)] md:px-0">
                <p className="text-xl font-bold">Novo agendamento</p>
                <p className="pt-1 text-sm font-semibold text-muted">
                  {noServices && noClients
                    ? "Para agendar, cadastre ao menos um serviço e um cliente (em Clientes)."
                    : noServices
                      ? "Para agendar, cadastre ao menos um serviço."
                      : "Cadastre ao menos um cliente (em Clientes)."}
                </p>
                {noClients ? (
                  <Botao
                    type="button"
                    onClick={() => setNewClient(true)}
                    className="btn-tint mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-base font-bold"
                  >
                    <Icon name="plus" size={18} />
                    Novo cliente
                  </Botao>
                ) : null}
                {noServices ? (
                  <Botao
                    type="button"
                    onClick={() => {
                      setServiceKey((k) => k + 1);
                      setCreating(true);
                    }}
                    className="btn-tint mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-base font-bold"
                  >
                    <Icon name="plus" size={18} />
                    Criar serviço
                  </Botao>
                ) : null}
              </div>
            ) : (
              // Fica montado por trás da Bolha: se der erro, a folha volta preenchida
              <BookingSteps
                key={formId}
                formDomId={formDomId}
                clients={clients}
                services={services}
                servicesByPro={freshByPro ?? byProProp}
                date={date}
                keepDay={keepDay}
                time={time}
                timeTapped={timeTapped}
                clientId={clientId}
                serviceIds={serviceIds}
                fromBlockId={fromBlockId}
                waitlistEntryId={waitlistEntryId}
                onNewClient={() => setNewClient(true)}
                week={week}
                depositPct={depositPct ?? DEFAULT_POLICY.depositPct}
                professionals={professionals}
                professionalId={professionalId}
                working={working}
                fieldErr={fieldErr}
                onSubmit={start}
                ownSubmit={!glassReady}
                onFooter={setFooter}
              />
            )}
          </div>
          {/* Cadastro de cliente por cima do agendar: ao salvar, a cliente já vem escolhida */}
          {!loading ? (
            <NewClientSheet
              nested
              trigger={false}
              open={newClient}
              onOpenChange={setNewClient}
              onCreated={(id) => void clientCreated(id)}
            />
          ) : null}
          {booking ? (
            <BookingOverlay
              booking={booking}
              onDone={finish}
              glass={glassRun}
              onRetry={retry}
              onPickAnother={pickAnother}
              onClose={() => {
                runId.current++;
                setOpen(false);
                setBooking(null);
              }}
            />
          ) : null}
          {/* O mesmo botão no formulário e na Bolha: ele não sai de baixo do dedo */}
          {glass && !loading && !missing ? (
            <div
              hidden={booking ? !glassRun : !footer.ready || !glassReady}
              className={`shrink-0 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),20px)] ${booking ? "" : "border-t border-line md:px-0 md:pb-0"}`}
            >
              <Reserva fallback={null}>
                <AgendarGlass
                  ref={agendar}
                  result={booking?.result ?? null}
                  disabled={!booking && footer.disabled}
                  resetKey={resetKey}
                  onAsk={() => (document.getElementById(formDomId) as HTMLFormElement | null)?.requestSubmit()}
                  run={book}
                  onLand={land}
                  onNext={next}
                  onReady={setGlassReady}
                />
              </Reserva>
            </div>
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
