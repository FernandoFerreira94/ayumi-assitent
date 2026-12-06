"use client";

import Link from "next/link";
import { useRef } from "react";
import { Icon } from "@/components/ui/Icon";
import type { Status } from "@/features/appointments/schema";
import { formatTime, todayStr } from "@/lib/dates";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import type { NextInfo } from "./next";
import { NextClient } from "./NextClient";

export type LaterItem = {
  id: string;
  startsAt: Date;
  clientName: string;
  serviceName: string;
  serviceColor: string | null;
  status: Status;
};

const STATUS: Partial<Record<Status, { text: string; cls: string }>> = {
  confirmed: { text: "Confirmou", cls: "bg-ok-bg text-ok" },
  pending_confirmation: { text: "Sem resposta ainda", cls: "bg-wait-bg text-wait" },
  reschedule_requested: { text: "Pediu para remarcar", cls: "bg-fail-bg text-fail" },
};

/** Arrastar a lingueta para a esquerda mais que isso abre; a gaveta para a direita mais que isso fecha. */
const OPEN_DRAG_PX = 40;
const CLOSE_DRAG_PX = 60;

/**
 * Gaveta dos Próximos (Painel do celular, hoje): lingueta na borda direita com quantos faltam e,
 * ao tocar ou puxar, um painel de vidro com a próxima cliente (o mesmo `NextClient` do desktop) e quem vem depois.
 * Fica sempre na tela; sem ninguém para hoje, a gaveta avisa que não há agendamento.
 */
export function NextDrawer({ next, later, tomorrow = [], isToday = true, count }: { next: NextInfo | null; later: LaterItem[]; tomorrow?: LaterItem[]; isToday?: boolean; count: number }) {
  const ref = useRef<HTMLDialogElement>(null);
  useCloseOnHide(ref);
  const tabFrom = useRef<number | null>(null);
  const dragFrom = useRef<number | null>(null);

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

          {/* Toda ação da próxima (Conversa, Remarcar, Abrir ficha) fecha a gaveta antes, como no menu:
              as folhas vão para o body e, com a gaveta modal aberta, ficariam por baixo e sem responder ao toque */}
          <div
            onClick={(e) => {
              if ((e.target as Element).closest("button, a")) close();
            }}
          >
            <NextClient next={next} isToday={isToday} />
          </div>

          {/* Tocar num atendimento da lista leva à agenda do dia dele; a gaveta fecha antes */}
          <div
            onClick={(e) => {
              if ((e.target as Element).closest("a")) close();
            }}
          >
            {later.length > 0 ? <LaterList id="next-drawer-later" title="Depois" items={later} /> : null}
            <LaterList id="next-drawer-tomorrow" title={isToday ? "Amanhã" : "Dia seguinte"} items={tomorrow} empty={isToday ? "Nenhum agendamento amanhã." : "Nenhum agendamento no dia seguinte."} />
          </div>
        </div>
      </dialog>
    </>
  );
}

/** Lista de atendimentos da gaveta (hora, serviço, situação). Vazia mostra `empty`, se houver. */
function LaterList({ id, title, items, empty }: { id: string; title: string; items: LaterItem[]; empty?: string }) {
  return (
    <section aria-labelledby={id} className="mt-4">
      <h3 id={id} className="pb-2 text-xs font-bold uppercase tracking-wide text-muted">
        {title}
      </h3>
      {items.length === 0 ? (
        <p className="text-sm font-semibold text-muted">{empty}</p>
      ) : (
        <ul className="grid gap-2">
          {items.map((item) => {
            const status = STATUS[item.status];
            const color = item.serviceColor || "lav";
            const day = todayStr(item.startsAt);
            return (
              <li key={item.id}>
                <Link
                  href={day === todayStr() ? "/agenda" : `/agenda?d=${day}`}
                  className="next-later-item flex items-center gap-3 rounded-2xl px-3 py-2.5"
                >
                <span className="w-11 shrink-0 text-sm font-bold tabular-nums">{formatTime(item.startsAt)}</span>
                <span aria-hidden="true" className="h-9 w-1 shrink-0 rounded-full" style={{ background: `var(--svc-${color})` }} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{item.clientName}</p>
                  <p className="truncate text-xs font-semibold text-muted">{item.serviceName}</p>
                </div>
                {status ? <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${status.cls}`}>{status.text}</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
