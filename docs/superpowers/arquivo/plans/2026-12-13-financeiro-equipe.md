# Financeiro do Empresa: abas Despesas e Equipe — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native, um Sonnet só, SEM revisor extra por decisão do usuário em 13/12). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** No plano Empresa, o Financeiro ganha as abas Despesas (o atual) e Equipe (dinheiro feito por profissional, lista à esquerda + painel à direita; folha no celular).

**Architecture:** Sem tabela nem migration. Um loader server-side (`loadTeamFinance`) reúne `commissionsInRange` (mês e mês anterior) + 2 consultas novas (por semana, por serviço) e uma função pura monta o `TeamFinanceView`. A página `/financeiro` decide se mostra abas; a aba Equipe é um componente cliente que troca a seleção sem refetch (`history.replaceState`).

**Tech Stack:** Next.js (app router, RSC), Drizzle `sql` em `withTenant`, Tailwind v4, vaul (`AdaptiveSheet`), Vitest (unit + `tests/db` com Postgres real), Playwright.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-13-financeiro-equipe-design.md` (copiar de `/mnt/project-files/financeiro-equipe/`), prancha `prancha-financeiro-equipe.html` (mesma pasta). Ler os dois antes de começar.

## Global Constraints
- Base: worktree novo a partir de `origin/claude/empresa` (branch `claude/financeiro-equipe`), PR para `claude/empresa`. NUNCA main. Nada de migration.
- PC do usuário (`C:\Users\ferna\Desktop\WebCode\Projetos\`), banco só de teste (`_test`, docker 55440); `.env.local` = PRODUÇÃO, nunca usar.
- Dinheiro sempre em centavos; exibir com `formatBRL`.
- Abas só para dona (`me.role === "owner"`) com `activePros >= 2` (`getMenuData()`).
- Textos pt-BR neutros, iguais à prancha: "Despesas", "Equipe", "Faturado pela equipe em <mês>", "Fica para o estabelecimento", "Parte da equipe"/"Parte dela", "Ticket médio", "Faturado por semana", "Serviços que mais rendem"/"Serviços que ela mais faz", "Ver atendimentos dela", "Ver na Gestão", "Ocupação e faltas na Gestão", "Pagar a equipe em Pagamentos", "Ligue a comissão em Recursos para ver quanto fica para o estabelecimento", "Os números aparecem quando os atendimentos forem concluídos".
- Fonte >= 16px em toques; alvos >= 44px; `grid-cols-1` no celular; motion respeita `prefers-reduced-motion`.
- Antes de encerrar: `npm run typecheck`, `npm run lint`, `npm test`, e2e do Financeiro, `graphify update .`, ficha `docs/modulos/financeiro.md` atualizada.

## Review Focus
- Profissional **inativa** com atendimentos no mês aparece (commissionsInRange já traz); inativa sem nada não aparece.
- **Aluguel**: fica = `rentCents`, parte dela = recebido − aluguel (pode ser negativo se não faturou o aluguel: mostrar o valor negativo em vermelho, sem quebrar a barra: barra usa max(0, …)).
- **Dona** (`ownerProfessionalOf`) entra como "Você": parte 0, fica = recebido.
- `?p=` de outro salão/inválido → Todos (nunca vaza: dados vêm só do salão via `withTenant`).
- Mês sem nenhum concluído → estado vazio, sem divisão por zero em % e ticket (`null` → "—").

---

### Task 1: Consultas por semana e por serviço

**Files:**
- Create: `src/features/finance/team/queries.ts`
- Test: `tests/db/finance-team.test.ts` (padrão de `tests/db/management.test.ts`: `describe.skip` sem `DATABASE_URL`)

**Interfaces:**
- Produces:
  - `weeklyRevenue(tx: Tx, [from, to]: [Date, Date]): Promise<{ professionalId: string; week: 0|1|2|3|4; cents: number }[]>` — base = `paidCentsOf(a.id)` dos `done` (importar de `@/features/wallet/core`, igual a `commissionsInRange`); `week = least(floor((dia_local - 1) / 7), 4)` com dia no fuso America/Sao_Paulo.
  - `serviceRevenue(tx: Tx, [from, to]: [Date, Date], professionalId?: string): Promise<{ serviceId: string; name: string; cents: number; count: number }[]>` — `done` agrupado por `s.id` (nome atual), ordenado por cents desc, sem limite (o corte é na função pura). Sinal retido de falta NÃO entra no gráfico nem nos serviços (só no faturado): diferença pequena, aceita.

- [ ] **Step 1: Write the failing test** — salão com Bia e Carla, serviço A e B; Bia: done dia 3 pago 10000 (A), done dia 9 pago 5000 (B), no_show dia 10; Carla: done dia 30 pago 7000 (A). Assert:
  - `weeklyRevenue` → `[{bia,0,10000},{bia,1,5000},{carla,4,7000}]` (ordem livre: comparar com `expect.arrayContaining` + length 3).
  - `serviceRevenue(NOV)` → A `{cents:17000,count:2}` antes de B `{5000,1}`; `serviceRevenue(NOV, bia)` → A 10000, B 5000.
  - Atendimento de outro salão não entra.
- [ ] **Step 2:** `npx vitest run tests/db/finance-team.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** Implementar as duas funções em `queries.ts` (`import "server-only"` não, para o teste de banco importar; seguir `management/queries.ts`).
- [ ] **Step 4:** Mesmo comando → PASS.
- [ ] **Step 5:** Commit `feat(financeiro): consultas de faturado por semana e por serviço`.

