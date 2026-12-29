import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { EmptyState } from "@/components/feedback/EmptyState";
import { BotaoLink } from "@/components/ui/Botao";
import { getMenuData } from "@/components/nav/menu-data";
import { Icon } from "@/components/ui/Icon";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { listDay, ownerMoneyRows } from "@/features/appointments/core";
import { DepositsNote } from "@/features/finance/DepositsNote";
import { BalancePie } from "@/features/finance/BalancePie";
import { CashSummary } from "@/features/finance/CashSummary";
import { listCustomCategories } from "@/features/finance/categories";
import { catalog } from "@/features/finance/category-ui";
import { ExpenseGroups } from "@/features/finance/ExpenseGroups";
import { FinanceTabs } from "@/features/finance/FinanceTabs";
import { expenseSlices, listExpenses } from "@/features/finance/expenses";
import { NewExpenseSheet } from "@/features/finance/NewExpenseSheet";
import { RecurringCard } from "@/features/finance/RecurringCard";
import { listRecurring } from "@/features/finance/recurring";
import { launchRecurringOnOpen } from "@/features/finance/recurring-run";
import { GoalBar } from "@/features/finance/GoalBar";
import { PageTourGate } from "@/features/tour/PageTourGate";
import { goalProgress } from "@/features/finance/goal";
import { loadGoal } from "@/features/finance/goal-data";
import { isMonth, monthRange, shiftMonth } from "@/features/finance/period";
import { ServicePie } from "@/features/finance/ServicePie";
import { summarize, withSales } from "@/features/finance/summary";
import { paidSales, salesTotals } from "@/features/sales/core";
import { byMonth, monthsUpTo, noShows, topClients } from "@/features/finance/insights";
import { MonthlyBars } from "@/features/finance/MonthlyBars";
import { splitPayments } from "@/features/finance/payments";
import { cashInRange, feesInRange, getWalletSettings } from "@/features/wallet/core";
import { walletGuide } from "@/features/wallet/rules";
import { WalletRulesSheet } from "@/features/wallet/WalletRulesSheet";
import { formatBRL, todayStr } from "@/lib/dates";
import { requireTenantFor } from "@/lib/tenant";
import { TeamSection, TeamSkeleton } from "./TeamSection";

export const metadata: Metadata = { title: "Financeiro" };

// grid-cols-1 = minmax(0,1fr): sem isso a coluna "auto" cresce até o texto mais longo e a tela passa da largura no celular
const card = "glass grid min-w-0 grid-cols-1 gap-3 rounded-[1.75rem] px-5 py-4";
const h2 = "text-sm font-bold uppercase tracking-wide text-muted";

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

