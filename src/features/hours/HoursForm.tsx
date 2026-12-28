"use client";

import { startTransition, useActionState, useState } from "react";
import { useSalvo } from "@/components/feedback/useSalvo";
import { CampoHora } from "@/components/ui/CampoHora";
import { SaveButton } from "@/components/feedback/SaveButton";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { notify } from "@/components/feedback/toast";
import type { ActionResult } from "@/lib/errors";
import { saveWorkingHours } from "./actions";
import { weekFromForm } from "./form";
import type { Day } from "./slots";
import { HOUR_OPTIONS } from "./times";
import { TileTitle } from "@/components/ui/Icon";
import { orOffline } from "@/lib/or-offline";

const NAMES = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
// 16px: abaixo disso o iPhone dá zoom na tela ao tocar no campo
const sel = "min-h-11 rounded-full border px-3 text-base font-semibold";
// Em tela estreita os dois campos de hora perdem o relógio: com ele a linha passa da folha (360 px)
const row =
  "grid grid-cols-[1fr_auto_auto] items-center gap-2 max-[399px]:[&_.campo-data]:px-3 max-[399px]:[&_.campo-data>svg]:hidden";

/**
 * Expediente da semana. Com `professionalId` (folha da equipe), dona e gerente editam o de uma profissional; sem,
 * o de quem está logada (como sempre).
 */
export function HoursForm({
  week,
  title = "Expediente",
  professionalId,
  onSaved,
  onWeek,
}: {
  week: Day[];
  /** Com equipe, diz de quem é o horário */
  title?: string;
  professionalId?: string;
  onSaved?: () => void;
  /** Modo controlado (cadastro novo): não grava, devolve a semana para quem chamou. */
  onWeek?: (week: Day[]) => void;
}) {
  const [localBad, setLocalBad] = useState<ActionResult<Day[]> | null>(null);
  const { salvar, salvo } = useSalvo();
  const [state, action, pending] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const res = await orOffline(saveWorkingHours(prev, fd));
    if (res.ok) {
      await salvo("Expediente salvo");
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
        {title}
      </TileTitle>
      {professionalId ? <input type="hidden" name="professional-id" value={professionalId} /> : null}
      {NAMES.map((name, i) => {
        const d = week[i];
        return (
          <div key={name} className={row}>
            <label className="flex min-h-11 items-center gap-2 text-sm font-bold">
              <input type="checkbox" name={`open-${i}`} defaultChecked={!!d} className="check-round" />
              {name}
            </label>
            <CampoHora
              name={`opens-${i}`}
              ariaLabel={`${name}: abre`}
              defaultValue={d?.opens ?? "09:00"}
              className={sel}
              opcoes={HOUR_OPTIONS}
              passo={15}
            />
            <CampoHora
              name={`closes-${i}`}
              ariaLabel={`${name}: fecha`}
              defaultValue={d?.closes ?? "18:00"}
              className={sel}
              opcoes={HOUR_OPTIONS}
              passo={15}
            />
            {badDay === i ? (
              <p role="alert" className="col-span-3 text-xs font-semibold text-primary-text">
                {name}: o fechamento precisa ser depois da abertura.
              </p>
            ) : null}
          </div>
        );
      })}
      <div className="grid gap-2 border-t border-line pt-3">
        <div className={row}>
          <label className="flex min-h-11 items-center gap-2 text-sm font-bold">
            <input
              type="checkbox"
              name="break-on"
              checked={pauseOn}
              onChange={(e) => setPauseOn(e.target.checked)}
              className="check-round"
            />
            Pausa
          </label>
          <CampoHora
            name="break-start"
            ariaLabel="Pausa: começa"
            defaultValue={saved?.breakStart ?? "12:00"}
            disabled={!pauseOn}
            className={`${sel} disabled:opacity-50`}
            opcoes={HOUR_OPTIONS}
            passo={15}
          />
          <CampoHora
            name="break-end"
            ariaLabel="Pausa: termina"
            defaultValue={saved?.breakEnd ?? "13:00"}
            disabled={!pauseOn}
            className={`${sel} disabled:opacity-50`}
            opcoes={HOUR_OPTIONS}
            passo={15}
          />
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
      {onWeek ? (
        <SubmitButton pending={pending} pendingLabel="Salvando…">
          Usar esses horários
        </SubmitButton>
      ) : (
        <SaveButton pending={pending} pendingLabel="Salvando…" savedLabel="Expediente salvo" salvar={salvar}>
          Salvar expediente
        </SaveButton>
      )}
    </form>
  );
}
