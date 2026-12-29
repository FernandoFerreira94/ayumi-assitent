# Meu perfil com cartão de visita: plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (execução nativa, em Sonnet, sem segundo revisor). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Meu perfil mostra o mascote, a pessoa e o cartão de visita do estabelecimento, com Compartilhar.
**Architecture:** a página lê tudo no servidor (`loadProfileCard`) e passa a peças pequenas de cliente. Reaproveita `MascotChooser`, `PasswordSheet`, `ExportDataButton`, `DeleteAccountSheet`, `SignOutDialog`, `Cartao`, `Botao`, `RowContent` e a classe `linhas-soltas`.
**Tech Stack:** Next.js 16, React 19, Tailwind 4, Drizzle, vaul, Vitest, Playwright.
**Spec:** `docs/superpowers/specs/2026-12-28-meu-perfil-cartao-design.md`. Visual de referência: `/mnt/project-files/meu-perfil/fonte/Opcoes.tsx` (componente `Final`) e `mp.css`.

## Global Constraints
- Sem migration, sem dependência nova, sem mudar permissão.
- `docs/regras-ui.md`: ação em folha, campo ≥ 16px, toque ≥ 44px, ícones de `Icon.tsx`, com e sem vidro, nos três tamanhos.
- Textos: "estabelecimento", "responsável", "o cliente".
- Um PR só. No fim: typecheck, lint, vitest, e2e tocados, fichas, guia do suporte, busca e `graphify update .`.

## Review Focus
1. Salvar Estabelecimento sem o campo Instagram no formulário (aba aberta na versão antiga) não apaga o que está salvo (tarefa 1).
2. Instagram colado como link, com @ ou inválido (tarefa 1).
3. Gerente, recepção ou profissional abre o perfil: sem Editar, sem "Adicionar", sem excluir (tarefa 2).
4. Agendamento online desligado, conta em só consulta ou encerrada: sem Compartilhar (tarefa 2).
5. Nome, e-mail e endereço longos não estouram a tela de 320px (tarefa 2).

## Tarefas
| # | Arquivo | Depende de |
|---|---|---|
| 1 | [tarefa-1.md](tarefa-1.md): Instagram em Ajustes › Estabelecimento | nada |
| 2 | [tarefa-2.md](tarefa-2.md): página Meu perfil | tarefa 1 |