### Task 2: Regra pura do painel

**Files:**
- Create: `src/features/finance/team/core.ts`
- Test: `tests/unit/finance-team-core.test.ts`

**Interfaces:**
- Consumes: `CommissionRow` (`@/features/team/commission`), saídas da Task 1.
- Produces:
```ts
export type TeamPro = {
  professionalId: string; name: string; color: string; bond: Bond; isOwner: boolean; active: boolean;
  services: number; receivedCents: number;
  shareCents: number | null;      // null: dona ou comissão desligada
  salonCents: number | null;      // null: comissão desligada
  rentCents: number;              // 0 fora do aluguel
  ticketCents: number | null;     // null sem atendimento
  sharePct: number;               // participação no faturado do mês, 0..100 inteiro
  prevReceivedCents: number;
  weeks: number[];                // 5 posições (centavos)
  topServices: { name: string; cents: number; count: number }[]; // top 3
};
export type TeamFinanceView = {
  ym: string; label: string; commissionEnabled: boolean;
  weekLabels: string[];           // ["1–7","8–14","15–21","22–28","29–<último dia>"]; mês de 28 dias = só 4 faixas
  total: { receivedCents: number; shareCents: number | null; salonCents: number | null; ticketCents: number | null;
           prevReceivedCents: number; prevTicketCents: number | null; services: number; weeks: number[];
           topServices: { name: string; cents: number; count: number }[] }; // top 4
  teamWeekAvg: number[];          // por semana: total da semana / nº de profissionais com faturado > 0 na semana (0 se nenhuma)
  pros: TeamPro[];                // ordenado por receivedCents desc, empate por nome
};
export function buildTeamView(input: {
  ym: string; label: string; commissionEnabled: boolean; ownerProfessionalId: string | null;
  rows: CommissionRow[]; prevRows: CommissionRow[];
  meta: Map<string, { color: string | null; active: boolean }>;
  weekly: Awaited<ReturnType<typeof weeklyRevenue>>;
  services: { all: ServiceRev[]; byPro: Map<string, ServiceRev[]> };
}): TeamFinanceView;
export function weekLabelsOf(ym: string): string[];
```
Regras: dona → `shareCents null`, `salonCents = receivedCents`, `rentCents 0`. Aluguel → `salonCents = rentCents`, `shareCents = receivedCents - rentCents`. Demais → `shareCents = professionalCents`, `salonCents = salonCents`. Comissão desligada → `shareCents` e `salonCents` null em todos e no total. `ticketCents = services ? round(received/services) : null`. Cor nula → `"lav"`.

