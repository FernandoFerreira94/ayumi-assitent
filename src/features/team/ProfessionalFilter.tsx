"use client";

import { useOptimistic, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Aba, Abas } from "@/components/ui/Abas";
import { setAgendaFilter } from "@/features/appointments/actions";
import type { ProfessionalOption } from "./agenda-scope";
import { orOffline } from "@/lib/or-offline";

/** Até quantas profissionais (fora o "Todos") cabem lado a lado em abas. */
const MAX_TABS = 3;

/** Filtro "Todas / por profissional" acima da agenda. Só aparece com 2+ profissionais ativas (choices não vazio). */
export function ProfessionalFilter({
  choices,
  active,
  allLabel = "Todos",
  dots,
}: {
  choices: ProfessionalOption[];
  active: string | undefined;
  allLabel?: string;
  /** Cor do pontinho de cada profissional (id → cor CSS); sem isso, só o nome. */
  dots?: Record<string, string>;
}) {
  const [pending, start] = useTransition();
  const [shown, setShown] = useOptimistic(active ?? null);
  if (choices.length === 0) return null;

  const pick = (id: string | null) =>
    start(async () => {
      setShown(id);
      const res = await orOffline(setAgendaFilter(id));
      if (!res.ok) notify.error(res.code);
    });
  // Poucas opções viram abas (a gota de vidro); equipe maior rola de lado em pílulas, que é o que cabe no celular
  const tabs = choices.length <= MAX_TABS;
  const chip = (id: string | null, label: string) => {
    const on = shown === id;
    const antes = `escolha min-h-9 shrink-0 rounded-full px-4 py-1.5 text-sm font-bold ${on ? "bg-primary text-on-primary" : "bg-soft text-primary-text"}`;
    const content = (
      <>
        {id && dots?.[id] ? (
          <span aria-hidden="true" className="mr-1.5 inline-block size-2 shrink-0 rounded-full" style={{ background: dots[id] }} />
        ) : null}
        <span className="truncate">{label}</span>
      </>
    );
    const key = id ?? "todas";
    return tabs ? (
      <Aba key={key} on={on} aria-pressed={on} onClick={() => pick(id)} antes={antes} className="flex-1 px-2 text-sm">
        {content}
      </Aba>
    ) : (
      <button key={key} type="button" aria-pressed={on} onClick={() => pick(id)} className={antes}>
        {content}
      </button>
    );
  };
  const chips = [chip(null, allLabel), ...choices.map((p) => chip(p.id, p.label))];
  const label = "Agenda de qual profissional";
  const rail = "flex gap-2 overflow-x-auto pb-1";
  return (
    <div aria-busy={pending} className="mb-3">
      {tabs ? (
        <Abas papel="group" label={label} value={shown ?? "todas"} antes={rail}>
          {chips}
        </Abas>
      ) : (
        <div role="group" aria-label={label} className={rail}>
          {chips}
        </div>
      )}
    </div>
  );
}
