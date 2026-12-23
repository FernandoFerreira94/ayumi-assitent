# Chamados com número Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Leia este README, o spec e só a tarefa da vez.

**Goal:** todo pedido que a Bubbly não resolve na hora vira um chamado com número, visível no WhatsApp, no app e no Admin, com aviso do começo ao fim.

**Architecture:** módulo novo `src/features/chamados/` com regras puras e duas portas de banco: a do salão (`withTenant`, RLS) e a do servidor (WhatsApp, Admin, worker). A conversa única do app (`support_messages`) dá lugar aos chamados. O WhatsApp entra por `handleBolha`; os avisos saem por uma fila na própria tabela de mensagens, enviada pelo worker.

**Tech Stack:** Next.js, TypeScript, Drizzle (SQL cru), Postgres com RLS, pg-boss, Vitest, Playwright, Haiku 5.5.

**Spec:** `docs/superpowers/specs/2026-12-23-suporte-chamados-design.md` · Prancha: `C:\Users\ferna\Desktop\WebCode\Projetos\bubbly\prancha-chamados.html`

## Global Constraints
- Sem dependência nova. Migration: próxima livre (hoje `0159`; conferir origin/main e os PRs abertos antes).
- `REOPEN_DAYS = 7`, `AUTO_CLOSE_DAYS = 7`, `MAX_OPEN = 3`, `SAME_REASON_MINUTES = 10`, `NEW_PER_DAY = 5`, `SUPPORT_MAX_PER_HOUR = 10` (já existe), título até 60, resumo até 300, mensagem até 2000. Número a partir de 1001.
- Push, ntfy e log: nunca nome, telefone nem texto. Número do chamado e motivo podem.
- Tudo que sai no WhatsApp passa por `supportMessaging()`. Nome na mensagem: "Bubbly", emoji 🫧 depois.
- O modelo nunca escreve o número do chamado que abriu nem o texto gravado como mensagem do cliente.
- Só `role = 'owner'` vê todos os chamados do salão; os outros papéis, só `opened_by` = próprio login.
- Tela: `docs/regras-ui.md` inteiro antes. Ação em folha (vaul, `repositionInputs={false}`), nunca página.
- PC com pouca memória: rodar só os testes do arquivo da vez, `node node_modules/vitest/vitest.mjs run <arquivo> --environment node --maxWorkers 1`. Suíte completa, `tests/db` e e2e ficam para o CI.
- Execução em Sonnet. Juntar cada PR só com o OK do Fernando.

## Review Focus
1. Cliente responde "Pedir informação" enquanto a IA está calada: a resposta entra no chamado e ele volta a Aberto (tarefa 7).
2. Webhook repetido da mesma mensagem: um chamado só, uma mensagem só (tarefa 6).
3. Banco falha ao abrir: a pessoa nunca lê um número que não existe (tarefa 7).
4. Dono e cliente mexem ao mesmo tempo (resolver x responder): a mensagem não se perde e a situação final segue a tabela, com a linha travada (tarefas 3 e 4).
5. Número de suporte fora do ar por 1 h: o aviso sai quando voltar, uma vez (tarefa 8).

## Arquivos
| Arquivo em `src/features/chamados/` | Responsável por |
| --- | --- |
| `rules.ts` | situações, transições, títulos, limites (puro) |
| `texts.ts` | textos de WhatsApp, push e avisos ao dono (puro) |
| `core.ts` / `actions.ts` | lado do salão, com RLS e recorte por papel |
| `admin.ts` / `admin-write.ts` / `admin-actions.ts` | lado do dono |
| `whatsapp.ts` | abrir, juntar, responder e vincular pelo WhatsApp |
| `outbox.ts` | envio dos avisos e encerramento automático (worker) |
| `ui/*` | telas do app e do Admin |

## Tarefas
**PR 1, base, app e Admin:** [1 regras e textos](tarefa-1.md) · [2 banco](tarefa-2.md) · [3 app](tarefa-3.md) · [4 Admin](tarefa-4.md) · [5 fechar o PR 1](tarefa-5.md)
**PR 2, WhatsApp:** [6 chamados pelo WhatsApp](tarefa-6.md) · [7 IA e conversa](tarefa-7.md) · [8 envios e rotinas](tarefa-8.md) · [9 prova e teste real](tarefa-9.md)

Ordem obrigatória: cada tarefa usa a anterior.
