# Card da equipe com borda por categoria · Plano

> Execução nativa nesta sessão (superpowers:executing-plans).

**Goal:** card de três linhas no modo "Todos" com borda esquerda por categoria.
**Spec:** docs/superpowers/specs/2026-12-27-card-equipe-categorias-design.md
**Global Constraints:** pt-BR; ícones só de `Icon.tsx`; `!` nas classes de borda (`.glass`); testes de banco só em `_test`.
**Review Focus:** nome/serviço longos em 320px; confirmado com sinal em aberto (vermelho); concluído com sinal pedido (verde).

### Task 1: regra da categoria
**Files:** criar `src/features/appointments/team-category.ts`; teste `tests/unit/team-category.test.ts`.
**Produces:** `teamCategory(a: { status: Status; startsAt: Date; payment: PaymentView; priceCents: number; cancelAskedAt?: Date | null }, now: Date): { key: "off"|"done"|"signal"|"pending"|"confirmed"; text: string }` conforme a tabela.
- [ ] teste por linha da tabela e por conflito de prioridade; falha; implementar; passa.

### Task 2: card de três linhas
**Files:** `TeamDayList.tsx` (recebe também `price: string`, `priceCents`, `cancelAskedAt`), `tests/unit/team-day-list.test.tsx`, `docs/modulos/agenda.md`.
- [ ] teste: mostra término, valor, duração, status; `data-category` e classe `border-l-*!`; `aria-label` = "início, cliente, serviço, com X, status"; falha; implementar; passa.
- [ ] `pnpm typecheck && pnpm lint && pnpm test`, e2e afetados, prints 320/390px; PR, CI, merge.
