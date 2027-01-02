"use client";

import { useId, useState } from "react";
import { TabLabel, TabMark, TabsLens } from "@/components/ui/TabsLens";
import { DayBar } from "./DayBar";
import { shortDay } from "./day-line";
import { DayTrail } from "./DayTrail";
import type { DrawerData, DrawerDay } from "./drawer";
import { EmptyDay } from "./EmptyDay";
import { NextHero } from "./NextHero";
import { TeamAll, TeamChips } from "./TeamNext";

/** Um dia: Todas (Empresa) ou a linha do dia de uma agenda; sem ninguém, o que fazer agora. */
function DayPanel({ day, isToday, selected, onPick }: {
  day: DrawerDay;
  isToday: boolean;
  selected: string;
  onPick: (id: string) => void;
}) {
  const group = day.groups?.find((g) => g.professionalId === selected);
  const professionalId = group?.professionalId;
  if (day.groups && !group) {
    return day.groups.some((g) => g.next) ? (
      <TeamAll groups={day.groups} onPick={onPick} isToday={isToday} />
    ) : (
      <EmptyDay date={day.date} isToday={isToday} line={day.line} />
    );
  }
  const { next, later, count, line } = group ?? day;
  if (!next) return <EmptyDay date={day.date} isToday={isToday} line={line} professionalId={professionalId} />;
  return (
    <>
      <DayBar line={line} count={count} isToday={isToday} />
      <NextHero key={next.appointmentId} next={next} isToday={isToday} />
      <DayTrail later={later} gaps={line.gaps} after={next.endsAt} date={day.date} professionalId={professionalId} />
    </>
  );
}

/** As abas Hoje e Amanhã com a linha de cada dia. A aba é de quem abre a gaveta: ela volta à primeira a cada abertura. */
export function ProximosCorpo({ data, isToday, glass, tab, show, close }: {
  data: DrawerData;
  isToday: boolean;
  glass: boolean;
  tab: number;
  show: (i: number) => void;
  close: () => void;
}) {
  const id = useId();
  const [selected, setSelected] = useState(data.initial ?? "all");
  const day = data.days[tab];
  const names = [isToday ? "Hoje" : shortDay(data.days[0].date), isToday ? "Amanhã" : shortDay(data.days[1].date)];
  const tabLabel = (i: number) => {
    const d = data.days[i];
    const total = d.groups ? d.groups.reduce((n, g) => n + g.count, 0) : d.count;
    return total ? `${names[i]} · ${total}` : names[i];
  };

  return (
    <>
      <div
        role="tablist"
        aria-label="Dia"
        data-glass-host={glass || undefined}
        className={glass ? "abas-vidro next-tabs-vidro" : "next-tabs"}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          const other = tab === 0 ? 1 : 0;
          show(other);
          e.currentTarget.querySelectorAll("button")[other].focus();
        }}
      >
        {glass ? <TabsLens value={String(tab)} /> : null}
        {names.map((_, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            id={`${id}-tab-${i}`}
            aria-controls={`${id}-panel`}
            aria-selected={tab === i}
            tabIndex={tab === i ? 0 : -1}
            onClick={() => show(i)}
          >
            {glass ? (
              <>
                <TabMark on={tab === i} />
                <TabLabel>{tabLabel(i)}</TabLabel>
              </>
            ) : (
              tabLabel(i)
            )}
          </button>
        ))}
      </div>

      {day.groups ? <TeamChips groups={day.groups} selected={selected} onSelect={setSelected} /> : null}

      {/* Toda ação (Conversa, Remarcar, Ficha, Concluir, Agendar) e todo atendimento da lista fecham a gaveta
          antes, como no menu: as folhas vão para o body e, com a gaveta modal aberta, ficariam por baixo e
          sem responder ao toque */}
      <div
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-tab-${tab}`}
        className="next-day"
        onClick={(e) => {
          const target = e.target as Element;
          if (target.closest("button, a") && !target.closest("[data-keep-open]")) close();
        }}
      >
        <DayPanel
          key={tab}
          day={day}
          isToday={isToday && tab === 0}
          selected={selected}
          onPick={setSelected}
        />
      </div>
    </>
  );
}
