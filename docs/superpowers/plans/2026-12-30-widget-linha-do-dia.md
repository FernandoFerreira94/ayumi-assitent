# Widget: linha do dia · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** médio e grande com a linha do dia; pequeno com a contagem.

**Architecture:** o payload ganha `turno` por dia (expediente e livres do dia inteiro). `WidgetState` monta a barra para um instante; `WidgetScreens` desenha.

**Tech Stack:** TypeScript/Vitest; Swift, WidgetKit, XCTest. Sem dependência e sem migration.

**Spec:** [desenho](../specs/2026-12-30-widget-linha-do-dia-design.md)

## Global Constraints
- `v` continua 1 e `turno` é opcional nos dois lados. Nada de telefone, valor, sobrenome ou id.
- iOS 15+. Contagem viva só no iOS 18+, em pt-BR.

## Review Focus
1. Agenda guardada antes desta versão, sem `turno`: continua válida, sem barra (Tarefa 2).
2. Vários profissionais: sem `turno` (Tarefa 1).
3. Livre que já começou aparece a partir de agora; o que passou some (Tarefa 2).
4. Agenda velha não mostra contagem (Tarefa 2).
5. Atendimento fora do expediente cabe na barra (Tarefa 2).

## Tarefas
### 1. Servidor
- [x] `features/atalhos/livres.ts`: `loadLivres(tx, date, professionalId, now): Promise<{ day: Day; livres: Span[] } | "varios">`, saído de `siri/server.ts`, que passa a usá-lo.
- [x] `widget/core.ts`: `buildWidgetPayload(rows, now, turnos?)`; dia com `turno?: { i, f, livres: { i, f }[] }` em ms, livres do dia inteiro. Teste em `tests/unit/widget.test.ts`.
- [x] `widget/server.ts`: carrega os dois dias. Teste em `tests/db/widget.test.ts`: um profissional tem `turno`; dona de dois, não.
### 2. Regra no iPhone
- [x] `WidgetAgenda.Day.turno` opcional. `WidgetState.day: DayBar?`, `progress` e `countdown`. Viradas a cada 5 min nas próximas 2 horas, depois a cada 30, e 60 min antes do início e do fim. Testes em `WidgetStateTests`.
### 3. Tela
- [x] `WidgetScreens`: pequeno (barra e contagem), médio e grande (linha do dia e +). Imagens novas em `WidgetShots`.
- [x] Ficha `docs/modulos/widget.md`.
