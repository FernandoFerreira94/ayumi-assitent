"use client";

import { useFormat } from "@/i18n/useFormat";
import type { Locale } from "@/i18n/locales";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { slotText } from "@/features/appointment-history/text";
import { addDays, todayStr } from "@/lib/dates";
import { RecentRow, type Outcome } from "./RecentRow";
import type { RecentAction } from "./rules";

/** "Hoje", "Ontem", "qui 24/12". */
function dayTitle(at: Date, t: ReturnType<typeof useTranslations>, locale: Locale): string {
  const day = todayStr(at);
  if (day === todayStr()) return t("hoje");
  if (day === addDays(todayStr(), -1)) return t("ontem");
  return slotText(at).split(" · ")[0]!;
}

/** O que já foi desfeito (ou refeito) com a lista na tela: a linha original, parada no lugar, com o resultado. */
type Settled = {
  source: RecentAction;
  outcome: Outcome;
  /** A lista que estava na tela quando a resposta chegou: o horário dela é o de antes */
  stale: RecentAction[];
  /** Ações que os toques nesta linha criaram: enquanto a lista está aberta, são ela */
  created: (string | null)[];
};

/** O horário como a lista recarregada o traz; enquanto ela não chega (ou se falhar), nenhum. */
function currentAppointment({ source, outcome, stale }: Settled, items: RecentAction[]) {
  if (items === stale) return null;
  const found =
    items.find((i) => i.id === outcome.nextId) ??
    items.find((i) => i.id === source.id) ??
    items.find((i) => i.appointment?.id === source.appointment?.id);
  return found?.appointment ?? null;
}

export function RecentList({
  items,
  readOnly,
  openId,
  onOpenRow,
  onChanged,
  lugar = "folha",
  onFolha,
  askId,
}: {
  items: RecentAction[];
  readOnly: boolean;
  openId: string | null;
  onOpenRow: (id: string) => void;
  onChanged: () => void;
  lugar?: "folha" | "sino";
  onFolha?: (aberta: boolean) => void;
  askId?: string | null;
}) {
  const t = useTranslations("painel");
  const { locale } = useFormat();
  const [settled, setSettled] = useState<ReadonlyMap<string, Settled>>(new Map());
  // Lida quando a resposta chega, que pode ser depois de outra recarga
  const latest = useRef(items);
  useEffect(() => {
    latest.current = items;
  }, [items]);
  const settle = useCallback((source: RecentAction, outcome: Outcome) => {
    const stale = latest.current;
    setSettled((all) => {
      const created = [...(all.get(source.id)?.created ?? []), outcome.nextId];
      return new Map(all).set(source.id, { source, outcome, stale, created });
    });
  }, []);
  // Saem da lista a ação original e as novas que os toques criaram: todas são a linha parada
  const hidden = new Set([...settled].flatMap(([id, s]) => [id, ...s.created]));
  const rows = items.filter((i) => !hidden.has(i.id));
  for (const { source } of settled.values()) {
    const older = rows.findIndex((r) => r.at <= source.at);
    rows.splice(older === -1 ? rows.length : older, 0, source);
  }

  if (!rows.length) return <p className="py-6 text-center text-base font-semibold text-muted">{t("recentes.nada")}</p>;

  const days = new Map<string, RecentAction[]>();
  for (const row of rows) {
    const title = dayTitle(new Date(row.at), t, locale);
    days.set(title, [...(days.get(title) ?? []), row]);
  }
  return [...days].map(([title, list]) => (
    <section key={title} className="grid gap-2">
      <h3 className="px-1 pt-1 text-sm font-bold text-muted">{title}</h3>
      <ul className="grid gap-2">
        {list.map((row) => {
          const done = settled.get(row.id);
          const outcome = done?.outcome;
          return (
            <RecentRow
              key={row.id}
              source={row}
              list={items}
              next={outcome ? items.find((i) => i.id === outcome.nextId) : undefined}
              outcome={outcome}
              appointment={done ? currentAppointment(done, items) : row.appointment}
              readOnly={readOnly}
              open={openId === row.id}
              lugar={lugar}
              onToggle={() => onOpenRow(row.id)}
              onSettled={(result) => {
                settle(row, result);
                onChanged();
              }}
              onChanged={onChanged}
              onFolha={onFolha}
              autoAsk={askId === row.id}
            />
          );
        })}
      </ul>
    </section>
  ));
}
