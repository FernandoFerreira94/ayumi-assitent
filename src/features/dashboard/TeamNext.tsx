"use client";

import Link from "next/link";
import { use } from "react";
import { GlassFill } from "@/components/ui/GlassFill";
import { Icon } from "@/components/ui/Icon";
import type { Status } from "@/features/appointments/schema";
import { formatTime, todayStr } from "@/lib/dates";
import { LineText } from "./DayTrail";
import type { TeamGroup } from "./drawer";
import { DrawerGlass } from "./drawer-glass";
import { appointmentHref, sameTimeNext, untilLabel } from "./rules";
import { useNow } from "./use-now";

/** Item de "Depois": hora, cliente, serviço e situação. */
export type LaterItem = {
  id: string;
  startsAt: Date;
  clientName: string;
  serviceName: string;
  serviceColor: string | null;
  status: Status;
};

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
  const glass = use(DrawerGlass);
  const total = groups.reduce((n, g) => n + g.count, 0);
  const chip = (id: string, label: string, color?: string | null) => {
    const on = selected === id;
    // Com vidro: os não marcados são vidro claro; o marcado fica cheio, com o visto no lugar da bolinha
    const clear = glass && !on;
    return (
      <button
        key={id}
        type="button"
        role="tab"
        aria-selected={on}
        data-glass-host={clear || undefined}
        onClick={() => onSelect(id)}
      >
        {clear ? <GlassFill kind="clear" /> : null}
        {glass && on ? (
          <Icon name="check" size={15} />
        ) : color !== undefined ? (
          <i aria-hidden="true" style={{ background: color ? `var(--svc-${color})` : "var(--primary)" }} />
        ) : null}
        {label}
      </button>
    );
  };
  return (
    <div role="tablist" aria-label="Profissional" className={glass ? "next-chips is-vidro" : "next-chips"}>
      {chip("all", `Todas · ${total}`)}
      {groups.map((g) => chip(g.professionalId, `${g.label} · ${g.count}`, g.color))}
    </div>
  );
}

/** Hora, faixa na cor do serviço e o miolo da linha. */
function Row({ item }: { item: Omit<LaterItem, "id"> }) {
  return (
    <>
      <time>{formatTime(item.startsAt)}</time>
      <span aria-hidden="true" className="next-stripe" style={{ background: `var(--svc-${item.serviceColor || "lav"})` }} />
      <LineText name={item.clientName} service={item.serviceName} status={item.status} />
    </>
  );
}

/**
 * Vista "Todas": aviso quando 2+ profissionais têm a próxima no mesmo minuto e um bloco por profissional que
 * ainda tem gente no dia (a próxima e até 3 depois). Tocar na próxima abre a vista dela (`onPick`), com a
 * ficha completa do cliente.
 */
export function TeamAll({ groups, onPick, isToday }: { groups: TeamGroup[]; onPick: (id: string) => void; isToday: boolean }) {
  const now = useNow();
  const same = sameTimeNext(
    groups.map((g) => ({ next: g.next ? { row: { startsAt: g.next.startsAt }, current: g.next.current } : null })),
  );
  return (
    <>
      {same ? (
        <p className="w-fit rounded-full bg-soft px-3 py-1.5 text-xs font-bold text-primary-text">
          {same.count} atendimentos às {formatTime(same.time)}
        </p>
      ) : null}
      {groups.map((g) => {
        const next = g.next;
        if (!next) return null;
        const when = !isToday || !now ? formatTime(next.startsAt) : next.current ? "agora" : untilLabel(next.startsAt, now);
        return (
          <section key={g.professionalId} aria-label={`Próximos da ${g.label}`} className="next-team">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="next-avatar is-small bg-soft text-primary-text"
                style={g.color ? { background: `var(--svc-${g.color}-soft)`, color: `var(--svc-${g.color}-ink)` } : undefined}
              >
                {g.label.trim().slice(0, 2).toUpperCase()}
              </span>
              <h3 className="truncate text-sm font-bold">{g.label}</h3>
              <button
                type="button"
                data-keep-open
                aria-label={`Ver só ${g.label}: ${when}`}
                onClick={() => onPick(g.professionalId)}
                className="next-link ml-auto shrink-0"
              >
                {when}
                <Icon name="chevronRight" size={15} />
              </button>
            </div>
            <button type="button" data-keep-open onClick={() => onPick(g.professionalId)} className="next-line">
              <Row item={next} />
            </button>
            {g.later.slice(0, 3).map((item) => (
              <Link key={item.id} href={appointmentHref(item.startsAt, item.id, todayStr())} className="next-line">
                <Row item={item} />
              </Link>
            ))}
          </section>
        );
      })}
    </>
  );
}
