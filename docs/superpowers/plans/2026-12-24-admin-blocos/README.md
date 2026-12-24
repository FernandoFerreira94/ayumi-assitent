# Admin em blocos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Leia este README, o spec e só a tarefa da vez.

**Goal:** cada assunto do `/admin` fica em um bloco com cabeçalho, borda e fim visível.

**Architecture:** um componente de servidor (`AdminBlock`) substitui `adminCard` e os cartões avulsos; os indicadores viram células dentro dele. As páginas só reorganizam JSX: consultas, actions e regras não mudam.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, Vitest + Testing Library, Playwright + axe.

**Spec:** `docs/superpowers/specs/2026-12-24-admin-blocos-design.md`

## Global Constraints
- Sem dependência nova, migration, mudança de action, consulta ou permissão. Todo `requireAdmin()` e `logAdminAccess()` fica como está.
- Só telas de `/admin`. Folhas de detalhe (chamado, assinante, cortesia) e app do salão não mudam.
- Itens dentro do bloco são linhas com traço (`border-line`), nunca cartão dentro de cartão.
- Alvo de toque de 44 px, campo com 16 px ou mais, ícones só de `Icon.tsx`, um `h1` por tela e um `h2` por bloco.
- Nenhuma informação sai das telas.
- Execução em Sonnet, por um só executor, sem segundo revisor.

## Review Focus
1. Ligar o agente com o código de pareamento na tela: o código continua visível (tarefa 2).
2. WhatsApp caído: a faixa leva ao bloco de conexão, `#whatsapp-suporte` (tarefa 2).
3. Título de chamado ou nome de estabelecimento com 60 letras: corta com reticências e não alarga a página em 375 px (tarefa 5).
4. Número ímpar de indicadores: a célula vazia fica branca, sem mancha cinza (tarefas 1 e 5).
5. Abrir Segurança (último item) no celular: o item aparece no menu sem a página pular (tarefa 1).

## Tarefas
[1 base](tarefa-1.md) · [2 Suporte](tarefa-2.md) · [3 números e cobrança](tarefa-3.md) · [4 demais telas](tarefa-4.md) · [5 prova e PR](tarefa-5.md). Ordem obrigatória.
