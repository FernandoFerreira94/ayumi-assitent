"use client";

import { useEffect, useState } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { useMediaQuery } from "@/lib/use-media";
import type { TeamFinanceView } from "../core";
import { card, monthName } from "./shared";
import { TeamList } from "./TeamList";
import { TeamDetails, TeamHero } from "./TeamPanel";
import { TeamProSheet } from "./TeamProSheet";

/** A partir daqui a profissional abre no painel ao lado; abaixo, numa folha. */
const TWO_COLUMNS = "(min-width: 64rem)";

/** Guarda a escolha em `p`, sem navegar. */
function writeToUrl(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("p", id);
  else url.searchParams.delete("p");
  if (url.href !== window.location.href) window.history.replaceState(null, "", url);
}

/**
 * Aba Equipe: lista à esquerda e painel à direita. A escolha fica no cliente (sem buscar de novo) e na URL (`p`),
 * para voltar e atualizar manterem a mesma profissional.
 */
export function TeamTab({ view, initialPro }: { view: TeamFinanceView; initialPro: string | null }) {
  const [selected, setSelected] = useState(initialPro);
  const twoColumns = useMediaQuery(TWO_COLUMNS);
  const pro = view.pros.find((p) => p.professionalId === selected) ?? null;
  const panel = twoColumns ? pro : null;
  const empty = view.total.services === 0 && view.total.receivedCents === 0;

  const select = (id: string | null) => {
    setSelected(id);
    writeToUrl(id);
  };
  // Os links de mês são do servidor e não sabem da escolha: ao trocar de mês ela volta para a URL
  const chosen = pro?.professionalId ?? null;
  useEffect(() => writeToUrl(chosen), [view.ym, chosen]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:items-start xl:grid-cols-[360px_minmax(0,1fr)]">
      <div key={panel?.professionalId ?? "todos"} className="team-fade grid min-w-0 gap-2 lg:col-start-2">
        {panel && !empty ? (
          <button
            type="button"
            onClick={() => select(null)}
            className="min-h-11 justify-self-end rounded-full bg-soft px-4 text-sm font-bold text-primary-text"
          >
            ✕ Voltar para Todos
          </button>
        ) : null}
        {empty ? (
          <section className={`${card} justify-items-center py-10 text-center`}>
            <Mascot mood="neutral" size={72} />
            <h2 className="text-lg font-bold">Nenhum atendimento concluído em {monthName(view.ym)}</h2>
            <p className="text-sm text-muted">Os números aparecem quando os atendimentos forem concluídos</p>
          </section>
        ) : (
          <TeamHero view={view} pro={panel} />
        )}
      </div>
      <div className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1">
        <TeamList view={view} selected={panel?.professionalId ?? null} onSelect={select} />
      </div>
      {empty ? null : (
        <div key={`d-${panel?.professionalId ?? "todos"}`} className="team-fade min-w-0 lg:col-start-2">
          <TeamDetails view={view} pro={panel} />
        </div>
      )}
      {twoColumns ? null : <TeamProSheet view={view} pro={pro} onClose={() => select(null)} />}
    </div>
  );
}
