# Ficha da pessoa na Equipe Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Leia este README e só a tarefa da vez.

**Goal:** trocar a ficha da pessoa em `/equipe` pelo caminho A da prancha: ações no topo, um cartão do mês e o cadastro em uma lista.

**Architecture:** as condições de exibição viram funções puras em `team/overview.ts`. `TeamProfile` é redesenhado sobre os mesmos dados que o servidor já envia; `TeamList` continua dono das folhas e ganha a folha de clientes. Nenhuma leitura nova.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, vaul, Vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-ficha-equipe-design.md` · Prancha: `/mnt/project-files/equipe-ficha/prancha-ficha-equipe.html`

## Global Constraints

- Sem migration, sem dependência nova, sem mudança em `actions.ts` ou permissões.
- A gerente não vê nenhum R$, vínculo, como recebe ou clientes.
- Textos neutros: nada de "dela" ou "ela" no que for mexido.
- Alvo de toque mínimo de 44 px (`min-h-11`); texto nunca abaixo de 12 px; ícones só de `components/ui/Icon.tsx`.
- Funciona em 360 px, 768 px e 1280 px, sem rolagem lateral.
- Os nomes acessíveis "Editar Nome e cor", "Editar Horários", "Editar Papel", "Editar Vínculo" e "Editar Como recebe" não mudam (e2e de Equipe e de Fechamento dependem deles).
- Visual atual. As peças Liquid Glass ficam para a etapa 4 daquele plano, atrás da chave por conta.
- Banco e e2e só em Postgres local `_test`.

## Review Focus

- Uma pessoa ativa só: sem "Ver na Gestão", colocação ou média (Tarefa 2).
- Esc com o menu "Mais" aberto fecha só o menu; a ficha continua (Tarefa 2 e e2e na Tarefa 3).
- Pessoa sem telefone: sem WhatsApp, e "Mais" continua alcançável (Tarefa 2).
- Pessoa desativada: sem Agendar nem WhatsApp, com "Reativar" à vista (Tarefa 2).
- Nome de 60 caracteres em 360 px: corta com reticências, sem rolagem lateral (Tarefa 3).

## Tarefas

1. [Regras de exibição](tarefa-1.md)
2. [Ficha nova](tarefa-2.md)
3. [E2e, documentação e verificação](tarefa-3.md)

Um PR só. Execução em Sonnet, sem segundo revisor.
