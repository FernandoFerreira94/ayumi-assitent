"use client";

import { startTransition, useActionState, useState } from "react";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { notify } from "@/components/feedback/toast";
import type { ActionResult } from "@/lib/errors";
import { saveWorkingHours } from "./actions";
import { weekFromForm } from "./form";
import type { Day } from "./slots";
import { HOUR_OPTIONS } from "./times";
import { Icon, TileTitle } from "@/components/ui/Icon";

const NAMES = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
// 16px: abaixo disso o iPhone dá zoom na tela ao tocar no campo
const sel = "min-h-11 rounded-full border px-3 text-base font-semibold";

/**
 * Expediente da semana. Com `professionalId` (folha da equipe), dona e gerente editam o de uma profissional; sem,
 * o de quem está logada (como sempre).
 */
export function HoursForm({
  week,
  professionalId,
  onSaved,
  onWeek,
  readOnly = false,
}: {
  week: Day[];
  professionalId?: string;
  onSaved?: () => void;
  /** Modo controlado (cadastro novo): não grava, devolve a semana para quem chamou. */
  onWeek?: (week: Day[]) => void;
  /** CLT: o estúdio define o horário. Mostra a semana sem deixar mexer nem salvar. */
  readOnly?: boolean;
}) {
  const [localBad, setLocalBad] = useState<ActionResult<Day[]> | null>(null);
  const [state, action, pending] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const res = await saveWorkingHours(prev, fd);
    if (res.ok) {
      notify.success("Expediente salvo");
      onSaved?.();
    } else if (res.code !== "VALIDATION") notify.error(res.code);
    return res;
  }, null);
  const shown = onWeek ? localBad : state;
  const badDay = shown && !shown.ok && shown.code === "VALIDATION" ? Number(shown.field) : null;
  const badBreak = shown && !shown.ok && shown.code === "VALIDATION" && shown.field === "break";
  const saved = week.find((d) => d?.breakStart && d.breakEnd);
  const [pauseOn, setPauseOn] = useState(Boolean(saved));

  return (
    <form
      // Sem <form action>: o React reseta o formulário depois da ação e o <select> voltava ao horário antigo
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        if (!onWeek) return startTransition(() => action(fd));
        const parsed = weekFromForm(fd);
        if (!parsed.ok) return setLocalBad(parsed);
        onWeek(parsed.data);
      }}
      className="glass grid gap-3 rounded-[1.75rem] p-5"
    >
      <TileTitle as="h2" icon="clock" tint="teal">
        Expediente
      </TileTitle>
      {readOnly ? (
        <p className="flex items-center gap-2 rounded-2xl bg-soft px-4 py-2.5 text-sm font-semibold text-muted">
          <Icon name="lock" size={16} />
          <span>Horário definido pelo estúdio</span>
        </p>
      ) : null}
      {professionalId ? <input type="hidden" name="professional-id" value={professionalId} /> : null}
      {NAMES.map((name, i) => {
        const d = week[i];
        return (
          <div key={name} className="grid grid-cols-[1fr_auto_auto] items-center gap-2">
            <label className="flex min-h-11 items-center gap-2 text-sm font-bold">
              <input type="checkbox" name={`open-${i}`} defaultChecked={!!d} className="check-round" disabled={readOnly} />
              {name}
            </label>
            <select name={`opens-${i}`} aria-label={`${name}: abre`} defaultValue={d?.opens ?? "09:00"} disabled={readOnly} className={`${sel} disabled:opacity-60`}>
              {HOUR_OPTIONS.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <select
              name={`closes-${i}`}
              aria-label={`${name}: fecha`}
              defaultValue={d?.closes ?? "18:00"}
              disabled={readOnly}
              className={`${sel} disabled:opacity-60`}
            >
              {HOUR_OPTIONS.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            {badDay === i ? (
              <p role="alert" className="col-span-3 text-xs font-semibold text-primary-text">
                {name}: o fechamento precisa ser depois da abertura.
              </p>
            ) : null}
          </div>
        );
      })}
      <div className="grid gap-2 border-t border-line pt-3">
        <div className="grid grid-cols-[1fr_auto_auto] items-center gap-2">
          <label className="flex min-h-11 items-center gap-2 text-sm font-bold">
            <input
              type="checkbox"
              name="break-on"
              checked={pauseOn}
              disabled={readOnly}
              onChange={(e) => setPauseOn(e.target.checked)}
              className="check-round"
            />
            Pausa
          </label>
          <select
            name="break-start"
            aria-label="Pausa: começa"
            defaultValue={saved?.breakStart ?? "12:00"}
            disabled={readOnly || !pauseOn}
            className={`${sel} disabled:opacity-50`}
          >
            {HOUR_OPTIONS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select
            name="break-end"
            aria-label="Pausa: termina"
            defaultValue={saved?.breakEnd ?? "13:00"}
            disabled={readOnly || !pauseOn}
            className={`${sel} disabled:opacity-50`}
          >
            {HOUR_OPTIONS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        <p className="text-xs font-semibold text-muted">
          Todo dia aberto. Vagas não oferece esse horário e a agenda mostra a faixa.
        </p>
        {badBreak ? (
          <p role="alert" className="text-xs font-semibold text-primary-text">
            A pausa precisa terminar depois de começar.
          </p>
        ) : null}
      </div>
      {readOnly ? null : (
        <SubmitButton pending={pending} pendingLabel="Salvando…">
          {onWeek ? "Usar esses horários" : "Salvar expediente"}
        </SubmitButton>
      )}
    </form>
  );
}