- [ ] **Step 1: Write the failing tests** (`buildTeamView` com linhas fabricadas):
  - comissão 40%: received 712000 → share 284800, salon 427200; total soma share+salon = received.
  - aluguel: received 376000, rent 80000 → salon 80000, share 296000.
  - dona: share null, salon = received.
  - comissão desligada: total.shareCents null e salonCents null.
  - ordenação por received desc; sharePct soma ≈ 100 (arredondamento: diferença ≤ 1 por linha).
  - mês sem concluídos: ticket null, sharePct 0, sem NaN.
  - `weekLabelsOf("2026-12")` → 5 faixas terminando "29–31"; `weekLabelsOf("2026-02")` → 4 faixas; `"2028-02"` → 5ª = "29–29".
  - `teamWeekAvg` com 2 profissionais na semana 0 (10000 e 6000) → 8000.
- [ ] **Step 2:** `npx vitest run tests/unit/finance-team-core.test.ts` → FAIL.
- [ ] **Step 3:** Implementar `buildTeamView` e `weekLabelsOf`.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(financeiro): regra pura da aba Equipe`.

### Task 3: Loader `loadTeamFinance`

**Files:**
- Create: `src/features/finance/team/load.ts` (`import "server-only"`)
- Modify: `tests/db/finance-team.test.ts` (novo `it`)

**Interfaces:**
- Consumes: Tasks 1-2; `commissionsForMonth` (`@/features/team/commission`, chamar SEM `ownerProfessionalId` para a dona vir na lista), `ownerProfessionalOf` (`@/features/team/commission-server`), `getFeatures` (`@/features/salon/features`), `monthRange`/`shiftMonth` (`@/features/finance/period`).
- Produces: `loadTeamFinance(me: { tenantId: string; role: string }, ym: string): Promise<TeamFinanceView>` — lança `Error("FORBIDDEN")` se `me.role !== "owner"`. Tudo dentro de um `withTenant`. `meta` vem de `select id, color, active from professionals`.

- [ ] **Step 1: Failing test:** com o salão da Task 1 (Bia comissão 40%, Carla aluguel 80000/mês, dona com 1 concluído pago 3000): `loadTeamFinance({tenantId:T, role:"owner"}, "2026-11")` → `pros` contém Bia (share 6000 de received 15000), Carla (salon 80000 se teve dia trabalhado), "dona" com `isOwner true`; `role:"admin"` rejeita com FORBIDDEN; com `commission_enabled=false` → `total.shareCents === null`.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(financeiro): loader da aba Equipe`.

### Task 4: UI da aba Equipe

**Files:**
- Create: `src/features/finance/team/ui/TeamTab.tsx` (client: seleção, layout lg 2 colunas / celular lista + folha), `TeamList.tsx`, `TeamPanel.tsx` (painel Todos e profissional, mesmo componente com `pro?: TeamPro`), `WeeklyBars.tsx` (barras empilhadas ou única + linha média; `role="img"` + tabela `sr-only`), `TeamProSheet.tsx` (celular, `Drawer` + `AdaptiveSheet` como `management/ui/ProSheet.tsx`).
- Test: `tests/unit/finance-team-tab.test.tsx` (padrão de `tests/unit/management-view.test.tsx`)

**Interfaces:**
- Consumes: `TeamFinanceView`, `TeamPro` (Task 2); `appointmentsHref` de `@/features/management/ui/ProSheet` para "Ver atendimentos dela" (passar `{from: primeiro dia, to: primeiro dia do mês seguinte}`); cor via `SERVICE_COLORS`/`Dot` como a Gestão usa.
- Produces: `<TeamTab view={TeamFinanceView} initialPro={string | null} />`.

