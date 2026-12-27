# Mascotes com personalidade: plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** dar rosto, voz e intimidade próprios a 6 mascotes, no Painel, no "Agendado!" e em Meu perfil.

**Architecture:** `Rostos.tsx` devolve o rosto próprio e `Mascot.tsx` usa a reserva atual quando ele não existe. `voice.ts` (puro) guarda as falas e escolhe por mascote e nível. A tabela `mascot_bonds` conta dias por pessoa e mascote; o navegador registra a visita e guarda o nível num store que o Painel, o agendar e o perfil leem.

**Tech Stack:** Next.js 16, React 19, Drizzle + Postgres, Vitest, Playwright. Sem dependência nova.

**Spec:** `docs/superpowers/specs/2026-12-26-mascotes-personalidade-design.md` · **Fonte dos desenhos e falas:** `C:\Users\ferna\Desktop\WebCode\Projetos\bubbly\mascotes-personalidade-fonte\` (arquivos em CRLF: compare com `diff --strip-trailing-cr`).

## Tarefas

| # | Arquivo | PR |
|---|---|---|
| 1 | [Rostos e mascotes novos](tarefa-1.md) | A |
| 2 | [Falas por mascote e nível](tarefa-2.md) | B |
| 3 | [Intimidade no banco e no aparelho](tarefa-3.md) | B |
| 4 | [Painel e Agendado com a voz](tarefa-4.md) | B |
| 5 | [Meu perfil: nível e Mais formal](tarefa-5.md) | B |

PR B sai da main depois do PR A juntado. Cada PR: worktree próprio a partir de `origin/main`, `pnpm typecheck && pnpm lint && pnpm test`, prints em 390 e 1280, ficha `docs/modulos/marca-ui.md` atualizada.

## Global Constraints

- Níveis: `0` Recém-chegado, `1` Amigo a partir de **10** dias, `2` Íntimo a partir de **40** dias.
- Falas aprovadas entram **exatamente** como em `falas.ts`; só os exemplos viram marcador (tarefa 2).
- Erro, cobrança, assinatura, aviso e mensagem à cliente: texto atual, sem voz.
- Sem fala de dinheiro com a voz quando o valor está escondido ou é `null`.
- Cores só por `--m-*` e tokens; exceções são as cores fixas já na prancha (coração, laranja, água, bico).
- Animação nova respeita `prefers-reduced-motion`.
- `.env.local` é **produção**. Teste de banco só em Postgres local `_test`. Migration nova: próximo número livre, contando PRs abertos (em 26/12, 0171 e 0172 já estavam em uso em branches).
- Merge e deploy só com OK direto do Fernando.

## Review Focus

- App aberto por dias sem recarregar: voltar para ele no dia seguinte conta o novo dia (tarefa 3).
- Duas abas ou dois aparelhos no mesmo dia: conta um dia só (tarefa 3).
- Pessoa sem nome cadastrado: a fala sai sem vírgula sobrando (tarefa 2).
- Falha ao registrar a visita ou sem internet: app funciona, nível fica no último conhecido, sem toast de erro (tarefa 3).
- Mascote em 34 px no toast e com gorro de Natal: rosto legível, laranja da Capivara não briga com o gorro (tarefa 1).
