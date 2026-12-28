import type { Metadata } from "next";
import { connection } from "next/server";
import { and, eq } from "drizzle-orm";
import { Icon } from "@/components/ui/Icon";
import { BotaoLink } from "@/components/ui/Botao";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { paymentsOnline, tenants } from "@/db/schema";
import { isMonth, monthRange, shiftMonth } from "@/features/finance/period";
import { accountView, mpEnabled } from "@/features/payments/accounts";
import { creditTotals, loadStatement } from "@/features/payments/statement";
import { statementTotals } from "@/features/payments/statement-rules";
import { DepositModeCard } from "@/features/payments/ui/DepositModeCard";
import { PaymentRules } from "@/features/payments/ui/PaymentRules";
import { PaymentsMoves } from "@/features/payments/ui/PaymentsMoves";
import { PaymentsTabs, SalonTeamSwitch } from "@/features/payments/ui/PaymentsTabs";
import { isMpFlash } from "@/features/payments/urls";
import { loadTeamPayments, teamPaymentsOn } from "@/features/payroll/team-load";
import { TeamPaymentsTab } from "@/features/payroll/ui/team/TeamPaymentsTab";
import { getWalletSettings } from "@/features/wallet/core";
import { walletGuide } from "@/features/wallet/rules";
import { WalletRulesSheet } from "@/features/wallet/WalletRulesSheet";
import { formatBRL, todayStr } from "@/lib/dates";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Pagamentos" };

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

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Pagamentos (versão A da prancha de 03/12/2026, "Extrato do mês"): tudo do dinheiro que vem dos clientes.
 * Topo = mês e o que entrou; abaixo, Movimentos (extrato do mês) e Configurar (como receber o sinal e as regras),
 * em abas no celular e lado a lado no desktop. Pacotes e promoções continuam em Planos (atalho na configuração).
 * Com a comissão ligada a dona ganha Salão | Equipe (`?aba=equipe`): Equipe é o que o salão paga a cada profissional.
 */
