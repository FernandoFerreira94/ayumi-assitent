"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import type { TeamGroup } from "./drawer";
import type { NextInfo } from "./next";
import { NextClient } from "./NextClient";
import { LaterList, TeamAll, TeamChips, type LaterItem } from "./TeamNext";

export type { LaterItem };

/** Arrastar a lingueta para a esquerda mais que isso abre; a gaveta para a direita mais que isso fecha. */
const OPEN_DRAG_PX = 40;
const CLOSE_DRAG_PX = 60;

/**
 * Gaveta dos Próximos (Painel do celular, hoje): lingueta na borda direita com quantos faltam e,
 * ao tocar ou puxar, um painel de vidro com a próxima cliente (o mesmo `NextClient` do desktop) e quem vem depois.
 * Some quando não sobra ninguém para hoje.
 */
export function NextDrawer({
  next,
  later,
  count,
  team,
}: {
  next: NextInfo | null;
  later: LaterItem[];
  count: number;
  /** Empresa com 2+ profissionais: chips "Todas" + uma por profissional; abre em `initial` (o filtro do Painel). */
  team?: { initial: string; groups: TeamGroup[] };
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useCloseOnHide(ref);
  const tabFrom = useRef<number | null>(null);
  const dragFrom = useRef<number | null>(null);
  const [selected, setSelected] = useState(team?.initial ?? "all");

  if (count === 0) return null;

  // Vista única: a do Individual, ou a da profissional escolhida no chip
  const group = team && selected !== "all" ? team.groups.find((g) => g.professionalId === selected) : undefined;
  const one = team ? (group ? { next: group.next, later: group.later } : null) : { next, later };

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
        aria-label={`Abrir próximos de hoje (${count})`}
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
        <span className="next-tab-count">{count}</span>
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
              Próximos de hoje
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

          {one === null ? (
            <TeamAll groups={team!.groups} onPick={setSelected} />
          ) : one.next === null ? (
            <p className="py-6 text-center text-sm font-semibold text-muted">Ninguém mais para hoje</p>
          ) : (
            <>
              {/* Toda ação da próxima (Conversa, Remarcar, Abrir ficha) fecha a gaveta antes, como no menu:
                  as folhas vão para o body e, com a gaveta modal aberta, ficariam por baixo e sem responder ao toque */}
              <div
                onClick={(e) => {
                  if ((e.target as Element).closest("button, a")) close();
                }}
              >
                <NextClient next={one.next} isToday />
              </div>

              {one.later.length > 0 ? (
                <section aria-labelledby="next-drawer-later" className="mt-4">
                  <h3 id="next-drawer-later" className="pb-2 text-xs font-bold uppercase tracking-wide text-muted">
                    Depois
                  </h3>
                  <LaterList items={one.later} />
                </section>
              ) : null}
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
