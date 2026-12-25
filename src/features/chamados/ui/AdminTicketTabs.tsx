"use client";

import Link from "next/link";
import { TabLabel, TabMark, TabsLens } from "@/components/ui/TabsLens";
import { useGlass } from "@/features/glass/useGlass";
import type { AdminTab } from "../admin";
import { TABS, ticketsHref } from "./ticket-tabs";

const base = "flex min-h-11 flex-auto items-center justify-center px-2 text-center text-[13px] font-bold leading-tight";

/** Abas da fila de chamados. Com a chave do vidro, a marca vira a gota que corre até a aba tocada. */
export function AdminTicketTabs({ current, needsTeam }: { current: AdminTab; needsTeam: number }) {
  const glass = useGlass();
  return (
    <nav
      aria-label="Situação dos chamados"
      data-glass-host={glass || undefined}
      className={glass ? "abas-vidro relative isolate m-2 flex" : "flex gap-1 border-b border-line p-2"}
    >
      <TabsLens value={current} />
      {TABS.map((t) => (
        <Link
          key={t.tab}
          href={ticketsHref(t.tab)}
          scroll={false}
          aria-current={t.tab === current ? "page" : undefined}
          className={glass ? base : `${base} rounded-xl text-muted aria-[current=page]:bg-primary aria-[current=page]:text-white`}
        >
          <TabMark on={t.tab === current} />
          <TabLabel>{t.tab === "voce" && needsTeam ? `${t.label} ${needsTeam}` : t.label}</TabLabel>
        </Link>
      ))}
    </nav>
  );
}