Comportamento: clique na linha → `setSelected(id)` + `history.replaceState(null, "", url com aba=equipe&p=id)`; "Todos" remove `p`. No `lg+` painel à direita com fade 150 ms; abaixo de `lg` abre `TeamProSheet`. "✕ Voltar para Todos" no painel da profissional. Comissão desligada: sem barra de divisão nem "Parte…", com aviso + link `/recursos`. Vazio (`total.services === 0`): mascote pequeno (`EmptyState` de `@/components/feedback/EmptyState`) + texto da spec. Valores negativos em `text-fail`.

- [ ] **Step 1: Failing tests:**
  - renderiza "Faturado pela equipe em dezembro" e "R$ 18.430,00"-equivalente do total fabricado.
  - clicar "Bia" mostra "Faturou em dezembro", "Parte dela" e o botão "Ver atendimentos dela" com href `/agendamentos?profissional=<id>&de=2026-12-01&ate=2026-12-31`.
  - `initialPro` inexistente → painel Todos.
  - comissão desligada → não existe "Parte da equipe"; existe link "/recursos".
  - `total.services === 0` → texto "Os números aparecem quando os atendimentos forem concluídos".
- [ ] **Step 2:** → FAIL. **Step 3:** implementar seguindo a prancha (classes `glass`, raios e espaçamentos do Financeiro atual). **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(financeiro): aba Equipe (lista, painel e folha)`.

### Task 5: Abas na página `/financeiro`

**Files:**
- Create: `src/features/finance/FinanceTabs.tsx` (segmented com `Link`s, `aria-current`, ícones `Icon`), `src/app/(app)/financeiro/TeamSection.tsx` (server: chama `loadTeamFinance`, envolve em `Suspense` com esqueleto e `ErrorBoundary`-like: em erro mostra "Não deu para carregar os números" + botão "Tentar de novo" que faz `router.refresh()`).
- Modify: `src/app/(app)/financeiro/page.tsx`: ler `aba` e `p`; `const showTabs = me.role === "owner" && (await getMenuData()).activePros >= 2`; com abas, a linha do topo vira `[FinanceTabs | navegação do mês]` (`grid lg:grid-cols-[auto_1fr]`); os links de mês preservam `aba`/`p`; `aba=equipe` renderiza `TeamSection` no lugar do conteúdo atual (sem rodar as consultas de despesas); sem abas, página idêntica a hoje.
- Test: `tests/e2e/financeiro.spec.ts` (novo caso, usando ajudantes de `tests/e2e/salao.ts`)

- [ ] **Step 1: Failing e2e:** dona com 2 profissionais e 1 concluído pago: abre `/financeiro` → vê abas "Despesas" e "Equipe"; clica Equipe → URL tem `aba=equipe`, vê "Faturado pela equipe"; clica na profissional → URL tem `p=`; recarrega → painel dela continua; troca de mês mantém `aba=equipe`. Conta Individual (1 profissional) → sem abas.
- [ ] **Step 2:** `npx playwright test tests/e2e/financeiro.spec.ts --trace off` → FAIL.
- [ ] **Step 3:** implementar. **Step 4:** → PASS (e os casos antigos do arquivo continuam verdes).
- [ ] **Step 5:** Commit `feat(financeiro): abas Despesas e Equipe no plano Empresa`.

### Task 6: Fechar

- [ ] Atualizar `docs/modulos/financeiro.md` (seção "Aba Equipe (13/12)": arquivos, regra do faturado = base da comissão, quem vê, ligações com team/management/payroll) e a linha do Financeiro em `docs/modulos/README.md`.
- [ ] Copiar spec e plano para `docs/superpowers/specs/` e `docs/superpowers/plans/`.
- [ ] `npm run typecheck && npm run lint && npm test` → tudo verde; `graphify update .`.
- [ ] Commit `docs(financeiro): ficha da aba Equipe`, push `claude/financeiro-equipe`, PR draft para `claude/empresa` com prints desktop/celular (deviceScaleFactor 2) das telas Todos, Bia e folha.
