"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { AbasLink } from "@/components/ui/AbasLink";
import { BotaoLink } from "@/components/ui/Botao";
import { Icon, type IconName } from "@/components/ui/Icon";
import { TabLabel, TabMark, TabsLens } from "@/components/ui/TabsLens";
import { shiftMonth } from "@/features/finance/period";
import { useGlass } from "@/features/glass/useGlass";

export type PaymentsTab = "movimentos" | "receber" | "configurar";
const TABS: { id: PaymentsTab; label: string; icon: IconName }[] = [
  { id: "movimentos", label: "Movimentos", icon: "swap" },
  { id: "receber", label: "A receber", icon: "clock" },
  { id: "configurar", label: "Configurar", icon: "sliders" },
];

const tabOf = (aba: string | null): PaymentsTab => (aba === "receber" || aba === "configurar" ? aba : "movimentos");

const wideQuery = "(min-width: 1024px)";
/** A partir de `lg` a configuração fica sempre à vista, e as abas só trocam a coluna da esquerda. */
function useWide() {
  return useSyncExternalStore(
    (on) => {
      const q = window.matchMedia?.(wideQuery);
      q?.addEventListener("change", on);
      return () => q?.removeEventListener("change", on);
    },
    () => window.matchMedia?.(wideQuery).matches ?? false,
    () => false,
  );
}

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
    <nav aria-label="Salão ou Equipe" className={glass ? "mb-4 md:w-72" : "glass mb-4 flex gap-1 rounded-full p-1 md:w-72"}>
      {glass ? (
        <AbasLink active={current} abas={SIDES.map((s) => ({ ...s, children: s.label }))} className="flex" />
      ) : (
        SIDES.map((s) => (
          <Link
            key={s.id}
            href={s.href}
            scroll={false}
            aria-current={current === s.id ? "page" : undefined}
            className="flex min-h-11 flex-1 items-center justify-center rounded-full px-2 text-base font-bold text-muted aria-[current=page]:bg-primary aria-[current=page]:text-on-primary aria-[current=page]:shadow-sm"
          >
            {s.label}
          </Link>
        ))
      )}
    </nav>
  );
}

/**
 * Celular e tablet: abas Movimentos | A receber | Configurar (?aba= abre direto; troca sem recarregar e guarda na URL).
 * Desktop (lg): Movimentos e A receber alternam à esquerda; a configuração fica sempre à vista à direita.
 */
export function PaymentsTabs({ initial, panels }: { initial: PaymentsTab; panels: Record<PaymentsTab, ReactNode> }) {
  const aba = useSearchParams().get("aba");
  const [seen, setSeen] = useState(aba);
  const [view, setView] = useState<PaymentsTab>(initial);
  // Um link da própria página (o "A receber" do topo) muda a URL sem remontar: a aba acompanha
  if (aba !== seen) {
    setSeen(aba);
    setView(tabOf(aba));
  }
  const glass = useGlass();
  const wide = useWide();
  const selected: PaymentsTab = wide && view === "configurar" ? "movimentos" : view;
  function pick(id: PaymentsTab) {
    setView(id);
    const url = new URL(window.location.href);
    if (id === "movimentos") url.searchParams.delete("aba");
    else url.searchParams.set("aba", id);
    // `null` para o Next enxergar a URL nova (as setas do mês leem a aba dela)
    window.history.replaceState(null, "", url);
  }
  return (
    <>
      <div
        role="tablist"
        aria-label="Pagamentos"
        data-glass-host={glass || undefined}
        className={
          glass
            ? "abas-vidro relative isolate mb-3 flex lg:w-[420px]"
            : "glass mb-3 flex gap-1 rounded-full p-1 lg:w-[420px]"
        }
      >
        <TabsLens value={selected} />
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-controls={`painel-${t.id}`}
            aria-selected={selected === t.id}
            onClick={() => pick(t.id)}
            className={`${glass ? glassTab : tab} whitespace-nowrap ${t.id === "configurar" ? "lg:hidden" : ""}`}
          >
            <TabMark on={selected === t.id} />
            <TabLabel>
              <Icon name={t.icon} size={18} className="hidden sm:block" />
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
            className={`min-w-0 ${
              t.id === "configurar"
                ? `lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1 ${view === t.id ? "" : "hidden lg:block"}`
                : `lg:col-start-1 lg:row-start-1 ${view === t.id ? "" : view === "configurar" && t.id === "movimentos" ? "hidden lg:block" : "hidden"}`
            }`}
          >
            {panels[t.id]}
          </div>
        ))}
      </div>
    </>
  );
}

const Chevron = ({ dir }: { dir: "l" | "r" }) => (
  <svg
    viewBox="0 0 24 24"
    className="size-5"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={dir === "l" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
  </svg>
);

/** Setas do mês: mantêm a aba aberta (a troca de aba é no aparelho, então quem lê é o cliente). */
export function MonthNav({ month, label }: { month: string; label: string }) {
  const tabNow = tabOf(useSearchParams().get("aba"));
  const href = (n: number) => `/pagamentos?m=${shiftMonth(month, n)}${tabNow === "movimentos" ? "" : `&aba=${tabNow}`}`;
  return (
    <nav aria-label="Mês" className="glass mb-4 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-[1.75rem] px-5 py-2">
      <BotaoLink href={href(-1)} scroll={false} aria-label="Mês anterior" className="btn-glass grid size-11 place-items-center rounded-full">
        <Chevron dir="l" />
      </BotaoLink>
      <p className="text-center text-lg font-bold">{label}</p>
      <BotaoLink href={href(1)} scroll={false} aria-label="Próximo mês" className="btn-glass grid size-11 place-items-center rounded-full">
        <Chevron dir="r" />
      </BotaoLink>
    </nav>
  );
}
