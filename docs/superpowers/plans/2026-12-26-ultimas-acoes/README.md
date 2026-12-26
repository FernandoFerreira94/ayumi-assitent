# Últimas ações e desfazer · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** lista das últimas ações da própria pessoa, com Desfazer, Refazer, editar, remarcar, WhatsApp e cancelar.

**Architecture:** a lista é leitura de `appointment_events` + `client_ledger`, juntadas por regras puras em `features/recent-actions/rules.ts`. Desfazer reusa `setStatus`, `moveAppointment` e a anulação do extrato, numa transação com o salão travado. A pílula é server component ao lado do sino, então se atualiza com o `revalidatePath` que toda ação já faz.

**Tech Stack:** Next.js 16 (Server Actions), React 19, Drizzle/Postgres com RLS, vaul, Vitest, Playwright.

**Spec:** [desenho](../../specs/2026-12-26-ultimas-acoes-design.md) · Prancha: `Projetos/bubbly/prancha-ultimas-acoes.html` (opção A)

## Global Constraints

- Execução e revisão em Sonnet, no worktree `Projetos/ayumi-ultimas-acoes`, branch `claude/ultimas-acoes`.
- `.env.local` é **produção**: testes só com `DATABASE_URL` de Postgres local `_test` (comandos no `AGENTS.md`).
- Merge, migration em produção e deploy só com OK direto do Fernando. PR nasce rascunho.
- Migration: próximo número livre na hora. Em 26/12 a main está em `0168`, os PRs abertos 556 e 557 usam `0169` os dois e o 552 usa `0167`; use `0170` ou o seguinte livre.
- Sem dependência nova.
- Leia `docs/regras-ui.md` antes das Tasks 4 e 5. Ícones só de `components/ui/Icon.tsx`; folha vaul com `repositionInputs={false}`; toque ≥ 44 px; cor só por token.
- Textos em pt-BR, neutros ("o cliente"), sem travessão. Erros pelo catálogo `src/lib/errors.ts`.
- Mensagem ao cliente nunca sai sem a caixa marcada.
- Ação = linhas do mesmo horário gravadas na mesma transação (mesmo `created_at`). Id: `e:<último event id>`, `p:<ledger id>` (pagamento) e `r:<ledger id>` (refazer pagamento).

## Arquivos

| Arquivo | Papel |
|---|---|
| `src/db/migrations/00NN_recent_actions.sql` | tipos novos na trigger e índices |
| `src/features/recent-actions/rules.ts` | puro: junta, dá título, diz se desfaz e por que não |
| `src/features/recent-actions/store.ts` | consultas |
| `src/features/recent-actions/undo.ts` | desfaz e refaz dentro da transação |
| `src/features/recent-actions/actions.ts` | server actions |
| `src/features/recent-actions/RecentActionsHost.tsx`, `RecentList.tsx`, `RecentRow.tsx` | folha, lista e linha |
| `src/features/recent-actions/RecentPill.tsx`, `RecentPillSlot.tsx` | pílula (cliente) e quem a carrega (servidor) |
| `src/features/appointments/notify-reschedule.ts` | `notifyReschedule`, tirada de `actions.ts` |

## Tarefas (em ordem)

1. [Registrar concluído, falta e reabertura](tarefa-1.md)
2. [Montar a lista](tarefa-2.md)
3. [Desfazer e refazer](tarefa-3.md)
4. [Folha Últimas ações](tarefa-4.md)
5. [Pílula, aba no sino e busca](tarefa-5.md)
6. [Documentação e conferência final](tarefa-6.md)

## Review Focus

- Dois toques rápidos em Desfazer, ou em dois aparelhos: só um vale, o outro recebe `UNDO_STALE` (Task 3).
- Horário antigo livre de clientes, mas coberto por um bloqueio: não volta (Tasks 2 e 3).
- Pagamento que confirmou o horário: desfazer tira os dois (Task 3).
- Reabrir um concluído não pode avisar a profissional de "Novo horário" no sino ou no celular (Task 1).
- Pessoa trocada de papel ou de agenda depois da ação: não vê nem desfaz o que não pode mais editar (Tasks 2 e 3).
