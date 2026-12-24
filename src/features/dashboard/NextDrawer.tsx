"use client";

import { useId, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { formatDayTitle } from "@/lib/dates";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { DayBar } from "./DayBar";
import { shortDay } from "./day-line";
import { DayTrail } from "./DayTrail";
import type { DrawerData, DrawerDay } from "./drawer";
import { EmptyDay } from "./EmptyDay";
import { NextHero } from "./NextHero";
import { TeamAll, TeamChips, type LaterItem } from "./TeamNext";

export type { LaterItem };

/** Arrastar a lingueta para a esquerda mais que isso abre; a gaveta para a direita mais que isso fecha. */
const OPEN_DRAG_PX = 40;
const CLOSE_DRAG_PX = 60;

/** "Quinta, 24 de dezembro". */
const headDate = (date: string) => {
  const title = formatDayTitle(date).replace("-feira", "");
  return title.charAt(0).toUpperCase() + title.slice(1);
};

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

/**
 * Gaveta dos Próximos (Painel do celular): lingueta na borda direita com quantos faltam e,
 * ao tocar ou puxar, um painel com abas do dia aberto e do seguinte: a barra do dia, o próximo cliente,
 * quem vem depois e os horários livres. Fica sempre na tela; sem ninguém para o dia, a gaveta avisa.
 */
export function NextDrawer({ data, isToday }: { data: DrawerData; isToday: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useCloseOnHide(ref);
  const tabFrom = useRef<number | null>(null);
  const dragFrom = useRef<number | null>(null);
  const id = useId();
  const [tab, setTab] = useState(0);
  const [selected, setSelected] = useState(data.initial ?? "all");
  const day = data.days[tab];
  const { count } = data;

  const names = [isToday ? "Hoje" : shortDay(data.days[0].date), isToday ? "Amanhã" : shortDay(data.days[1].date)];
  const tabLabel = (i: number) => {
    const d = data.days[i];
    const total = d.groups ? d.groups.reduce((n, g) => n + g.count, 0) : d.count;
    return total ? `${names[i]} · ${total}` : names[i];
  };
  const show = (i: number) => {
    setTab(i);
    if (body.current) body.current.scrollTop = 0;
  };

  const open = () => {
    if (ref.current?.open) return;
    show(0);
    ref.current?.showModal();
  };
  const close = () => ref.current?.close();
  const follow = (dx: number) => {
    // Só acompanha o dedo para a direita; para a esquerda a gaveta já está no lugar
    if (ref.current) ref.current.style.translate = dx > 0 ? `${dx}px 0` : "";
  };
  const endDrag = (x: number) => {
    if (dragFrom.current === null) return;
    const dx = x - dragFrom.current;
    dragFrom.current = null;
    follow(0);
    if (dx > CLOSE_DRAG_PX) close();
  };

  return (
    <>
      <button
        type="button"
        aria-label={`Abrir próximos ${isToday ? "de hoje" : "do dia"}${count > 0 ? ` (${count})` : ", nenhum agendamento"}`}
        aria-haspopup="dialog"
        onClick={open}
        onPointerDown={(e) => {
          tabFrom.current = e.clientX;
        }}
        onPointerMove={(e) => {
          if (tabFrom.current !== null && e.clientX - tabFrom.current < -OPEN_DRAG_PX) {
            tabFrom.current = null;
            open();
          }
        }}
        onPointerUp={() => {
          tabFrom.current = null;
        }}
        onPointerCancel={() => {
          tabFrom.current = null;
        }}
        className="next-tab md:hidden"
      >
        {count > 0 ? <span className="next-tab-count">{count}</span> : null}
        <span aria-hidden="true" className="next-tab-label">
          Próximos
        </span>
      </button>
      <dialog
        ref={ref}
        aria-label={isToday ? "Próximos de hoje" : "Próximos do dia"}
        // Toque no fundo: o alvo é o próprio <dialog>, porque o conteúdo fica em divs por dentro
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") dragFrom.current = e.clientX;
        }}
        onPointerMove={(e) => {
          if (dragFrom.current !== null) follow(e.clientX - dragFrom.current);
        }}
        onPointerUp={(e) => endDrag(e.clientX)}
        onPointerCancel={() => endDrag(dragFrom.current ?? 0)}
        className="next-drawer"
      >
        <header className="next-head">
          <div>
            <h2>Próximos</h2>
            <p>{headDate(day.date)}</p>
          </div>
          <button type="button" aria-label="Fechar" onClick={close} className="btn-glass next-x">
            <Icon name="close" size={18} />
          </button>
        </header>
        <div ref={body} className="next-drawer-body">
          <div
            role="tablist"
            aria-label="Dia"
            className="next-tabs"
            onKeyDown={(e) => {
              if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
              e.preventDefault();
              const other = tab === 0 ? 1 : 0;
              show(other);
              e.currentTarget.querySelectorAll("button")[other].focus();
            }}
          >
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
                {tabLabel(i)}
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
        </div>
      </dialog>
    </>
  );
}
