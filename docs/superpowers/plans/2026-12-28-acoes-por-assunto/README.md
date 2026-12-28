# Ações por assunto: plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (execução escolhida: nativa, em Sonnet). Steps use checkbox (`- [ ]`) syntax.

**Goal:** cada ação se muda em um lugar só, na página do assunto dela.
**Architecture:** só telas, rotas e uma divisão de action. Reaproveita `WalletSheet`, `SalonForm`, `AddressCard`, `PayrollPeriodRow`, `PaymentList` e `PaymentSheet`. Quatro PRs, um por tarefa.
**Tech Stack:** Next.js 16, React 19, Tailwind 4, Drizzle, vaul, Vitest, Playwright.
**Spec:** `docs/superpowers/specs/2026-12-28-acoes-por-assunto-design.md`. Prancha: `/mnt/project-files/mapa-de-acoes/prancha-acoes-por-assunto.html`.

## Global Constraints
- Sem migration, sem dependência nova, sem mudar permissão nem valor gravado.
- `docs/regras-ui.md`: ação em folha, fonte de campo ≥ 16px, ícones de `Icon.tsx`, visual leve, com e sem vidro.
- Textos neutros: "responsável", "o cliente", "Estabelecimento".
- Endereço antigo continua abrindo a tela certa.
- Cada PR: typecheck, lint, vitest e e2e das telas tocadas; ficha em `docs/modulos/`, guia do suporte (`features/suporte-ia/guia/`) e busca (`features/search/catalog.ts`) no mesmo PR; `graphify update .`.

## Review Focus
1. Salvar Estabelecimento não apaga o nome da pessoa, e salvar Meu perfil não apaga nome, telefone nem segmentos (tarefa 3).
2. Gerente ou responsável com agenda própria abre Expediente: vê e grava o próprio horário, nunca o de outra pessoa sem saber (tarefa 1).
3. Gerente, ou conta Individual com uma pessoa, abre `/recursos`: cai em tela que pode ver, sem folha de regras e sem laço de redirecionamento (tarefa 2).
4. Voltar de Pagamentos depois de vir do Agendamento online, mesmo com a página recarregada (tarefa 1).
5. "A receber" em mês passado abre a aba no mesmo mês, e trocar de mês não sai da aba (tarefa 4).

## Tarefas
| # | Arquivo | Depende de |
|---|---|---|
| 1 | [tarefa-1.md](tarefa-1.md): tirar o repetido e corrigir os 3 erros | nada |
| 2 | [tarefa-2.md](tarefa-2.md): Regras da equipe | tarefa 1 e PR 593 na main |
| 3 | [tarefa-3.md](tarefa-3.md): Estabelecimento | PR 593 na main |
| 4 | [tarefa-4.md](tarefa-4.md): aba A receber | venda de produtos com QR na main |