export default async function FinanceiroPage({ searchParams }: PageProps<"/financeiro">) {
  await connection(); // o mês padrão depende de hoje
  const { m, aba, p, abrir } = await searchParams;
  const today = todayStr();
  const ym = isMonth(m) ? m : today.slice(0, 7);
  const { range, dates, label } = monthRange(ym);
  const me = await requireTenantFor("/financeiro");
  const { tenantId } = me;
  // Abas só para a dona com 2+ profissionais ativas (mesma regra do item Gestão no menu)
  const showTabs = me.role === "owner" && (await getMenuData()).activePros >= 2;
  const onTeam = showTabs && aba === "equipe";
  const monthHref = (n: number) => `/financeiro?m=${shiftMonth(ym, n)}${onTeam ? "&aba=equipe" : ""}`;

  const monthNav = (
    <nav
      aria-label="Mês"
      className="glass grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-[1.75rem] px-5 py-2"
    >
      <BotaoLink
        href={monthHref(-1)}
        scroll={false}
        aria-label="Mês anterior"
        className="btn-glass grid size-11 place-items-center rounded-full"
      >
        <Chevron dir="l" />
      </BotaoLink>
      <p className="text-center font-bold">{label}</p>
      <BotaoLink
        href={monthHref(1)}
        scroll={false}
        aria-label="Próximo mês"
        className="btn-glass grid size-11 place-items-center rounded-full"
      >
        <Chevron dir="r" />
      </BotaoLink>
    </nav>
  );
  const header = showTabs ? (
    <div className="mb-4 grid grid-cols-1 gap-3 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center">
      <FinanceTabs active={onTeam ? "equipe" : "despesas"} month={ym} />
      {monthNav}
    </div>
  ) : (
    <div className="mb-4">{monthNav}</div>
  );

  if (onTeam)
    return (
      <PageShell wide title="Financeiro" subtitle={label}>
        {header}
        <Suspense fallback={<TeamSkeleton />}>
          <TeamSection me={me} month={ym} initialPro={typeof p === "string" ? p : null} />
        </Suspense>
      </PageShell>
    );
  // Tablet/desktop: os 6 meses até o escolhido (uma consulta para o período todo)
  const months = monthsUpTo(ym, 6);
  const first = monthRange(months[0]);
  // Mês atual: garante as despesas fixas do mês mesmo se o worker não rodou na virada
  if (ym === today.slice(0, 7)) await launchRecurringOnOpen(tenantId);
  const { rows, spent, history, historySpent, sales, cash, fees: ledgerFees, saleFees, policy, fixed, custom, goal } = await withTenant(
    tenantId,
    async (tx) => ({
      rows: ownerMoneyRows(await listDay(tx, range)), // quem aluga fica fora: o dinheiro dos clientes dela é dela (D1)
      cash: await cashInRange(tx, range),
      fees: await feesInRange(tx, range),
      saleFees: (await salesTotals(tx, range)).feeCents,
      sales: await paidSales(tx, [first.range[0], range[1]]),
      policy: await getWalletSettings(tx),
      spent: await listExpenses(tx, dates[0], dates[1]),
      history: ownerMoneyRows(await listDay(tx, [first.range[0], range[1]])),
      historySpent: await listExpenses(tx, first.dates[0], dates[1]),
      fixed: await listRecurring(tx),
      custom: await listCustomCategories(tx),
      goal: await loadGoal(tx, today),
    }),
  );
  const fees = ledgerFees + saleFees;
  const productsIn = (month: string) =>
    sales.filter((v) => todayStr(v.paidAt).startsWith(month)).reduce((t, v) => t + v.cents, 0);
  const molds = Object.fromEntries(fixed.map((f) => [f.id, f.amountCents]));
  const points = byMonth(months, history, historySpent).map((pt) => ({ ...pt, received: pt.received + productsIn(pt.ym) }));
  const prev = points[points.length - 2];
  const top = topClients(rows);
  const missed = noShows(rows);
  const s = summarize(rows);
  const pay = splitPayments(rows);
  const spentCents = spent.reduce((t, e) => t + e.amountCents, 0);
  const money = withSales(s.received, productsIn(ym), spentCents);
  const goalState = goal.goalCents
    ? goalProgress({
        goalCents: goal.goalCents,
        earnedCents: money.earnedCents,
        doneCount: s.doneCount,
        fallbackTicketCents: goal.fallbackTicketCents,
      })
    : null;
  const balance = money.balanceCents;
  const thisMonth = ym === today.slice(0, 7);
  const sheetDate = thisMonth ? today : dates[0];
  const offerGoal = thisMonth && !goalState;
  const ticket = (
    <p className="text-xs font-bold text-muted">
      Ticket médio <span className="text-sm tabular-nums text-fg">{formatBRL(s.averageCents)}</span>
    </p>
  );

  return (
    <>
      <PageShell wide title="Financeiro" subtitle={label}>
        {header}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
          <section aria-label="Resumo" data-tour="fin-resumo" className={`${card} lg:col-span-2`}>
            <div>
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
                <Icon name="wallet" size={16} className="text-primary-text" />
                Saldo do mês
              </p>
              <p className={`text-3xl font-bold tabular-nums ${balance < 0 ? "text-fail" : ""}`}>
                {formatBRL(balance)}
              </p>
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2 lg:items-center lg:gap-8">
              <BalancePie key={ym} receivedCents={money.earnedCents} spentCents={spentCents} />
              <div className="grid min-w-0 grid-cols-1 gap-3">
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <dt className="flex items-center gap-1 text-xs font-bold text-muted">
                      <Icon name="arrowUp" size={14} className="text-ok" />
                      Ganhos
                    </dt>
                    <dd className="font-bold tabular-nums">{formatBRL(money.earnedCents)}</dd>
                    {money.productsCents > 0 ? (
                      <dd className="text-xs font-semibold text-muted">
                        Serviços <span className="tabular-nums">{formatBRL(money.servicesCents)}</span> · Produtos{" "}
                        <span className="tabular-nums">{formatBRL(money.productsCents)}</span>
                      </dd>
                    ) : null}
                    {/* Ganhos segue bruto; taxas e líquido só aparecem quando houve taxa de cartão no mês (taxa real cobrada no mês, pela data do pagamento; pode incluir sinal de atendimento ainda não concluído) */}
                    {fees !== 0 ? (
                      <>
                        <dd className="text-xs font-semibold text-muted">
                          Taxas do cartão{" "}
                          <span className="tabular-nums">
                            {fees > 0 ? "-" : "+"}
                            {formatBRL(Math.abs(fees))}
                          </span>
                        </dd>
                        <dd className="text-xs font-bold">
                          Líquido <span className="tabular-nums">{formatBRL(money.earnedCents - fees)}</span>
                        </dd>
                      </>
                    ) : null}
                    {prev ? (
                      <dd className="hidden text-xs font-semibold text-muted md:block">
                        mês anterior {formatBRL(prev.received)}
                      </dd>
                    ) : null}
                  </div>
                  <div>
                    <dt className="flex items-center gap-1 text-xs font-bold text-muted">
                      <Icon name="forecast" size={14} className="text-primary-text" />A receber
                    </dt>
                    <dd className="font-bold tabular-nums">{formatBRL(s.pending)}</dd>
                  </div>
                </dl>
                <DepositsNote cents={pay.advanceCents} />
                {/* A meta é do mês corrente: em mês passado ou futuro a barra não faz sentido. Sem meta, o link divide a linha com o ticket. */}
                {offerGoal ? (
                  <div className="flex flex-wrap items-center justify-between gap-x-3">
                    <GoalBar goalCents={null} progress={null} offer />
                    {ticket}
                  </div>
                ) : (
                  <>
                    {ticket}
                    {thisMonth ? <GoalBar goalCents={goal.goalCents} progress={goalState} offer /> : null}
                  </>
                )}
              </div>
            </div>
          </section>

          {/* Logo abaixo do saldo: lançar despesa é a ação principal da tela */}
          <div data-tour="fin-despesa" className="lg:col-span-2">
            <NewExpenseSheet date={sheetDate} today={today} categories={custom} openFromUrl />
          </div>

          {/* Coluna da esquerda (tablet/desktop): evolução, quem mais trouxe e faltas */}
          <div className="hidden min-w-0 grid-cols-1 gap-4 md:grid">
            <section aria-labelledby="seis-meses" className={card}>
              <h2 id="seis-meses" className={h2}>
                Últimos 6 meses
              </h2>
              <MonthlyBars points={points} current={ym} />
            </section>

            <section aria-labelledby="top-clientes" className={card}>
              <h2 id="top-clientes" className={h2}>
                Quem mais trouxe no mês
              </h2>
              {top.length === 0 ? (
                <p className="py-2 text-sm font-semibold text-muted">Nenhum atendimento concluído nesse mês.</p>
              ) : (
                <ol className="divide-y divide-line">
                  {top.map((c, i) => (
                    <li key={c.id} className="flex items-center gap-3 py-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-soft text-sm font-bold text-primary-text">
                        {i + 1}
                      </span>
                      <p className="min-w-0 flex-1 truncate font-bold">
                        {c.name}
                        <span className="block text-xs font-semibold text-muted">
                          {c.visits} {c.visits === 1 ? "visita" : "visitas"}
                        </span>
                      </p>
                      <span className="font-bold tabular-nums">{formatBRL(c.cents)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section aria-labelledby="faltas" className={card}>
              <h2 id="faltas" className={h2}>
                Faltas no mês
              </h2>
              {missed.pct === null ? (
                <p className="py-2 text-sm font-semibold text-muted">Nada aconteceu ainda nesse mês.</p>
              ) : (
                <div className="flex items-end gap-6">
                  <p>
                    <span className={`block text-3xl font-bold tabular-nums ${missed.pct >= 10 ? "text-wait" : ""}`}>
                      {missed.pct}%
                    </span>
                    <span className="text-xs font-semibold text-muted">
                      {missed.count} {missed.count === 1 ? "falta" : "faltas"} entre os atendimentos que já passaram
                    </span>
                  </p>
                  {missed.lostCents > 0 ? (
                    <p className="ml-auto text-right">
                      <span className="block font-bold tabular-nums text-fail">{formatBRL(missed.lostCents)}</span>
                      <span className="text-xs font-semibold text-muted">deixou de entrar</span>
                    </p>
                  ) : null}
                </div>
              )}
            </section>
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-4">
            <section aria-labelledby="fixas" className={card}>
              <RecurringCard rows={fixed} today={today} viewing={ym} categories={custom} />
            </section>

            <section aria-labelledby="pagamentos" className={card}>
              <div className="flex items-center gap-2">
                <h2 id="pagamentos" className={`${h2} flex-1`}>
                  Pagamentos dos clientes
                </h2>
                <WalletRulesSheet guide={walletGuide(policy)} className="-my-2 -mr-2" />
              </div>
              <CashSummary
                cashCents={cash + money.productsCents}
                toPayCents={pay.toPayCents}
                toPayCount={pay.toPay.length}
                advanceCents={pay.advanceCents}
                month={ym}
              />
            </section>

            <section aria-labelledby="por-servico" className={card}>
              <h2 id="por-servico" className={h2}>
                {s.received > 0 || s.forecast === 0 ? "Ganhos por serviço" : "Previsto por serviço"}
              </h2>
              {s.received > 0 ? (
                <ServicePie slices={s.slices} total={s.received} label="recebido" />
              ) : s.forecast > 0 ? (
                <>
                  <ServicePie slices={s.forecastSlices} total={s.forecast} label="previsto" />
                  <p className="text-center text-xs font-semibold text-muted">
                    Ainda não há atendimento concluído. Mostrando o que está agendado no mês.
                  </p>
                </>
              ) : (
                <EmptyState
                  icon="coins"
                  title="Nada recebido nesse mês"
                  description="O ganho conta os atendimentos marcados como concluídos na agenda."
                />
              )}
            </section>

            {/* Gráfico + acordeão por categoria num cartão só: com muitas despesas a tela não vira uma lista sem fim */}
            <section aria-labelledby="lancamentos" className={card}>
              <div className="flex items-baseline gap-2">
                <h2 id="lancamentos" className={`${h2} flex-1`}>
                  Despesas do mês
                </h2>
                {spent.length ? (
                  <span className="text-xs font-semibold text-muted">
                    {spent.length} {spent.length === 1 ? "lançamento" : "lançamentos"}
                  </span>
                ) : null}
              </div>
              {spentCents === 0 ? (
                <p className="py-4 text-center text-sm font-semibold text-muted">Nenhuma despesa lançada nesse mês.</p>
              ) : (
                <>
                  <ServicePie
                    slices={expenseSlices(spent, catalog(custom))}
                    total={spentCents}
                    label="despesa"
                    palette="expense"
                    legend={false}
                  />
                  <ExpenseGroups rows={spent} molds={molds} categories={custom} today={today} />
                </>
              )}
            </section>
          </div>
        </div>
      </PageShell>
      <Suspense fallback={null}>
        <PageTourGate id="financeiro" quiet={abrir !== undefined} />
      </Suspense>
    </>
  );
}
