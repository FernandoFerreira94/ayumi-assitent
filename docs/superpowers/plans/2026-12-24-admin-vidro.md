# Admin em Liquid Glass Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Um só executor, sem segundo revisor.

**Goal:** `/admin` em vidro só para quem tem a chave (`glassEnabled`), como na prancha aprovada.

**Spec:** `docs/superpowers/specs/2026-12-24-admin-blocos-design.md` (Fase 2) e `2026-12-24-liquid-glass-base-design.md`.

**Architecture:** `AdminShell` decide no servidor e marca `data-vidro`; o resto é CSS preso a esse atributo, sobre classes-gancho. Só as abas de Chamados usam o motor (`TabsLens`), como nas outras abas. Avisos já saem em vidro pela etapa 1.

## Global Constraints
- Sem a chave, o visual é o de hoje. Sem dependência, migration ou mudança de consulta.
- Contraste/transparência reduzida: superfícies opacas. Alvos de 44 px.

## Fora (dependem de componentes da biblioteca que não estão no projeto)
Select, Dialog, Action Button, Pagination. O plano de teste segue com `select`, e desconectar segue com a confirmação na própria tela.

## Tarefas
1. Teste `tests/unit/admin-vidro.test.tsx`: `AdminTicketTabs` sem chave não monta lente; com chave marca a aba atual e monta a lente; os links continuam com `aria-current`.
2. `AdminTicketTabs` (cliente) e uso em `AdminTickets`.
3. `AdminShell`: `GlassSync` + `data-vidro`; ganchos `admin-block`, `admin-block-head` (`data-tint`), `admin-strip`, `admin-month`, `admin-kpis`, `admin-kpi`, `admin-chips`.
4. CSS em `globals.css`; capturar as telas; `typecheck`, `lint`, testes do admin, e2e `admin.spec.ts`; fichas.
