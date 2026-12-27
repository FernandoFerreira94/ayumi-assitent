"use client";

import { useState, useTransition } from "react";
import { CampoDia } from "@/components/ui/CampoDia";
import { CampoHora } from "@/components/ui/CampoHora";
import { Botao } from "@/components/ui/Botao";
import { Drawer } from "@/components/ui/Gaveta";
import { Gatilho } from "@/components/ui/Gatilho";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import { SelectBusca } from "@/components/ui/SelectBusca";
import { useGlass } from "@/features/glass/useGlass";
import type { PickerOption } from "@/components/ui/LetterPicker";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { timeOptions } from "@/lib/time-grid";
import type { Day } from "@/features/hours/slots";
import { editAppointmentAction, loadBookingOptions } from "./actions";
import { notifyLinkCleared } from "@/features/payments/link-cleared";
import { pauseOverlap, pauseWarning } from "./agenda-grid";
import { hhmm } from "./timeline";
import type { ServiceOption } from "./options";
import { PauseConfirm } from "./PauseConfirm";
import { warnSync } from "./sync-warning";
import { NotifyAsk } from "./NotifyAsk";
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
  date,
  start,
  minutes,
  nested,
  triggerClassName,
  noPhone = false,
  onSaved,
}: {
  id: string;
  clientName: string;
  serviceId: string;
  serviceName: string;
  /** Dia atual do atendimento (AAAA-MM-DD) e horário (HH:MM), para começar preenchido. */
  date: string;
  start: string;
  /** Duração atual (todos os serviços), para avisar se o novo horário pega a pausa. */
  minutes?: number;
  nested: boolean;
  triggerClassName: string;
  /** Cliente sem telefone: não há aviso no WhatsApp para ligar */
  noPhone?: boolean;
  /** Chamado quando salva */
  onSaved?: () => void;
}) {
  const side = useSheetSide();
  const glass = useGlass();
  // Em vidro o dia abre um calendário: dentro de um <label>, tocar nele reabriria o campo
  const Rotulo = glass ? "div" : "label";
  const [open, setOpen] = useState(false);
  const [services, setServices] = useState<(PickerOption & Partial<ServiceOption>)[] | null>(null);
  const [week, setWeek] = useState<Day[] | null>(null);
  const [pick, setPick] = useState({ date, time: start, serviceId: "" });
  const [pauseOk, setPauseOk] = useState<string | null>(null);
  const [askPause, setAskPause] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, startTransition] = useTransition();
  /** Mudou o dia/horário de quem tem WhatsApp: antes de salvar, pergunta se avisa a cliente (nada marcado) */
  const [askNotify, setAskNotify] = useState(false);
  /** Reserva que prende o horário escolhido, com o pedido para repetir se a dona cancelar. */
  const [reserved, setReserved] = useState<{ id: string; form: FormData; notifyClient: boolean } | null>(null);
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  /** Mais de um serviço: a primeira opção mantém todos; escolher outra deixa só aquele. */
  const multi = serviceName.includes(" + ");

  // Mesma regra do servidor: manter o serviço mantém a duração; trocar usa a do serviço escolhido
  const keep = !pick.serviceId || pick.serviceId === "keep" || (!multi && pick.serviceId === serviceId);
  const length = keep ? (minutes ?? 0) : (services?.find((s) => s.id === pick.serviceId)?.durationMin ?? 0);
  const pause = pauseOverlap({ date: pick.date, time: pick.time, minutes: length, week });
  const pickKey = `${pick.date}|${pick.time}|${length}`;
  const asking = askPause && pause !== null && pauseOk !== pickKey;
  const formId = `editar-${id}`;
  const first = clientName.split(/\s+/)[0];
  // Só pergunta quando há o que avisar: horário mudou, ainda vai acontecer e a cliente tem WhatsApp
  const moved = pick.date !== date || pick.time !== start;
  const canTell = !noPhone && moved && isFuture(pick.date, pick.time);

  function onOpenChange(next: boolean) {
    setOpen(next);
    setError(null);
    setAskPause(false);
    if (next) setPick({ date, time: start, serviceId: "" });
    setAskNotify(false);
    // Serviços só ao abrir: a linha do dia não carrega a lista para cada card
    if (next && !services)
      void loadBookingOptions().then((r) => {
        setServices(r.ok ? r.data.services : [{ id: serviceId, label: serviceName }]);
        if (r.ok) setWeek(r.data.week ?? null);
      });
  }

  function submit(form: FormData, notifyClient = false, replace?: { reservedId: string; notifyClient: boolean }) {
    setError(null);
    setAskNotify(false);
    setReserved(null);
    startTransition(async () => {
      const res = await editAppointmentAction({
        id,
        serviceId: form.get("serviceId") === "keep" ? serviceId : String(form.get("serviceId")),
        single: multi && form.get("serviceId") !== "keep",
        date: String(form.get("date")),
        time: String(form.get("time")),
        notify: notifyClient && canTell,
        replace,
      }).catch(() => null);
      if (!res?.ok) {
        // Horário preso só por uma reserva: pergunta se mantém ou cancela e repete com `replace`
        if (res && res.code === "SLOT_RESERVED" && res.reservedId) {
          setReserved({ id: res.reservedId, form, notifyClient });
          return;
        }
        setError(res && !res.ok ? res.code : "NETWORK");
        return;
      }
      warnSync(res.data.sync);
      notify.success("Agendamento atualizado");
      if (res.data.linkCleared) notifyLinkCleared();
      showRescheduleNotice(res.data.notice, clientName);
      setOpen(false);
      onSaved?.();
    });
  }

  function save(notifyClient: boolean) {
    const form = document.getElementById(formId);
    if (form instanceof HTMLFormElement) submit(new FormData(form), notifyClient);
  }

  return (
    <Root direction={side} open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Gatilho className={triggerClassName}>
        <Icon name="reschedule" size={18} />
        Remarcar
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
          <div className={SHEET_SCROLL}>
            <Drawer.Title className="pb-1 text-xl font-bold">Editar {clientName.split(/\s+/)[0]}</Drawer.Title>
            <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
              {noPhone
                ? "Ele não tem WhatsApp: avise do novo horário por onde vocês conversam."
                : "Mudou o horário? Ao salvar, você escolhe se avisa o cliente no WhatsApp."}
            </Drawer.Description>
            <form
              id={formId}
              onSubmit={(e) => {
                e.preventDefault();
                if (pause && pauseOk !== pickKey) return setAskPause(true);
                if (canTell) return setAskNotify(true);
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
                    if (canTell) return setAskNotify(true);
                    const form = document.getElementById(formId);
                    if (form instanceof HTMLFormElement) submit(new FormData(form));
                  }}
                />
              ) : askNotify && canTell ? (
                <NotifyAsk
                  title={`Avisar ${first} do novo horário?`}
                  text="Ele recebe a mensagem no WhatsApp e confirma o horário novo."
                  confirmLabel="Salvar"
                  busy={pending}
                  onConfirm={save}
                  onBack={() => setAskNotify(false)}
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
