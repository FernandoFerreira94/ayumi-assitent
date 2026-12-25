"use client";

import { useState, type ReactNode } from "react";
import { TabLabel, TabMark, TabsLens } from "@/components/ui/TabsLens";
import { useGlass } from "@/features/glass/useGlass";

const glassTab = "min-h-11 flex-1 px-2 text-sm md:text-base";
const tab =
  "min-h-11 flex-1 rounded-full px-2 text-sm font-bold text-muted transition-colors aria-selected:bg-primary aria-selected:text-on-primary aria-selected:shadow-sm md:text-base";

export type PlansTab = "clientes" | "pacotes" | "promocoes";
const TABS: { id: PlansTab; label: string }[] = [
  { id: "clientes", label: "Clientes" },
  { id: "pacotes", label: "Pacotes" },
  { id: "promocoes", label: "Promoções" },
];

/** Visão da profissional: as ofertas (dela e as do salão) e as clientes dela. */
const OWN_TABS: { id: PlansTab; label: string }[] = [
  { id: "pacotes", label: "Ofertas" },
  { id: "clientes", label: "Minhas clientes" },
];

/** Página Planos em abas (?aba=pacotes|promocoes abre direto). Troca sem recarregar e guarda na URL. */
export function PlansTabs({
  initial,
  panels,
  own = false,
}: {
  initial: PlansTab;
  panels: Partial<Record<PlansTab, ReactNode>>;
  own?: boolean;
}) {
  const tabs = own ? OWN_TABS : TABS;
  const [view, setView] = useState<PlansTab>(initial);
  const glass = useGlass();
  function pick(id: PlansTab) {
    setView(id);
    // Voltar/recarregar mantém a aba, sem navegação
    const url = new URL(window.location.href);
    if (id === (own ? "pacotes" : "clientes")) url.searchParams.delete("aba");
    else url.searchParams.set("aba", id);
    window.history.replaceState(window.history.state, "", url);
  }
  return (
    <>
      <div
        role="tablist"
        aria-label="Planos"
        data-glass-host={glass || undefined}
        className={glass ? "abas-vidro relative isolate mb-3 flex" : "glass mb-3 flex gap-1 rounded-full p-1"}
      >
        <TabsLens value={view} />
        {tabs.map((t) => (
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
            <TabLabel>{t.label}</TabLabel>
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.id} role="tabpanel" id={`painel-${t.id}`} aria-labelledby={`tab-${t.id}`} hidden={view !== t.id}>
          {panels[t.id]}
        </div>
      ))}
    </>
  );
}
