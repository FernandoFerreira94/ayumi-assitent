# Bloquear dias · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** bloquear o dia todo ou até 90 dias de uma vez, sem mexer em quem já está marcado.

**Architecture:** um registro em `blocks` por período, de meia-noite a meia-noite, sem migration. A regra de "é dia inteiro" e o recorte por dia ficam em `blocks/days.ts` (puro). Agenda e folha só desenham o que ele devolve.

**Tech Stack:** Next.js 16 (Server Actions), React 19, Drizzle/Postgres com RLS, vaul, Vitest, Playwright.

**Spec:** [desenho](../../specs/2026-12-23-bloquear-dias-design.md) · Prancha: `Projetos/bubbly/prancha-bloquear-dias.html` (opção A)

## Global Constraints

- Execução e revisão em Sonnet, no worktree `Projetos/ayumi-bloquear-dias`, branch `claude/bloquear-dias`.
- `.env.local` é **produção**: testes só com `DATABASE_URL` de Postgres local `_test` (comandos no `AGENTS.md`).
- Merge e deploy só com OK direto do Fernando. PR nasce rascunho.
- Sem migration e sem dependência nova.
- Leia `docs/regras-ui.md` antes das Tasks 3 e 4. Ícones só de `components/ui/Icon.tsx`; folha vaul com `repositionInputs={false}`; toque ≥ 44 px; campo ≥ 16 px; cor só por token.
- Textos em pt-BR, neutros, sem travessão. Erros pelo catálogo `src/lib/errors.ts`.
- Limite: 90 dias por bloqueio, contando o primeiro e o último.
- Commits terminam com a linha de coautoria do Claude em vigor na sessão.

## Review Focus

1. Trocar o serviço de quem já estava marcado num dia bloqueado: salva (Task 2).
2. Período que atravessa mês e ano (28/12 a 05/01): contagem, faixa e volta certas (Tasks 1 e 3).
3. Dia bloqueado com atendimento já concluído hoje cedo: não conta como cliente marcado (Task 1).
4. Desfazer a remoção com clientes marcados no período: o bloqueio volta, para a mesma pessoa (Task 3).
5. Trocar de modo ou de pessoa com o aviso de clientes aberto: o aviso some e nunca força o período errado (Task 4).

## Files

| Arquivo | Papel |
|---|---|
| `src/features/blocks/days.ts` (novo) | Regras puras: período, recorte por dia, textos |
| `src/features/blocks/schema.ts`, `core.ts`, `actions.ts` | Entrada, gravação, clientes marcados |
| `src/features/appointments/core.ts` | Editar quem já estava marcado |
| `src/features/calendar-feed/server.ts` | Bloqueio longo no iPhone |
| `src/features/blocks/DayBlockBanner.tsx` (novo), `BlockCard.tsx` | Faixa e remover |
| `src/features/appointments/DaySchedule.tsx`, `AgendaDay.tsx`, `agenda-grid.ts` | Linha do dia |
| `src/components/ui/DayRangePicker.tsx` (novo) | Calendário de primeiro e último dia |
| `src/features/blocks/NewBlockSheet.tsx`, `BlockClashes.tsx` (novo) | Folha |

## Tarefas (em ordem)

1. [Gravar o período](tarefa-1.md)
2. [Quem já estava marcado continua editável](tarefa-2.md)
3. [Faixa na agenda e remover](tarefa-3.md)
4. [Folha com os três modos](tarefa-4.md)
5. [Guia, fichas e conferência final](tarefa-5.md)
