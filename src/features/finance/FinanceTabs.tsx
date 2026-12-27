"use client";

import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { AbasLink } from "@/components/ui/AbasLink";
import { useGlass } from "@/features/glass/useGlass";

export type FinanceTab = "despesas" | "equipe";

const TABS = [
  { id: "despesas", label: "Despesas", icon: "wallet" },
  { id: "equipe", label: "Equipe", icon: "users" },
] as const;

/** Abas do Financeiro no plano com equipe. São links: cada aba carrega só os próprios números. */
export function FinanceTabs({ active, month }: { active: FinanceTab; month: string }) {
  const glass = useGlass();
  const abas = TABS.map((t) => ({
    ...t,
    href: `/financeiro?m=${month}${t.id === "equipe" ? "&aba=equipe" : ""}`,
    children: (
      <>
        <Icon name={t.icon} size={18} />
        {t.label}
      </>
    ),
  }));
  return (
    <nav aria-label="Abas do Financeiro" className={glass ? undefined : "glass grid grid-cols-2 gap-1 rounded-full p-1"}>
      {glass ? (
        <AbasLink active={active} abas={abas} className="flex" />
      ) : (
        abas.map((t) => (
          <Link
            key={t.id}
            href={t.href}
            scroll={false}
            aria-current={active === t.id ? "page" : undefined}
            className={`flex min-h-11 items-center justify-center gap-1.5 rounded-full px-5 font-bold ${
              active === t.id ? "bg-primary text-white" : "text-muted"
            }`}
          >
            {t.children}
          </Link>
        ))
      )}
    </nav>
  );
}
