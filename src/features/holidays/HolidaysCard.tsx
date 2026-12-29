"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Icon, TileTitle } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { orOffline } from "@/lib/or-offline";
import { saveHolidayOpen, saveHolidaysOff } from "./actions";
import type { HolidayRow, Place } from "./core";

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const SCOPE = { nacional: null, estadual: "do estado", municipal: "da cidade" } as const;
const SHORT = 4;

const dayText = (date: string) =>
  `${WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]}, ${date.slice(8)}/${date.slice(5, 7)}`;

/** Um ano a partir do primeiro da lista: o resto do horizonte é só folga guardada. */
const withinYear = (rows: HolidayRow[]) => {
  if (!rows.length) return rows;
  const limit = `${Number(rows[0]!.date.slice(0, 4)) + 1}${rows[0]!.date.slice(4)}`;
  return rows.filter((h) => h.date < limit);
};

/** Ajustes > Expediente: a opção "Folga nos feriados" e cada feriado, folga ou aberto. */
export function HolidaysCard(props: { on: boolean; place: Place; holidays: HolidayRow[]; canEdit: boolean }) {
  const { canEdit, place } = props;
  const [on, setOn] = useState(props.on);
  const [all, setAll] = useState(false);
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  const [busy, startT] = useTransition();
  const year = withinYear(props.holidays);
  const shown = all ? year : year.slice(0, SHORT);

  function toggle(next: boolean) {
    setOn(next);
    startT(async () => {
      const res = await orOffline(saveHolidaysOff(next));
      if (res.ok) return;
      setOn(!next);
      notify.error(res.code);
    });
  }

  function flip(date: string, open: boolean) {
    setChanged((c) => ({ ...c, [date]: open }));
    startT(async () => {
      const res = await orOffline(saveHolidayOpen(date, open));
      if (res.ok) return;
      setChanged((c) => ({ ...c, [date]: !open }));
      notify.error(res.code);
    });
  }

  return (
    <section aria-label="Feriados" className="glass grid gap-3 rounded-[1.75rem] p-5">
      <TileTitle as="h2" icon="calendar" tint="teal">
        Feriados
      </TileTitle>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-bold">
          Folga nos feriados
          <span className="block text-xs font-semibold text-muted">
            {place.city && place.state ? `${place.city}, ${place.state}` : "Nacionais, do estado e da cidade"}
          </span>
        </p>
        <Switch checked={on} onChange={toggle} busy={busy} disabled={!canEdit} label="Folga nos feriados" />
      </div>
      {!place.city || !place.state ? (
        <p className="text-sm font-semibold text-muted">
          Informe o endereço para incluir os feriados do estado e da cidade.{" "}
          <Link href="/ajustes/estabelecimento#endereco" className="-my-3 inline-block py-3 text-primary-text underline">
            Informar endereço
          </Link>
        </p>
      ) : null}
      {on ? (
        <ul className="grid">
          {shown.map((h) => {
            const open = changed[h.date] ?? h.open;
            return (
              <li key={h.date} className="flex items-center justify-between gap-3 border-t border-line py-2">
                <p className="min-w-0 text-sm font-bold">
                  {h.name}
                  <span className="block text-xs font-semibold text-muted">
                    {[dayText(h.date), SCOPE[h.scope]].filter(Boolean).join(" · ")}
                    {h.clients ? ` · ${h.clients === 1 ? "1 cliente marcado" : `${h.clients} clientes marcados`}` : ""}
                  </span>
                </p>
                <Botao
                  data-ajuda="feriado-dia"
                  type="button"
                  aria-pressed={open}
                  aria-label={`${h.name}: ${open ? "Aberto" : "Folga"}`}
                  disabled={!canEdit || busy}
                  onClick={() => flip(h.date, !open)}
                  className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-bold disabled:opacity-60 ${open ? "btn-glass" : "btn-tint"}`}
                >
                  <Icon name={open ? "checkCircle" : "lock"} size={16} />
                  {open ? "Aberto" : "Folga"}
                </Botao>
              </li>
            );
          })}
        </ul>
      ) : null}
      {on && year.length > SHORT ? (
        <Botao type="button" onClick={() => setAll(!all)} className="btn-glass min-h-11 rounded-full px-4 text-sm font-bold">
          {all ? "Ver menos feriados" : "Ver o ano todo"}
        </Botao>
      ) : null}
    </section>
  );
}
