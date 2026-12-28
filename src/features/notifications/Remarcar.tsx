"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Botao } from "@/components/ui/Botao";
import { loadRescheduleOptions, rescheduleAppointment } from "@/features/appointments/actions";
import { warnSync } from "@/features/appointments/sync-warning";
import type { SlotOption } from "@/features/appointments/reschedule-options";
import type { AppointmentView } from "@/features/recent-actions/store";
import { toInstant } from "@/lib/dates";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";
import { isFuture, slotLabel } from "./dia";

export type Desfazer = () => Promise<ErrorCode | null>;

/** Muda o horário e devolve como voltar atrás (só sem aviso ao cliente: o que já foi dito não se desfaz). */
export async function moveTo(
  a: AppointmentView,
  to: { date: string; time: string },
  tell: boolean,
): Promise<{ ok: true; desfaz?: Desfazer } | { ok: false; code: ErrorCode }> {
  const res = await orOffline(
    rescheduleAppointment(a.id, to.date, to.time, a.minutes, tell, undefined, false, undefined, toInstant(a.date, a.start).toISOString()),
  );
  if (!res.ok) return { ok: false, code: res.code };
  warnSync(res.data.sync);
  if (tell) return { ok: true };
  const desfaz: Desfazer = async () => {
    const back = await orOffline(
      rescheduleAppointment(a.id, a.date, a.start, a.minutes, false, undefined, true, undefined, toInstant(to.date, to.time).toISOString()),
    );
    return back.ok ? null : back.code;
  };
  return { ok: true, desfaz };
}

/** Os horários livres dentro do card: escolher, avisar (ou não) e mudar. */
export function Remarcar({
  appointment: a,
  outroDia,
  onDone,
  onBack,
  onError,
}: {
  appointment: AppointmentView;
  /** A folha completa de remarcar, para um dia que não está nas sugestões */
  outroDia: ReactNode;
  onDone: (texto: string, desfaz?: Desfazer) => void;
  onBack: () => void;
  onError: (code: ErrorCode) => void;
}) {
  const [options, setOptions] = useState<SlotOption[] | null>(null);
  const [failed, setFailed] = useState<ErrorCode | null>(null);
  const [pick, setPick] = useState<SlotOption | null>(null);
  const [tell, setTell] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await orOffline(loadRescheduleOptions(a.id));
    if (res.ok) setOptions(res.data.options);
    setFailed(res.ok ? null : res.code);
  }, [a.id]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const canTell = a.hasPhone && !!pick && isFuture(pick.date, pick.time);
  const label = pick ? slotLabel(pick.date, pick.time, new Date()) : "";

  async function move() {
    if (!pick || busy) return;
    setBusy(true);
    const res = await moveTo(a, pick, canTell && tell);
    setBusy(false);
    if (!res.ok) return onError(res.code);
    onDone(`Remarcado para ${label}`, res.desfaz);
  }

  return (
    <div className="nt-pergunta">
      <b className="text-base">Qual horário?</b>
      {failed ? (
        <div role="alert" className="grid gap-2 text-sm font-semibold text-fail">
          {messageFor(failed)}
          <Botao type="button" onClick={() => void load()} className="btn-glass min-h-11 rounded-full px-4 font-bold text-fg">
            Tentar de novo
          </Botao>
        </div>
      ) : !options ? (
        <div className="nt-vagas" aria-busy="true" aria-label="Carregando horários">
          <div className="skel h-12 rounded-full" />
          <div className="skel h-12 rounded-full" />
        </div>
      ) : options.length ? (
        <div className="nt-vagas" role="radiogroup" aria-label="Horários livres">
          {options.map((o) => (
            <button
              data-ajuda=""
              key={`${o.date}-${o.time}`}
              type="button"
              role="radio"
              aria-checked={pick === o}
              onClick={() => setPick(o)}
            >
              {slotLabel(o.date, o.time, new Date())}
            </button>
          ))}
        </div>
      ) : (
        <p className="nt-efeito">Sem horário livre por perto. Escolha outro dia.</p>
      )}
      {outroDia}
      {canTell ? (
        <label className="nt-caixa">
          <input type="checkbox" checked={tell} onChange={(e) => setTell(e.target.checked)} className="size-6 shrink-0 accent-[var(--primary)]" />
          <span>Avisar o cliente no WhatsApp</span>
        </label>
      ) : null}
      <Botao
        data-ajuda="mudar-horario"
        type="button"
        disabled={!pick || busy}
        aria-busy={busy}
        onClick={() => void move()}
        className="btn-tint flex min-h-12 items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-60"
      >
        {busy ? <span className="spin" aria-hidden="true" /> : null}
        {pick ? `Mudar para ${label}` : "Escolha um horário"}
      </Botao>
      <button type="button" className="min-h-11 text-base font-bold text-primary-text" onClick={onBack}>
        Voltar
      </button>
    </div>
  );
}
