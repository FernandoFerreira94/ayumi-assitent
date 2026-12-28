# Pizza no saldo do mês: desenho e plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Um Sonnet executa e se autocheca, sem 2º revisor. Copie este arquivo para `docs/superpowers/plans/2026-12-28-pizza-saldo.md` no primeiro commit.

**Goal:** no Financeiro, o cartão "Saldo do mês" mostra uma pizza com quanto dos ganhos virou despesa e quanto sobrou.

**Architecture:** regra pura em `balance-pie.ts`, desenho em `BalancePie.tsx` (cliente, só pelo toque) e troca do miolo do cartão em `page.tsx`. Sem migration, sem consulta nova, sem dependência.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, Vitest, Playwright.

**Spec:** este arquivo + prancha aprovada pelo dono em 28/12 (opção B), coluna "B. Pizza" de `/mnt/project-files/financeiro-graficos/prancha-financeiro-graficos.html` (código legível em `fonte.html`, função `corpo`, ramo `pizza`; imagens `resumo.png` e `meses-dificeis.png`).

## Approaches
- A. Barra (era a recomendada): serve em qualquer mês. Não escolhida.
- **B. Pizza (escolha do dono):** mostra a sobra de relance. Não representa saldo negativo, por isso os estados abaixo.
- C. Coluna de 6 meses: evolução. Não escolhida; já existe no computador.

## Global Constraints
- Leia `docs/regras-ui.md` e `docs/modulos/financeiro.md` antes.
- Vale para todos: o dono aprovou, então **sem** `useGlassPreview`.
- Cores: ganhos/sobrou `#6250d6`, despesas `#b3402f` (as de `MonthlyBars`), anel vazio `var(--soft)`. Texto sempre em `fg`/`muted`, nunca na cor da fatia.
- Nada some do cartão: Ganhos, Taxas do cartão, Líquido, "mês anterior" (md+), Despesas, A receber, Ticket médio e meta continuam. "Sobrou" = saldo **bruto** (ganhos − despesas), igual ao número grande.
- Mantém `aria-label="Resumo"` e `data-tour="fin-resumo"` na seção.
- Texto fixo: "Sobrou", "Despesas", centro "sobrou"/"despesas", "Passou", "Sem movimento", "As despesas passaram dos ganhos em R$ X."

## Review Focus
1. Despesas maiores que os ganhos: anel todo vermelho, "Passou" e o aviso; nunca porcentagem acima de 100 nem fatia negativa.
2. Despesa sem nenhum ganho: mesmo estado "Passou", sem divisão por zero.
3. Despesa muito pequena (R$ 1 em R$ 1.000): a porcentagem não mostra 100% com despesa lançada.
4. Mês com taxa de cartão: Taxas e Líquido seguem abaixo de Ganhos.
5. Valor alto em tela de 320 px (R$ 123.456,78): legenda não estoura a largura.

### Task 1: Regra e desenho

**Files:** Create `src/features/finance/balance-pie.ts`, `src/features/finance/BalancePie.tsx`, `src/features/finance/chart-colors.ts` (`INCOME`, `EXPENSE`; `MonthlyBars.tsx` passa a importar daqui). Test: `tests/unit/finance-balance-pie.test.tsx`.

**Interfaces — Produces:**
- `balancePie(receivedCents: number, spentCents: number): { state: "empty" | "over" | "split"; leftCents: number; leftPct: number; spentPct: number; overCents: number }`
- `<BalancePie receivedCents={number} spentCents={number} />`

- [ ] **Step 1: testes que falham**

