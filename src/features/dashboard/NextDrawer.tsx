"use client";

import { useEffect, useRef, useState } from "react";
import { useSurfaceGlass, GlassFill } from "@/components/ui/GlassFill";
import { Icon } from "@/components/ui/Icon";
import { formatDayTitle } from "@/lib/dates";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { DrawerGlass } from "./drawer-glass";
import type { DrawerData } from "./drawer";
import { ProximosCorpo } from "./ProximosCorpo";
import type { LaterItem } from "./TeamNext";

export type { LaterItem };

/** Arrastar a lingueta para a esquerda mais que isso abre; a gaveta para a direita mais que isso fecha. */
const OPEN_DRAG_PX = 40;
const CLOSE_DRAG_PX = 60;
/** Fim do deslize de saída (.next-drawer, 0,45 s): só então o vidro é desmontado. */
const LEAVE_MS = 500;

/** "Quinta, 24 de dezembro". */
const headDate = (date: string) => {
  const title = formatDayTitle(date).replace("-feira", "");
  return title.charAt(0).toUpperCase() + title.slice(1);
};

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
  const [tab, setTab] = useState(0);
  const day = data.days[tab];
  // Vidro só com a gaveta na tela: entra ao abrir e sai quando ela termina de deslizar para fora
  const [shown, setShown] = useState(false);
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leaving.current), []);
  const surface = useSurfaceGlass();
  const glass = surface && shown;
  const { count } = data;

  const show = (i: number) => {
    setTab(i);
    if (body.current) body.current.scrollTop = 0;
  };

  const open = () => {
    if (ref.current?.open) return;
    show(0);
    clearTimeout(leaving.current);
    setShown(true);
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
        // X, Esc, toque fora, arrasto ou ação: todo fechamento passa por aqui
        onClose={() => {
          leaving.current = setTimeout(() => setShown(false), LEAVE_MS);
        }}
        className="next-drawer"
      >
        <DrawerGlass value={glass}>
          <header className="next-head">
            <div>
              <h2>Próximos</h2>
              <p>{headDate(day.date)}</p>
            </div>
            <button
              type="button"
              aria-label="Fechar"
              onClick={close}
              data-glass-host={glass || undefined}
              className={glass ? "next-x is-vidro" : "btn-glass next-x"}
            >
              {glass ? <GlassFill kind="clear" /> : null}
              <Icon name="close" size={18} />
            </button>
          </header>
          <div ref={body} className="next-drawer-body">
            <ProximosCorpo {...{ data, isToday, glass, tab, show, close }} />
          </div>
        </DrawerGlass>
      </dialog>
    </>
  );
}
