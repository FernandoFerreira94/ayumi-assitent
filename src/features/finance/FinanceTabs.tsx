"use client";

import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { TabLabel, TabMark, TabsLens } from "@/components/ui/TabsLens";
import { useGlass } from "@/features/glass/useGlass";

export type FinanceTab = "despesas" | "equipe";

const TABS = [
  { id: "despesas", label: "Despesas", icon: "wallet" },
  { id: "equipe", label: "Equipe", icon: "users" },
] as const;

/** Abas do Financeiro no plano com equipe. São links: cada aba carrega só os próprios números. */
export function FinanceTabs({ active, month }: { active: FinanceTab; month: string }) {
  const glass = useGlass();
  return (
    <nav
      aria-label="Abas do Financeiro"
      data-glass-host={glass || undefined}
      className={glass ? "abas-vidro relative isolate grid grid-cols-2" : "glass grid grid-cols-2 gap-1 rounded-full p-1"}
    >
      <TabsLens value={active} />
      {TABS.map((t) => (
        <Link
          key={t.id}
          href={`/financeiro?m=${month}${t.id === "equipe" ? "&aba=equipe" : ""}`}
          scroll={false}
          aria-current={active === t.id ? "page" : undefined}
          className={
            glass
              ? "flex min-h-11 items-center justify-center gap-1.5 px-5"
              : `flex min-h-11 items-center justify-center gap-1.5 rounded-full px-5 font-bold ${
                  active === t.id ? "bg-primary text-white" : "text-muted"
                }`
          }
        >
          <TabMark on={active === t.id} />
          <TabLabel>
            <Icon name={t.icon} size={18} />
            {t.label}
          </TabLabel>
        </Link>
      ))}
    </nav>
  );
}
