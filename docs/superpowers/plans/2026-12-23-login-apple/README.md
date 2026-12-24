# Entrar com a Apple: plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** botão "Entrar com a Apple" no login, no app e no navegador, desligado até as chaves existirem.

**Architecture:** provedor `apple` do Better Auth + o desvio `native-auth` que já existe para o Google, com um parâmetro `provider`. Um arquivo novo (`features/auth/apple.ts`) concentra variáveis, segredo e revogação.

**Tech Stack:** Next.js 16, Better Auth 1.7.18, `node:crypto`, Vitest, Postgres de teste.

**Spec:** `docs/superpowers/specs/2026-12-23-login-apple-design.md`

## Global Constraints
- Nenhuma dependência nova. Nenhuma migration.
- Textos em pt-BR. Botão: "Entrar com a Apple"; carregando: "Abrindo a Apple…".
- Sem as quatro variáveis, nada muda para ninguém.
- Nunca registrar chave, token ou e-mail em log.
- Login do Google e por e-mail: comportamento igual (os testes atuais passam sem mudar asserção).
- Testes de banco só em Postgres local com nome `_test` (`tests/db-guard.ts`).

## Review Focus
1. Pessoa cancela na tela da Apple: volta ao login com um aviso claro, não "Não foi possível entrar" (tarefa 2).
2. `provider` desconhecido, ou `apple` com as chaves ausentes: volta ao app com erro, nunca página quebrada (tarefa 2).
3. App antigo que abre `start` sem `provider`: continua no Google (tarefa 2).
4. Chave `.p8` colada com `\n` escrito, em base64 ou quebrada: as duas primeiras funcionam; a quebrada esconde o botão em vez de derrubar o servidor (tarefa 1).
5. Excluir a conta com a Apple fora do ar: os dados são apagados do mesmo jeito (tarefa 3).

## Tarefas
1. [Servidor](tarefa-1.md): variáveis, segredo e provedor.
2. [Tela e app](tarefa-2.md): botão e desvio pelo navegador.
3. [Exclusão, privacidade e fichas](tarefa-3.md).

## Depois do código (precisa do Fernando)
- Portal da Apple, com o login dele: ligar Sign in with Apple no App ID `br.app.bubbly`; criar o Services ID `br.app.bubbly.web` (domínio `app.bubbly.app.br`, retorno `https://app.bubbly.app.br/api/auth/callback/apple`); criar a chave `.p8` só com o OK dele; cadastrar `bubbly.app.br` em "Sign in with Apple for Email Communication", senão os e-mails não chegam a quem esconde o endereço.
- Variáveis no Railway (serviço web), teste real no TestFlight e só então a revisão da App Store, com OK dele.