```ts
expect(balancePie(428000, 165000)).toEqual({ state: "split", leftCents: 263000, leftPct: 61, spentPct: 39, overCents: 0 });
expect(balancePie(32500, 0)).toMatchObject({ state: "split", leftPct: 100, spentPct: 0 });
expect(balancePie(100000, 100)).toMatchObject({ leftPct: 99, spentPct: 1 });      // nunca 100% com despesa
expect(balancePie(100000, 99900)).toMatchObject({ leftPct: 1, spentPct: 99 });    // nunca 0% com sobra
expect(balancePie(100000, 100000)).toMatchObject({ state: "split", leftPct: 0, spentPct: 100 });
expect(balancePie(120000, 154000)).toMatchObject({ state: "over", leftCents: 0, overCents: 34000 });
expect(balancePie(0, 5000)).toMatchObject({ state: "over", overCents: 5000 });
expect(balancePie(0, 0)).toMatchObject({ state: "empty" });
```
Componente (testing-library): com 428000/165000 aparece "61%" e "sobrou"; clicar no botão `/Despesas/` troca para "39%" e `aria-pressed="true"`, clicar de novo volta; com 120000/154000 aparece "Passou" e `/As despesas passaram dos ganhos em R\$\s340,00\./`; com 0/0 aparece "Sem movimento" e nenhum aviso.

- [ ] **Step 2:** `pnpm vitest run tests/unit/finance-balance-pie.test.tsx`. Esperado: falha por módulo inexistente.
- [ ] **Step 3: implementar.** SVG 148×148, anel com `circle` + `stroke-dasharray` (raio 58, traço 22, vão de 2,5 entre fatias só quando há duas), medida pela proporção real, não pela porcentagem arredondada. `role="img"` com `aria-label` dizendo os dois valores. Ao lado, dois botões de legenda (quadradinho de cor, nome, valor em `formatBRL`), altura mínima 44 px. Tocar na fatia ou na legenda mostra aquela porcentagem no centro e apaga a outra para 35%. Nos estados `over` e `empty` os itens da legenda não são botões. Transição de opacidade respeita `prefers-reduced-motion`.
- [ ] **Step 4:** o mesmo comando passa.
- [ ] **Step 5:** commit `feat(financeiro): pizza do saldo do mês`.

### Task 2: No cartão, conferência e PR

**Files:** Modify `src/app/(app)/financeiro/page.tsx` (seção "Resumo"), `docs/modulos/financeiro.md`. Test: `tests/e2e/financeiro.spec.ts`.

**Interfaces — Consumes:** `<BalancePie receivedCents={s.received} spentCents={spentCents} />`.

- [ ] **Step 1: e2e que falha.** No teste "o previsto da agenda abre o Financeiro…": antes de lançar, a região "Resumo" contém "Sem movimento"; depois de lançar R$ 150,00 de Aluguel sem ganhos, contém "Passou" e `/As despesas passaram dos ganhos em R\$\s150,00\./`.
- [ ] **Step 2: trocar o miolo.** Ordem no celular: saldo, pizza com legenda, grade de 2 colunas com Ganhos (e Taxas, Líquido, mês anterior) e A receber, linha final. Despesas sai da grade porque já está na legenda. Linha final: sem meta no mês atual, "Definir meta" à esquerda e "Ticket médio **R$ X**" à direita; com meta, ou em outro mês, o Ticket médio fica sozinho numa linha acima da `GoalBar`. Em `lg`, a pizza fica à esquerda e o resto à direita, para o cartão largo não crescer em altura.
- [ ] **Step 3: conferir na tela** com dados no banco `_test`, em 320, 390 e 1440 px: mês positivo, no vermelho, vazio, com taxa de cartão, com meta e valor de R$ 123.456,78. `scrollWidth` não passa da largura.
- [ ] **Step 4:** atualizar a ficha: cartão Resumo com `BalancePie`, os três estados e que "Sobrou" é bruto. `graphify update .`.
- [ ] **Step 5:** `pnpm typecheck && pnpm lint && pnpm test`, depois `tests/e2e/financeiro.spec.ts`, `largura.spec.ts` e `tour-paginas.spec.ts` com `--trace off`.
- [ ] **Step 6:** commit, push e PR com imagens do antes e depois. Sem migration: segue a regra do projeto de mergear com CI verde e avisar o dono.
