"use client";

import { useCallback, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CampoDia } from "@/components/ui/CampoDia";
import { CampoHora } from "@/components/ui/CampoHora";
import { Botao } from "@/components/ui/Botao";
import { Drawer } from "@/components/ui/Gaveta";
import { Conferencia } from "@/components/ui/Conferencia";
import { Gatilho } from "@/components/ui/Gatilho";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import { SelectBusca } from "@/components/ui/SelectBusca";
import { useGlass } from "@/features/glass/useGlass";
import type { PickerOption } from "@/components/ui/LetterPicker";
import { conferirEdicao } from "@/features/conferencia/actions";
import { avisosDoExpediente, conferenciaDaMudanca, semMensagens, type Mudanca } from "@/features/conferencia/texto";
import { useConferencia } from "@/features/conferencia/useConferencia";
import type { Day } from "@/features/hours/slots";
import type { ProfessionalOption } from "@/features/team/agenda-scope";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { timeOptions } from "@/lib/time-grid";
import { useDevolverFoco } from "@/lib/use-devolver-foco";
import { editAppointmentAction, loadBookingOptions } from "./actions";
import { notifyLinkCleared } from "@/features/payments/link-cleared";
import { pauseOverlap, pauseWarning } from "./agenda-grid";
import { hhmm } from "./timeline";
import type { ServiceOption } from "./options";
import { PauseConfirm } from "./PauseConfirm";
import { warnSync } from "./sync-warning";
import { ReservedAsk } from "./ReservedAsk";
import { toInstant } from "@/lib/dates";
import { showRescheduleNotice } from "./reschedule-notice";

const input = "min-h-13 w-full rounded-2xl border px-4 text-base font-semibold";
/** Dia e horário na mesma linha: altura fixa (o select do iOS ignora min-height) e texto centrado na vertical. */
const pair = "h-13 w-full min-w-0 rounded-2xl border px-3 py-3 text-base font-semibold";

/** O horário ainda vai acontecer (só então há o que avisar à cliente). */
const isFuture = (date: string, time: string) => toInstant(date, time).getTime() > Date.now();

