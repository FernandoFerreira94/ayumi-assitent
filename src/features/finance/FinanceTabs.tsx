import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

export type FinanceTab = "despesas" | "equipe";

const TABS = [
  { id: "despesas", label: "Despesas", icon: "wallet" },
  { id: "equipe", label: "Equipe", icon: "users" },
] as const;

/** Abas do Financeiro no plano com equipe. São links: cada aba carrega só os próprios números. */
export function FinanceTabs({ active, month }: { active: FinanceTab; month: string }) {
  return (
    <nav aria-label="Abas do Financeiro" className="glass grid grid-cols-2 gap-1 rounded-full p-1">
      {TABS.map((t) => (
        <Link
          key={t.id}
          href={`/financeiro?m=${month}${t.id === "equipe" ? "&aba=equipe" : ""}`}
          scroll={false}
          aria-current={active === t.id ? "page" : undefined}
          className={`flex min-h-11 items-center justify-center gap-1.5 rounded-full px-5 font-bold ${
            active === t.id ? "bg-primary text-white" : "text-muted"
          }`}
        >
          <Icon name={t.icon} size={18} />
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
