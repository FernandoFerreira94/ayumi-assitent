# Liquid Glass, etapa 1 · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** abas, avisos e barra de baixo em vidro só para a conta admin, sem mudar nada para as outras.

**Architecture:** o servidor decide a chave e um `GlassSync` a coloca num store do cliente (`useGlass`). As peças de vidro entram por `React.lazy` sobre o HTML atual. Os avisos passam por um "destino" trocável dentro do `notify`; o Sonner continua sendo o padrão.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, WebGL2 (Liquid Glass UI, MIT), `@ui-sdk/*` 0.1.0-beta.13 só nos avisos, Vitest, Playwright.

**Spec:** [desenho](../../specs/2026-12-24-liquid-glass-base-design.md) · Pranchas: `prancha-liquid-glass-grupo-16.html` e `prancha-liquid-glass-grupo-6-barra.html` (opção 2)

## Global Constraints

- Execução em Sonnet, branch `claude/project-thread-pquvx0`. Merge só com OK direto do Fernando.
- Sem a chave: mesmas classes, mesmos papéis e nenhum arquivo do motor baixado. Os testes existentes não são editados.
- Arquivos do kit em `src/components/liquid-glass/`, cópia exata do commit `a9436d8` de `webcode-design` (`site/registry/liquid-glass/`), com a `LICENSE`. Não editar.
- `@ui-sdk/core` e `@ui-sdk/react` em `0.1.0-beta.13` exato, e **só com o OK do Fernando** (Tarefa 4). Nenhuma outra dependência.
- Tela parada nos avisos: `gather={false}`.
- Leia `docs/regras-ui.md`. Textos em pt-BR; toque de 44 px ou mais; tema sempre claro.
- `.env.local` é produção: testes só em Postgres local `_test`.

## Review Focus

1. Celular em modo escuro: o kit usa `dark:`, e o Tailwind segue o sistema por padrão; o vidro tem de continuar claro (Tarefa 1).
2. Motor ainda compilando ou sem WebGL2: barra e abas legíveis, com o fundo de hoje (Tarefas 2 e 3).
3. Aviso disparado antes de a peça de vidro carregar, e o "carregando" que vira "sucesso" depois: nenhum some nem duplica (Tarefa 4).
4. Aviso com folha aberta: Desfazer responde e não fecha a folha (Tarefa 4).
5. Sair da conta admin e entrar em outra no mesmo aparelho: o vidro desliga (Tarefa 1).

## Files

| Arquivo | Papel |
|---|---|
| `src/features/glass/flag.ts` (novo) | Regra pura da chave |
| `src/features/glass/useGlass.ts`, `GlassSync.tsx` (novos) | Store do cliente e quem o liga |
| `src/components/liquid-glass/*` (novos) | Cópia do kit |
| `src/components/ui/TabsLens.tsx` (novo) | Gota das abas, carregada sob demanda |
| `src/components/nav/BarGlass.tsx` (novo) | Vidro da barra e do + |
| `src/components/feedback/GlassToasts.tsx`, `toast-sink.ts` (novos) | Avisos em vidro e destino do `notify` |
| `src/components/feedback/toast.tsx`, `nav/TabBar.tsx`, `wallet/PlansTabs.tsx`, `payments/ui/PaymentsTabs.tsx`, `finance/FinanceTabs.tsx`, `dashboard/AgendaTabs.tsx`, `app/(app)/layout.tsx`, `globals.css` | Pontos de entrada |

## Tarefas (em ordem)

1. [Chave e kit](tarefa-1.md)
2. [Abas](tarefa-2.md)
3. [Barra de baixo](tarefa-3.md)
4. [Avisos](tarefa-4.md)
5. [Conferência final](tarefa-5.md)
