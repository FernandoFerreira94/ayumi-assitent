"use client";

import Link from "next/link";
import type { Status } from "@/features/appointments/schema";
import { formatTime, todayStr } from "@/lib/dates";
import type { TeamGroup } from "./drawer";
import { appointmentHref, sameTimeNext, untilLabel } from "./rules";
import { initials, useNow } from "./use-now";

/** Item de "Depois": hora, cliente, serviço e situação. */
export type LaterItem = {
  id: string;
  startsAt: Date;
  clientName: string;
  serviceName: string;
  serviceColor: string | null;
  status: Status;
  /** Só nos de "Amanhã": a gaveta filtra pela profissional do chip. */
  professionalId?: string;
};

const STATUS: Partial<Record<Status, { text: string; cls: string }>> = {
  confirmed: { text: "Confirmou", cls: "bg-ok-bg text-ok" },
  pending_confirmation: { text: "Sem resposta ainda", cls: "bg-wait-bg text-wait" },
  reschedule_requested: { text: "Pediu para remarcar", cls: "bg-fail-bg text-fail" },
};

/** Cor da profissional (token de serviço) em fundo suave com tinta escura; sem cor, o lilás do app. */
const softOf = (color: string | null) =>
  color ? { background: `var(--svc-${color}-soft)`, color: `var(--svc-${color}-ink)` } : undefined;

/** Lista de quem vem depois (a mesma na vista única e nos blocos de Todas). Tocar leva à agenda do dia dele. */
export function LaterList({ items, compact = false }: { items: LaterItem[]; compact?: boolean }) {
  return (
    <ul className={compact ? "grid gap-1" : "grid gap-2"}>
      {items.map((item) => {
        const status = STATUS[item.status];
        const color = item.serviceColor || "lav";
        return (
          <li key={item.id}>
            <Link
              href={appointmentHref(item.startsAt, item.id, todayStr())}
              className={`next-later-item flex items-center gap-3 rounded-2xl ${compact ? "px-2 py-1.5" : "px-3 py-2.5"}`}
            >
              <span className="w-11 shrink-0 text-sm font-bold tabular-nums">{formatTime(item.startsAt)}</span>
              <span aria-hidden="true" className="h-9 w-1 shrink-0 rounded-full" style={{ background: `var(--svc-${color})` }} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{item.clientName}</p>
                <p className="truncate text-xs font-semibold text-muted">{item.serviceName}</p>
              </div>
              {status ? (
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${status.cls}`}>{status.text}</span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Seção da gaveta com título e a lista; vazia mostra `empty`, se houver (sem `empty`, some). */
export function LaterSection({ id, title, items, empty }: { id: string; title: string; items: LaterItem[]; empty?: string }) {
  if (items.length === 0 && !empty) return null;
  return (
    <section aria-labelledby={id} className="mt-4">
      <h3 id={id} className="pb-2 text-xs font-bold uppercase tracking-wide text-muted">
        {title}
      </h3>
      {items.length === 0 ? <p className="text-sm font-semibold text-muted">{empty}</p> : <LaterList items={items} />}
    </section>
  );
}

/** Chips "Todas · N" e um por profissional (com a bolinha da cor dela), rolando de lado quando não cabem. */
export function TeamChips({
  groups,
  selected,
  onSelect,
}: {
  groups: TeamGroup[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const total = groups.reduce((n, g) => n + g.count, 0);
  const chip = (id: string, label: string, color?: string | null) => {
    const on = selected === id;
    return (
      <button
        key={id}
        type="button"
        role="tab"
        aria-selected={on}
        onClick={() => onSelect(id)}
        className={`flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-bold ${
          on ? "border-primary bg-primary text-on-primary" : "border-line bg-surface text-muted"
        }`}
      >
        {color !== undefined ? (
          <span
            aria-hidden="true"
            className="size-2 rounded-full"
            style={{ background: on ? "currentColor" : color ? `var(--svc-${color})` : "var(--primary)" }}
          />
        ) : null}
        {label}
      </button>
    );
  };
  return (
    <div role="tablist" aria-label="Profissional" className="next-chips -mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1">
      {chip("all", `Todas · ${total}`)}
      {groups.map((g) => chip(g.professionalId, g.label, g.color))}
    </div>
  );
}

/**
 * Vista "Todas": aviso quando 2+ profissionais têm a próxima no mesmo minuto e um bloco por profissional que
 * ainda tem gente hoje (avatar na cor dela, a próxima em destaque e até 3 depois). Tocar na próxima abre a
 * vista dela (`onPick`), com a ficha completa da cliente.
 */
export function TeamAll({ groups, onPick, isToday = true }: { groups: TeamGroup[]; onPick: (id: string) => void; isToday?: boolean }) {
  const now = useNow();
  const same = sameTimeNext(
    groups.map((g) => ({ next: g.next ? { row: { startsAt: g.next.startsAt }, current: g.next.current } : null })),
  );
  return (
    <div className="grid gap-3">
      {same ? (
        <p className="w-fit rounded-full bg-soft px-3 py-1.5 text-xs font-bold text-primary-text">
          {same.count} atendimentos às {formatTime(same.time)}
        </p>
      ) : null}
      {groups
        .filter((g) => g.count > 0)
        .map((g) => (
          <section key={g.professionalId} aria-label={`Próximos da ${g.label}`} className="next-later-item rounded-3xl p-3">
            <div className="flex items-center gap-2 pb-2">
              <span
                aria-hidden="true"
                style={softOf(g.color)}
                className="grid size-8 shrink-0 place-items-center rounded-full bg-soft text-xs font-bold text-primary-text"
              >
                {g.label.trim().slice(0, 2).toUpperCase()}
              </span>
              <h3 className="truncate text-sm font-bold">{g.label}</h3>
              <span className="ml-auto shrink-0 text-xs font-semibold text-muted">{g.count} {isToday ? "hoje" : "no dia"}</span>
            </div>
            {g.next ? (
              <button
                type="button"
                data-keep-open
                onClick={() => onPick(g.professionalId)}
                className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-surface px-2.5 py-2 text-left"
              >
                <span
                  aria-hidden="true"
                  style={softOf(g.next.serviceColor || "lav")}
                  className="grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold"
                >
                  {initials(g.next.clientName)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{g.next.clientName}</span>
                  <span className="block truncate text-xs font-semibold text-muted">
                    {formatTime(g.next.startsAt)} · {g.next.serviceName}
                  </span>
                </span>
                <span className="shrink-0 text-base font-bold text-primary-text">
                  {g.next.current ? "agora" : isToday && now ? untilLabel(g.next.startsAt, now) : null}
                </span>
              </button>
            ) : null}
            {g.later.length > 0 ? (
              <div className="mt-1">
                <LaterList items={g.later.slice(0, 3)} compact />
              </div>
            ) : null}
          </section>
        ))}
    </div>
  );
}
