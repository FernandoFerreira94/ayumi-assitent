"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import type { TeamGroup } from "./drawer";
import type { NextInfo } from "./next";
import { NextClient } from "./NextClient";
import { LaterSection, TeamAll, TeamChips, type LaterItem } from "./TeamNext";

export type { LaterItem };

/** Arrastar a lingueta para a esquerda mais que isso abre; a gaveta para a direita mais que isso fecha. */
const OPEN_DRAG_PX = 40;
const CLOSE_DRAG_PX = 60;

/**
 * Gaveta dos Próximos (Painel do celular): lingueta na borda direita com quantos faltam e,
 * ao tocar ou puxar, um painel de vidro com a próxima cliente (o mesmo `NextClient` do desktop), quem vem depois
 * e o dia seguinte. Fica sempre na tela; sem ninguém para o dia, a gaveta avisa que não há agendamento.
 */
export function NextDrawer({
  next,
  later,
  tomorrow = [],
  isToday = true,
  count,
  team,
}: {
  next: NextInfo | null;
  later: LaterItem[];
  tomorrow?: LaterItem[];
  isToday?: boolean;
  count: number;
  /** Empresa com 2+ profissionais: chips "Todas" + uma por profissional; abre em `initial` (o filtro do Painel). */
  team?: { initial: string; groups: TeamGroup[] };
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useCloseOnHide(ref);
  const tabFrom = useRef<number | null>(null);
  const dragFrom = useRef<number | null>(null);
  const [selected, setSelected] = useState(team?.initial ?? "all");

  // Vista única: a do Individual, ou a da profissional escolhida no chip
  const group = team && selected !== "all" ? team.groups.find((g) => g.professionalId === selected) : undefined;
  const one = team ? (group ? { next: group.next, later: group.later } : null) : { next, later };
  // "Amanhã" acompanha o chip: na vista de uma profissional, só os atendimentos dela
  const tomorrowShown = team && selected !== "all" ? tomorrow.filter((t) => t.professionalId === selected) : tomorrow;

  const open = () => {
    if (!ref.current?.open) ref.current?.showModal();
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
        aria-labelledby="next-drawer-title"
        // Toque no fundo: o alvo é o próprio <dialog>, porque o conteúdo fica num div por dentro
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
        <div className="next-drawer-body">
          <div className="flex items-center gap-2 pb-3">
            <h2 id="next-drawer-title" className="text-lg font-bold">
              {isToday ? "Próximos de hoje" : "Próximos do dia"}
            </h2>
            <button
              type="button"
              aria-label="Fechar"
              onClick={close}
              className="btn-glass ml-auto grid size-11 place-content-center rounded-full"
            >
              <Icon name="close" size={18} />
            </button>
          </div>

          {team ? <TeamChips groups={team.groups} selected={selected} onSelect={setSelected} /> : null}

          {/* Toda ação da próxima (Conversa, Remarcar, Abrir ficha) e todo atendimento da lista (leva à agenda do dia
              dele) fecham a gaveta antes, como no menu: as folhas vão para o body e, com a gaveta modal aberta,
              ficariam por baixo e sem responder ao toque */}
          <div
            onClick={(e) => {
              if ((e.target as Element).closest("button, a") && !(e.target as Element).closest("[data-keep-open]")) close();
            }}
          >
            {one === null ? (
              <TeamAll groups={team!.groups} onPick={setSelected} isToday={isToday} />
            ) : (
              <>
                {one.next === null && team ? (
                  <p className="py-6 text-center text-sm font-semibold text-muted">
                    {isToday ? "Ninguém mais para hoje" : "Nenhum atendimento nesse dia"}
                  </p>
                ) : (
                  <NextClient next={one.next} isToday={isToday} />
                )}
                {one.later.length > 0 ? <LaterSection id="next-drawer-later" title="Depois" items={one.later} /> : null}
              </>
            )}
            <LaterSection
              id="next-drawer-tomorrow"
              title={isToday ? "Amanhã" : "Dia seguinte"}
              items={tomorrowShown}
              empty={isToday ? "Nenhum agendamento amanhã." : "Nenhum agendamento no dia seguinte."}
            />
          </div>
        </div>
      </dialog>
    </>
  );
}
