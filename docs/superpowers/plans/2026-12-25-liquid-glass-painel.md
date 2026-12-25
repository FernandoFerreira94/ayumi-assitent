# Liquid Glass no Painel · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** as seis peças aprovadas do Painel em vidro, só para a conta com a chave.

**Architecture:** cada peça confere `useGlass()` e troca só a própria marcação. O corpo de vidro é `GlassFill` (cartões) ou `Vidro` (botões), já existentes. Nenhuma consulta nova.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, Vitest, Playwright. Sem dependência nova, sem migration.

**Spec:** [desenho](../specs/2026-12-25-liquid-glass-painel-design.md)

## Global Constraints
- Sem a chave, HTML igual ao de hoje e motor não baixado.
- `src/components/liquid-glass/` é cópia exata do `webcode-design` `a9436d8`; não editar.
- Toque de 44 px ou mais; textos pt-BR; dinheiro some com o olhinho.
- E2E de vidro usa `umPorVez`.

## Review Focus
1. Deslizar a semana e tocar num dia logo em seguida: vale o último dia escolhido.
2. Mês aberto e troca de mês: os dias aparecem na hora, mesmo antes de o servidor responder.
3. Faixa do teste e cartão de ganhos presos juntos: um não cobre o outro.
4. Fechar avisos até sobrar um; erro ao fechar devolve o aviso.
5. Dica na borda direita: não cria rolagem lateral.

### Task 1: Ganhos do dia
**Files:** `src/features/appointments/DayHero.tsx`, `src/components/ui/Contador.tsx` (novo), `src/components/liquid-glass/glass-counter.tsx` (cópia), `src/app/(app)/agenda/page.tsx`, `globals.css`. Test: `tests/unit/painel-vidro.test.tsx`
**Produces:** `Contador({ value: number; format?: Intl.NumberFormatOptions; children: ReactNode })`, em que `children` é o texto de hoje, usado sem a chave e enquanto carrega.
- [ ] Teste: com a chave, a seção "Ganhos de hoje" tem `data-glass-host`; sem a chave, não tem. Valores escondidos: nenhum número aparece.
- [ ] Implementar; `--topo-fixo` soma as faixas presas; `data-fixo` quando a Bolha saiu da tela.

### Task 2: Dias
**Files:** `src/features/appointments/dias.ts` (novo), `DiasVidro.tsx` (novo), `WeekStrip.tsx`, `RefreshButton.tsx`. Test: `tests/unit/dias-vidro.test.tsx`
**Produces:** `monthWeeks(date: string): string[][]`; `stepDay(date: string, dir: 1 | -1, view: "week" | "month", today: string): string`.
- [ ] Testes: `monthWeeks("2026-12-25")` vai de 29/11 a 02/01; `stepDay("2026-12-25", 1, "week", hoje)` = `2027-01-01`; em mês = `2027-01-01`; voltar ao mês corrente = hoje.
- [ ] Testes: seta para baixo abre o mês (`aria-expanded`), dia fechado mantém o rótulo, hoje e escolhido marcados.
- [ ] Implementar.

### Task 3: Faixas
**Files:** `src/components/ui/FaixaVidro.tsx` (novo), `TopBanner.tsx`, `TrialBanner.tsx`, `OfflineBanner.tsx`. Test: `tests/unit/painel-vidro.test.tsx`
**Produces:** `FaixaVidro({ vaga: "net" | "app"; icon: ReactNode; children: ReactNode; action?: ReactNode })`, que publica a própria altura em `--faixa-net` ou `--faixa-app`.
- [ ] Teste: com a chave, teste grátis mostra o link "Assinar" (iPhone: "Ver plano") dentro da faixa; saldo e só consulta não mudam.
- [ ] Implementar.

### Task 4: Avisos em pilha
**Files:** `src/features/support/ui/AvisosPilha.tsx` (novo), `PlatformNotices.tsx`, `NoticeCard.tsx` (`useDismiss`). Test: `tests/unit/avisos-pilha.test.tsx`
- [ ] Testes: importante primeiro; fechada mostra só o primeiro; "Ver todos" mostra todos; fechar tira um; erro devolve.
- [ ] Implementar; menos de 2 avisos ou sem a chave = cartões de hoje.

### Task 5: Meta e dicas
**Files:** `GoalBar.tsx`, `src/components/ui/Dica.tsx` (novo), `glass-tooltip.tsx` (cópia), `SearchButton.tsx`, `NotificationsSheet.tsx`, `FreeHeat.tsx`.
**Produces:** `Dica({ text: string; children: ReactElement; side?: "top" | "bottom"; className?: string })`.
- [ ] Testes: `progressbar` mantém nome e valor; sem a chave a célula mantém `title`, com a chave não tem `title`.
- [ ] Implementar.

### Task 6: Conferir
- [ ] `tests/e2e/painel-vidro.spec.ts`: abrir o mês, escolher um dia, cartão preso ao rolar, sem rolagem lateral, axe.
- [ ] Fotos no celular e no computador, comparadas com as pranchas. `tsc`, lint, suíte unitária, e2e do Painel. Fichas `agenda.md` e `marca-ui.md`.
