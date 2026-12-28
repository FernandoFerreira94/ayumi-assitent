# Feriados como folga · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** feriados nacionais, estaduais e municipais viram folga por padrão, com aviso 7 dias antes para manter ou abrir.

**Architecture:** cada feriado futuro é uma linha em `blocks` (`source = 'holiday'`, dia inteiro, `professional_id` null), então vagas, link, IA e travas já o respeitam. Aberto = `converted_at` preenchido, que essas leituras já ignoram. `syncHolidays` deixa as linhas iguais ao calendário: rotina diária e ao mudar opção, endereço ou localização.

**Tech Stack:** Next.js 16, React 19, Drizzle/Postgres com RLS, pg-boss, Vitest, Playwright. Sem dependência nova.

**Spec:** [desenho](../../specs/2026-12-28-feriados-folga-design.md)

## Global Constraints

- **Só começar com o desenho aprovado pelo Fernando.** Execução em Sonnet, na nuvem: `bash scripts/test-db-nuvem.sh`.
- Migration = próximo número livre na hora (0177 está no PR 598). **Merge só com o ok do Fernando.** Redeploy de web e worker.
- Sem chamada externa em execução: os municipais são um JSON no repositório.
- Atendimento existente nunca é cancelado, movido nem avisado.
- Só `salon.settings` (dona e gerente) liga, desliga, abre ou fecha feriado. Conta só consulta: `ACCOUNT_READ_ONLY`.
- Horizonte: de hoje a hoje + 400 dias. Datas `YYYY-MM-DD` por `lib/dates`.
- Leia `docs/regras-ui.md` antes das Tarefas 4 e 5. Botão novo exige texto de ajuda (`features/ajuda-acoes`).
- Textos pt-BR, neutros, sem travessão. Textos fixos: "Folga nos feriados", "Nacionais, do estado e da cidade", "Folga", "Aberto", "Ver o ano todo", "Manter folga", "Abrir para atendimento".

## Review Focus

1. Feriado aberto por ela continua aberto depois da rotina diária e de desligar/religar (Tarefa 2).
2. Dia com cliente marcado vira folga sem erro e o cliente continua (Tarefa 2).
3. Troca de cidade tira os feriados da cidade antiga e mantém os nacionais abertos (Tarefa 2).
4. Feriado aberto não conta como dia de folga nos avisos da manhã e do fim do dia (Tarefa 3).
5. Aviso aberto depois que o feriado passou ou foi aberto por outra pessoa: explica e não erra (Tarefa 5).

## Files

| Arquivo | Papel |
|---|---|
| `scripts/feriados-municipais.mjs` (novo) | Converte a lista aberta no JSON do app |
| `src/features/holidays/municipais.json` (novo) | Cidade → feriados (cerca de 134 KB, só servidor) |
| `src/features/holidays/calendar.ts` (novo) | `daysOffBetween`: junta nacional, estado e cidade |
| `src/features/holidays/core.ts`, `run.ts`, `actions.ts` (novos) | Sincronizar, abrir, fechar, opção, rotina |
| `src/features/holidays/HolidaysCard.tsx`, `HolidayAsk.tsx` (novos) | Cartão de Ajustes e pergunta do aviso |
| `src/features/owner-notices/{plan,core,NoticeHost}` | Aviso de 7 dias |
| `src/features/blocks/BlockCard.tsx`, `onboarding/EntryHours.tsx`, `notifications/core.ts` | Faixa, primeiro acesso, sino |

## Tarefas (em ordem)

1. [Calendário com os municipais](tarefa-1.md)
2. [Guardar o feriado como folga](tarefa-2.md)
3. [Aviso de 7 dias](tarefa-3.md)
4. [Primeiro acesso, Ajustes e agenda](tarefa-4.md)
5. [Responder ao aviso e sino](tarefa-5.md)
6. [Fichas, guia e conferência final](tarefa-6.md)
