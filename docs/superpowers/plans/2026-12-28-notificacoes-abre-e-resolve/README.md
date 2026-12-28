# Notificações: abre e resolve · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o card do sino abre no lugar, mostra as informações e resolve sem sair das Notificações.

**Architecture:** o `<dialog>` modal do sino continua. Os detalhes de um aviso são buscados ao abrir o card (`loadAvisoDetail`), reaproveitando `appointmentView` de `recent-actions/store.ts`. As ações chamam as server actions que já existem. Folhas cheias escondem o sino e o trazem de volta (`useSinoPausa`).

**Tech Stack:** Next 16, React 19, Tailwind 4, Drizzle, Vitest, Playwright. Sem dependência nem migration nova.

**Spec:** `docs/superpowers/specs/2026-12-28-notificacoes-abre-e-resolve-design.md` (a tabela de ações é a referência). O visual é o da prancha: `/mnt/project-files/notificacoes-accordion/prancha-notificacoes.html`, coluna A; CSS em `fonte/aj.css` (`.nt-*`), JSX em `fonte/Opcoes.tsx`.

## Ordem
1. [tarefa-1.md](tarefa-1.md): detalhe do aviso no servidor e regra das ações.
2. [tarefa-2.md](tarefa-2.md): aba Avisos em accordion.
3. [tarefa-3.md](tarefa-3.md): aba "O que eu fiz" em accordion.
4. [tarefa-4.md](tarefa-4.md): e2e, textos de ajuda, fichas e PR.

## Global Constraints
- Ler `AGENTS.md` e `docs/regras-ui.md` antes. Textos neutros ("o cliente"), fonte de campo >= 16px, toque >= 44px, `prefers-reduced-motion` sem animação.
- Funciona com e sem a chave do vidro (`useGlass`) e em 390 e 1280 px, sem rolagem lateral.
- "Avisar o cliente no WhatsApp" nasce desmarcada; sem telefone ou horário passado, a caixa não aparece.
- Erro de ação sai dentro do card, `role="alert"`, texto de `messageFor(code)`. Não usar `notify` com o sino aberto (o modal cobre).
- Toque duplo não age duas vezes. Botão novo tem texto em `features/ajuda-acoes/catalogo`.
- Conferir antes de começar se o PR 596 já entrou: ele mexe em ações do atendimento.

## Review Focus
- Aviso resolvido some do servidor no `router.refresh()`: a linha verde tem que ficar até fechar o sino (tarefa 2).
- O horário mudou ou foi cancelado por outra pessoa entre abrir e tocar: `CHANGED`/erro no card e detalhe recarregado, nada gravado (tarefa 2).
- Mensagem "quer remarcar" sem horário ligado: o card mostra só a mensagem e o WhatsApp, sem quebrar (tarefa 1).
- Abrir B antes de o detalhe de A chegar: a resposta de A não entra no card B (tarefa 2).
- Arrastar para o lado com o card aberto ou tocar num botão com o dedo tremendo não pode marcar como visto nem abrir/fechar (tarefa 2).