export default async function PagamentosPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string; aba?: string; mp?: string; de?: string }>;
}) {
  await connection(); // o mês padrão e "aguardando x vencido" dependem de agora
  const { m, aba, mp, de } = await searchParams;
  const fromLink = de === "link";
  const now = new Date();
  const today = todayStr(now);
  const ym = isMonth(m) ? m : today.slice(0, 7);
  const { range, label } = monthRange(ym);
  const me = await requireTenantFor("/pagamentos");
  const { tenantId } = me;
  const team = aba === "equipe" ? await loadTeamPayments(me) : null;
  if (team) {
    return (
      <PageShell back wide title="Pagamentos">
        <SalonTeamSwitch current="equipe" />
        <TeamPaymentsTab view={team} />
      </PageShell>
    );
  }
  const hasTeam = await teamPaymentsOn(me);
  const mpOn = mpEnabled();

  const { moves, credit, settings, deposit } = await withTenant(tenantId, async (tx) => {
    const settings = await getWalletSettings(tx);
    const moves = await loadStatement(tx, range, now);
    const credit = await creditTotals(tx);
    if (!mpOn) return { moves, credit, settings, deposit: null };
    const [t] = await tx
      .select({ mode: tenants.depositMode, acceptCard: tenants.acceptCard })
      .from(tenants)
      .where(eq(tenants.id, tenantId));
    const [paid] = await tx
      .select({ id: paymentsOnline.id })
      .from(paymentsOnline)
      .where(and(eq(paymentsOnline.tenantId, tenantId), eq(paymentsOnline.status, "paid")))
      .limit(1);
    return { moves, credit, settings, deposit: { ...t!, account: await accountView(tx), mpPaid: Boolean(paid) } };
  });
  const t = statementTotals(moves);
  const monthName = label.split(" ")[0]?.toLowerCase() ?? "";

  const config = (
    <div className="grid gap-4">
      {deposit ? (
        <DepositModeCard
          settings={settings}
          mode={deposit.mode}
          acceptCard={deposit.acceptCard}
          account={deposit.account}
          mpPaid={deposit.mpPaid}
          flash={isMpFlash(mp) ? mp : null}
          fromLink={fromLink}
        />
      ) : null}
      <PaymentRules settings={settings} />
      <div className="flex justify-center">
        <WalletRulesSheet guide={walletGuide(settings)} className="text-base" />
      </div>
    </div>
  );

  return (
    <PageShell back backDesktop={fromLink} backHref={fromLink ? "/ajustes/agendamento" : undefined} wide title="Pagamentos" subtitle={label}>
      {hasTeam ? <SalonTeamSwitch current="salao" /> : null}
      <nav
        aria-label="Mês"
        className="glass mb-4 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-[1.75rem] px-5 py-2"
      >
        <BotaoLink
          href={`/pagamentos?m=${shiftMonth(ym, -1)}`}
          scroll={false}
          aria-label="Mês anterior"
          className="btn-glass grid size-11 place-items-center rounded-full"
        >
          <Chevron dir="l" />
        </BotaoLink>
        <p className="text-center text-lg font-bold">{label}</p>
        <BotaoLink
          href={`/pagamentos?m=${shiftMonth(ym, 1)}`}
          scroll={false}
          aria-label="Próximo mês"
          className="btn-glass grid size-11 place-items-center rounded-full"
        >
          <Chevron dir="r" />
        </BotaoLink>
      </nav>

      <section
        aria-label="Resumo do mês"
        className="glass mb-4 grid grid-cols-2 gap-x-5 gap-y-4 rounded-[1.75rem] px-5 py-5 lg:grid-cols-[1.5fr_1fr_1fr_1fr] lg:items-end lg:px-7"
      >
        <div className="col-span-2 lg:col-span-1">
          <p className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-muted">
            <Icon name="wallet" size={17} className="text-primary-text" />
            Recebido em {monthName}
          </p>
          <p className={`text-[2.6rem] font-bold leading-tight tabular-nums ${t.receivedCents < 0 ? "text-fail" : "text-ok"}`}>
            {formatBRL(t.receivedCents)}
          </p>
          <p className="text-sm font-semibold text-muted">
            {t.paidCount === 0
              ? "Nenhum pagamento ainda"
              : `${plural(t.paidCount, "pagamento", "pagamentos")}${t.viaMp ? ` · ${t.viaMp} pelo Mercado Pago` : ""}`}
          </p>
        </div>
        <Stat icon="clock" iconCls="text-wait" label="Aguardando" value={formatBRL(t.waitingCents)}>
          {plural(t.waitingCount, "pedido aberto", "pedidos abertos")}
        </Stat>
        <Stat icon="undo" iconCls="text-fail" label="Estornos" value={formatBRL(t.refundCents)}>
          {plural(t.refundCount, "devolução", "devoluções")}
        </Stat>
        <Stat icon="coins" iconCls="text-primary-text" label="Crédito de clientes" value={formatBRL(credit.cents)} wideOnly>
          {plural(credit.clients, "cliente", "clientes")}
        </Stat>
      </section>

      <PaymentsTabs
        initial={aba === "configurar" ? "configurar" : "movimentos"}
        panels={{ movimentos: <PaymentsMoves moves={moves} now={now} />, configurar: config }}
      />
    </PageShell>
  );
}

function Stat({
  icon,
  iconCls,
  label,
  value,
  wideOnly = false,
  children,
}: {
  icon: "clock" | "undo" | "coins";
  iconCls: string;
  label: string;
  value: string;
  wideOnly?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={wideOnly ? "hidden lg:block" : ""}>
      <p className="flex items-center gap-1.5 text-base font-semibold text-muted">
        <Icon name={icon} size={16} className={iconCls} />
        {label}
      </p>
      <p className="text-xl font-bold tabular-nums">{value}</p>
      <p className="text-xs font-semibold text-muted">{children}</p>
    </div>
  );
}
