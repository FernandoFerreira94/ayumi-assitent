"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { use } from "react";
import { GlassFill } from "@/components/ui/GlassFill";
import { Icon } from "@/components/ui/Icon";
import { TabLabel, TabMark, TabsLens } from "@/components/ui/TabsLens";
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

/** Até quantas profissionais (fora "Todas") cabem lado a lado no tablet de vidro (o mesmo do filtro da agenda). */
const MAX_TABS = 3;

/**
 * Chips "Todas · N" e um por profissional (com a bolinha da cor dela). Com vidro e equipe pequena viram um tablet
 * com a gota, como Hoje/Amanhã; equipe maior rola de lado em pílulas, que é o que cabe no celular.
 */
export function TeamChips({
  groups,
  selected,
  onSelect,
}: {
  groups: TeamGroup[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations("painel");
  const glass = use(DrawerGlass);
  const total = groups.reduce((n, g) => n + g.count, 0);
  const tabs = glass && groups.length <= MAX_TABS;
  const chip = (id: string, name: string, count: number, color?: string | null) => {
    const on = selected === id;
    // Pílulas com vidro: as não marcadas são vidro claro; a marcada fica cheia, com o visto no lugar da bolinha
    const clear = glass && !tabs && !on;
    const content = (
      <>
        {glass && on ? (
          <Icon name="check" size={15} />
        ) : color !== undefined ? (
          <i aria-hidden="true" style={{ background: color ? `var(--svc-${color})` : "var(--primary)" }} />
        ) : null}
        {/* No tablet o nome encurta e a contagem fica inteira */}
        {tabs ? (
          <>
            <span className="truncate">{name}</span>
            <span className="-ml-1.5 shrink-0 whitespace-pre"> · {count}</span>
          </>
        ) : (
          `${name} · ${count}`
        )}
      </>
    );
    return (
      <button
        key={id}
        type="button"
        role="tab"
        aria-selected={on}
        // Nome em duas partes no tablet: o rótulo garante a leitura inteira
        aria-label={tabs ? `${name} · ${count}` : undefined}
        data-glass-host={clear || undefined}
        onClick={() => onSelect(id)}
      >
        {tabs ? (
          <>
            <TabMark on={on} />
            <TabLabel>{content}</TabLabel>
          </>
        ) : (
          <>
            {clear ? <GlassFill kind="clear" /> : null}
            {content}
          </>
        )}
      </button>
    );
  };
  return (
    <div
      role="tablist"
      aria-label={t("equipe.profissional")}
      data-glass-host={tabs || undefined}
      className={tabs ? "abas-vidro next-tabs-vidro next-pros-vidro" : glass ? "next-chips is-vidro" : "next-chips"}
    >
      {tabs ? <TabsLens value={selected} /> : null}
      {chip("all", "Todas", total)}
      {groups.map((g) => chip(g.professionalId, g.label, g.count, g.color))}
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
  const t = useTranslations("painel");
  const now = useNow();
  const same = sameTimeNext(
    groups.map((g) => ({ next: g.next ? { row: { startsAt: g.next.startsAt }, current: g.next.current } : null })),
  );
  return (
    <>
      {same ? (
        <p className="w-fit rounded-full bg-soft px-3 py-1.5 text-xs font-bold text-primary-text">
          {same.count}{" "}{t("equipe.atendimentosAs")}{" "}{formatTime(same.time)}
        </p>
      ) : null}
      {groups.map((g) => {
        const next = g.next;
        if (!next) return null;
        const when = !isToday || !now ? formatTime(next.startsAt) : next.current ? t("tempo.agora") : untilLabel(next.startsAt, now, t);
        return (
          <section key={g.professionalId} aria-label={t("proximosDa", { nome: g.label })} className="next-team">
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
                aria-label={t("verSo", { nome: g.label, quando: when })}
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
