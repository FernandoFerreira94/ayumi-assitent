"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { TabLabel, TabMark, TabsLens } from "@/components/ui/TabsLens";
import { useGlass } from "@/features/glass/useGlass";

export type PaymentsTab = "movimentos" | "configurar";
const TABS: { id: PaymentsTab; label: string; icon: IconName }[] = [
  { id: "movimentos", label: "Movimentos", icon: "swap" },
  { id: "configurar", label: "Configurar", icon: "sliders" },
];

const tab =
  "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-2 text-base font-bold text-muted transition-colors aria-selected:bg-primary aria-selected:text-on-primary aria-selected:shadow-sm";

const glassTab = "inline-flex min-h-11 flex-1 items-center justify-center gap-2 px-2 text-base";

const SIDES = [
  { id: "salao", label: "Salão", href: "/pagamentos" },
  { id: "equipe", label: "Equipe", href: "/pagamentos?aba=equipe" },
] as const;

/** Salão (o que entra dos clientes) ou Equipe (o que o salão paga). Só aparece para a dona com a comissão ligada. */
export function SalonTeamSwitch({ current }: { current: (typeof SIDES)[number]["id"] }) {
  const glass = useGlass();
  return (
    <nav
      aria-label="Salão ou Equipe"
      data-glass-host={glass || undefined}
      className={glass ? "abas-vidro relative isolate mb-4 flex md:w-72" : "glass mb-4 flex gap-1 rounded-full p-1 md:w-72"}
    >
      <TabsLens value={current} />
      {SIDES.map((s) => (
        <Link
          key={s.id}
          href={s.href}
          scroll={false}
          aria-current={current === s.id ? "page" : undefined}
          className={
            glass
              ? glassTab
              : "flex min-h-11 flex-1 items-center justify-center rounded-full px-2 text-base font-bold text-muted aria-[current=page]:bg-primary aria-[current=page]:text-on-primary aria-[current=page]:shadow-sm"
          }
        >
          <TabMark on={current === s.id} />
          <TabLabel>{s.label}</TabLabel>
        </Link>
      ))}
    </nav>
  );
}

/**
 * Celular e tablet: abas Movimentos | Configurar (?aba=configurar abre direto; troca sem recarregar e guarda na URL).
 * Desktop (lg): as duas lado a lado, sem abas: extrato à esquerda e configuração sempre à vista à direita.
 */
export function PaymentsTabs({ initial, panels }: { initial: PaymentsTab; panels: Record<PaymentsTab, ReactNode> }) {
  const [view, setView] = useState<PaymentsTab>(initial);
  const glass = useGlass();
  function pick(id: PaymentsTab) {
    setView(id);
    const url = new URL(window.location.href);
    if (id === "movimentos") url.searchParams.delete("aba");
    else url.searchParams.set("aba", id);
    window.history.replaceState(window.history.state, "", url);
  }
  return (
    <>
      <div
        role="tablist"
        aria-label="Pagamentos"
        data-glass-host={glass || undefined}
        className={glass ? "abas-vidro relative isolate mb-3 flex lg:hidden" : "glass mb-3 flex gap-1 rounded-full p-1 lg:hidden"}
      >
        <TabsLens value={view} />
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-controls={`painel-${t.id}`}
            aria-selected={view === t.id}
            onClick={() => pick(t.id)}
            className={glass ? glassTab : tab}
          >
            <TabMark on={view === t.id} />
            <TabLabel>
              <Icon name={t.icon} size={18} />
              {t.label}
            </TabLabel>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        {TABS.map((t) => (
          <div
            key={t.id}
            role="tabpanel"
            id={`painel-${t.id}`}
            aria-labelledby={`tab-${t.id}`}
            className={`min-w-0 ${view === t.id ? "" : "hidden lg:block"} ${t.id === "configurar" ? "lg:sticky lg:top-6" : ""}`}
          >
            {panels[t.id]}
          </div>
        ))}
      </div>
    </>
  );
}