/** Folha para reagendar (dia/horário) ou trocar o serviço do atendimento, sem sair da agenda. */
export function EditAppointmentSheet({
  id,
  clientName,
  serviceId,
  serviceName,
  price,
  professionalId,
  date,
  start,
  minutes,
  nested,
  triggerClassName,
  noPhone = false,
  optedOut = false,
  onSaved,
  onOpenChange: tellOpen,
  label = "Remarcar",
}: {
  id: string;
  clientName: string;
  serviceId: string;
  serviceName: string;
  /** Valor atual já formatado, para o resumo. Sem = o resumo não mostra o valor. */
  price?: string;
  /** Quem atende: nome no resumo e expediente dos avisos, só em conta com equipe */
  professionalId?: string | null;
  /** Dia atual do atendimento (AAAA-MM-DD) e horário (HH:MM), para começar preenchido. */
  date: string;
  start: string;
  /** Duração atual (todos os serviços), para avisar se o novo horário pega a pausa. */
  minutes?: number;
  nested: boolean;
  triggerClassName: string;
  /** Cliente sem telefone: não há aviso no WhatsApp para ligar */
  noPhone?: boolean;
  /** Respondeu SAIR: nada a avisar */
  optedOut?: boolean;
  /** Chamado quando salva */
  onSaved?: () => void;
  /** Chamado em toda abertura e fechamento, salvar incluso */
  onOpenChange?: (open: boolean) => void;
  /** Nome do botão que abre */
  label?: string;
}) {
  const side = useSheetSide();
  const glass = useGlass();
  // Em vidro o dia abre um calendário: dentro de um <label>, tocar nele reabriria o campo
  const Rotulo = glass ? "div" : "label";
  const [open, setOpenState] = useState(false);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    tellOpen?.(next);
  };
  const [services, setServices] = useState<(PickerOption & Partial<ServiceOption>)[] | null>(null);
  const [week, setWeek] = useState<Day[] | null>(null);
  const [pick, setPick] = useState({ date, time: start, serviceId: "" });
  const [pauseOk, setPauseOk] = useState<string | null>(null);
  const [askPause, setAskPause] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, startTransition] = useTransition();
  /** O horário que a folha mostrou ao abrir: o resumo e o servidor conferem contra ele, não contra props novas */
  const [seen, setSeen] = useState({ date, time: start });
  /** Mudou o dia/horário: antes de salvar, o resumo com o antes e o depois */
  const [conferindo, setConferindo] = useState<{
    form: FormData;
    mudanca: Mudanca;
    /** Perguntar ao servidor se o aviso sai sozinho: só quando a caixa apareceria */
    ler: { date: string; time: string } | null;
  } | null>(null);
  /** Vazia com menos de 2 ativos e para quem só vê a própria agenda */
  const [pros, setPros] = useState<ProfessionalOption[]>([]);
  const router = useRouter();
  /** Reserva que prende o horário escolhido, com o pedido para repetir se a dona cancelar. */
  const [reserved, setReserved] = useState<{ id: string; form: FormData; notifyClient: boolean } | null>(null);
  // Só volta com a conferência e a pergunta da reserva fechadas e o "Salvar" de novo habilitado
  const foco = useDevolverFoco(!!conferindo || !!reserved || pending);
  const alvo = conferindo?.ler;
  const ler = useCallback(() => conferirEdicao(id, alvo!.date, alvo!.time), [id, alvo]);
  const conferencia = useConferencia(alvo ? ler : null);
  const resumo = conferindo
    ? conferenciaDaMudanca({ ...conferindo.mudanca, ...(conferencia.dados ?? {}), optedOut: optedOut || conferencia.dados?.optedOut })
    : null;
  const estado = alvo ? conferencia.estado : "ready";
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  /** Mais de um serviço: a primeira opção mantém todos; escolher outra deixa só aquele. */
  const multi = serviceName.includes(" + ");

  // Mesma regra do servidor: manter o serviço mantém a duração; trocar usa a do serviço escolhido
  const keep = !pick.serviceId || pick.serviceId === "keep" || (!multi && pick.serviceId === serviceId);
  const length = keep ? (minutes ?? 0) : (services?.find((s) => s.id === pick.serviceId)?.durationMin ?? 0);
  const pro = pros.find((p) => p.id === professionalId);
  // Em equipe, sem saber quem atende, não há expediente a afirmar (o carregado é o de outra pessoa)
  const proWeek = pro?.week ?? (pros.length ? null : week);
  const pause = pauseOverlap({ date: pick.date, time: pick.time, minutes: length, week: proWeek });
  const pickKey = `${pick.date}|${pick.time}|${length}`;
  const asking = askPause && pause !== null && pauseOk !== pickKey;
  const formId = `editar-${id}`;
  const first = clientName.split(/\s+/)[0];
  const moved = pick.date !== seen.date || pick.time !== seen.time;

  function conferir(form: FormData) {
    const service = keep ? undefined : services?.find((s) => s.id === pick.serviceId)?.label;
    foco.guardar();
    // Só há o que avisar se o horário novo ainda vai acontecer, há WhatsApp e sem SAIR
    const podeAvisar = !noPhone && !optedOut && isFuture(pick.date, pick.time);
    setConferindo({
      form,
      ler: podeAvisar ? { date: pick.date, time: pick.time } : null,
      mudanca: {
        cliente: clientName,
        servico: service ?? serviceName,
        servicoAntes: service ? serviceName : undefined,
        // Serviço trocado: o preço novo só é calculado ao salvar
        preco: service ? undefined : price,
        de: { ...seen, professional: pro?.label },
        para: { ...pick, professional: pro?.label },
        ...avisosDoExpediente(pick, length, proWeek),
        podeAvisar,
        semTelefone: noPhone,
      },
    });
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    setError(null);
    setAskPause(false);
    if (next) {
      setPick({ date, time: start, serviceId: "" });
      setSeen({ date, time: start });
    }
    setConferindo(null);
    // Serviços só ao abrir: a linha do dia não carrega a lista para cada card
    if (next && !services)
      void loadBookingOptions().then((r) => {
        setServices(r.ok ? r.data.services : [{ id: serviceId, label: serviceName }]);
        if (r.ok) {
          setWeek(r.data.week ?? null);
          setPros(r.data.professionals ?? []);
        }
      });
  }

  function submit(form: FormData, notifyClient = false, replace?: { reservedId: string; notifyClient: boolean }) {
    setError(null);
    setReserved(null);
    startTransition(async () => {
      const res = await editAppointmentAction({
        id,
        serviceId: form.get("serviceId") === "keep" ? serviceId : String(form.get("serviceId")),
        single: multi && form.get("serviceId") !== "keep",
        date: String(form.get("date")),
        time: String(form.get("time")),
        notify: notifyClient,
        seenStart: toInstant(seen.date, seen.time).toISOString(),
        replace,
      }).catch(() => null);
      // Fica aberta (ocupada) até a resposta; erro e reserva aparecem na folha de baixo
      if (conferindo && !res?.ok && res?.code !== "CHANGED") foco.devolver();
      setConferindo(null);
      if (!res?.ok) {
        // O horário saiu do lugar com a folha aberta: o que está na tela já não vale
        if (res?.code === "CHANGED") {
          notify.error(res.code);
          setOpen(false);
          router.refresh();
          return;
        }
        // Horário preso só por uma reserva: pergunta se mantém ou cancela e repete com `replace`
        if (res && res.code === "SLOT_RESERVED" && res.reservedId) {
          setReserved({ id: res.reservedId, form, notifyClient });
          return;
        }
        setError(res && !res.ok ? res.code : "NETWORK");
        return;
      }
      foco.esquecer();
      warnSync(res.data.sync);
      notify.success("Agendamento atualizado");
      if (res.data.linkCleared) notifyLinkCleared();
      showRescheduleNotice(res.data.notice, clientName);
      setOpen(false);
      onSaved?.();
    });
  }

  return (
    <Root direction={side} open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Gatilho className={triggerClassName}>
        <Icon name="reschedule" size={18} />
        {label}
      </Gatilho>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content className={sheetClass(side, "fixed inset-x-0 bottom-0 mx-auto max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none", "sheet z-50 flex flex-col")}>
          <SidePanelClose />
          <ReservedAsk
            nested
            reservedId={reserved?.id ?? ""}
            open={!!reserved}
            onKeep={() => setReserved(null)}
            onReplace={(replaceNotify) =>
              reserved && submit(reserved.form, reserved.notifyClient, { reservedId: reserved.id, notifyClient: replaceNotify })
            }
          />
          {/* Fora do <form>: o resumo não pode enviar o formulário */}
          <Conferencia
            nested
            open={!!conferindo}
            titulo={resumo?.titulo ?? ""}
            estado={estado}
            erro={conferencia.erro}
            onRetry={conferencia.recarregar}
            linhas={resumo?.linhas}
            efeitos={resumo?.efeitos ?? []}
            caixa={resumo?.caixa}
            confirmar="Remarcar"
            ocupado={pending}
            ocupadoLabel="Remarcando…"
            onConfirm={(avisar) => conferindo && submit(conferindo.form, avisar)}
            onBack={() => {
              foco.devolver();
              setConferindo(null);
            }}
          />
          <div className={SHEET_SCROLL}>
            <Drawer.Title className="pb-1 text-xl font-bold">Editar {clientName.split(/\s+/)[0]}</Drawer.Title>
            <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
              {noPhone
                ? "Ele não tem WhatsApp: avise do novo horário por onde vocês conversam."
                : optedOut
                  ? semMensagens(clientName)
                : "Mudou o horário? Ao salvar, você escolhe se avisa o cliente no WhatsApp."}
            </Drawer.Description>
            <form
              id={formId}
              onSubmit={(e) => {
                e.preventDefault();
                // Horário novo: a pausa entra como linha do resumo, sem pergunta à parte
                if (moved) return conferir(new FormData(e.currentTarget));
                if (pause && pauseOk !== pickKey) return setAskPause(true);
                submit(new FormData(e.currentTarget));
              }}
              className="grid gap-3"
            >
              {glass && services ? (
                <SelectBusca
                  name="serviceId"
                  label="Serviço"
                  defaultId={multi ? "keep" : serviceId}
                  options={multi ? [{ id: "keep", label: serviceName }, ...services] : services}
                  onChange={(id) => setPick((p) => ({ ...p, serviceId: id }))}
                />
              ) : (
              <label className="grid gap-1 text-sm font-bold">
                Serviço
                {services ? (
                  <select
                    name="serviceId"
                    required
                    defaultValue={multi ? "keep" : serviceId}
                    className={input}
                    onChange={(e) => setPick((p) => ({ ...p, serviceId: e.target.value }))}
                  >
                    {multi ? <option value="keep">{serviceName}</option> : null}
                    {services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                        {s.hint ? ` · ${s.hint}` : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="skel h-13 rounded-2xl" aria-label="Carregando serviços" />
                )}
              </label>
              )}
              {/* Em vidro os rótulos ficam numa linha, os campos na outra e o calendário abre embaixo, na largura toda */}
              <div className={`grid grid-cols-[minmax(0,1fr)_7.5rem] ${glass ? "gap-x-3 gap-y-1" : "gap-3"}`}>
                <Rotulo className={glass ? "contents text-sm font-bold" : "grid min-w-0 gap-1 text-sm font-bold"}>
                  <span className="order-1">Dia</span>
                  <CampoDia
                    ariaLabel="Dia"
                    name="date"
                    required
                    value={pick.date}
                    className={`${pair} order-2`}
                    onChange={(d) => setPick((p) => ({ ...p, date: d }))}
                  />
                </Rotulo>
                <Rotulo className={glass ? "contents text-sm font-bold" : "grid min-w-0 gap-1 text-sm font-bold"}>
                  <span className="order-1">Horário</span>
                  <CampoHora
                    ariaLabel="Horário"
                    name="time"
                    required
                    id={`${formId}-hora`}
                    defaultValue={start}
                    opcoes={timeOptions({ include: start })}
                    className={`${pair} order-2`}
                    aria-invalid={error === "SLOT_TAKEN"}
                    aria-describedby={pause ? `${formId}-pausa` : undefined}
                    onChange={(time) => setPick((p) => ({ ...p, time }))}
                  />
                </Rotulo>
              </div>
              {pause && !asking ? (
                <p
                  id={`${formId}-pausa`}
                  role="status"
                  className="flex items-center gap-2 rounded-2xl bg-wait-bg px-4 py-3 text-sm font-semibold text-wait"
                >
                  <Icon name="alert" size={18} />
                  {pauseWarning(pause)}. Dá para salvar mesmo assim.
                </p>
              ) : null}
              {noPhone ? (
                <p role="note" className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold text-muted">
                  <b className="text-fg">Sem WhatsApp.</b> Avise {first} do novo horário por onde
                  vocês conversam.
                </p>
              ) : null}
              {error ? (
                <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
                  {messageFor(error)}
                </p>
              ) : null}
              {asking && pause ? (
                <PauseConfirm
                  pause={`${hhmm(pause.start)} às ${hhmm(pause.end)}`}
                  confirmLabel="Salvar mesmo assim"
                  onPickAnother={() => {
                    setAskPause(false);
                    document.getElementById(`${formId}-hora`)?.focus();
                  }}
                  onConfirm={() => {
                    setPauseOk(pickKey);
                    setAskPause(false);
                    const form = document.getElementById(formId);
                    if (form instanceof HTMLFormElement) submit(new FormData(form));
                  }}
                />
              ) : (
              <Botao
                type="submit"
                disabled={pending || !services}
                className="btn-tint mt-1 flex min-h-13 items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-70"
              >
                {pending ? <span className="spin" aria-hidden="true" /> : null}
                {pending ? "Salvando…" : "Salvar"}
              </Botao>
              )}
            </form>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}
