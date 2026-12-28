# Comandos do dono pelo WhatsApp · Plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans, tarefa por tarefa, em Sonnet. **Só começar com o ok do Fernando.**

**Goal:** o dono escreve do próprio celular para o suporte e a Bubbly salva contato, libera dias grátis e manda boas-vindas.
**Architecture:** `handleBolha` ganha um desvio logo depois da checagem de mensagem repetida. O Haiku preenche um formulário (JSON garantido pela API); código puro valida, monta a confirmação e, depois do "sim", grava e envia. Os dias de quem não tem conta ficam em `platform_leads` e entram no primeiro acesso.
**Tech Stack:** Next.js 16, Postgres (SQL via Drizzle), `claude-haiku-5-5` por `features/ai/haiku.ts`, Evolution, Vitest. Sem dependência nova.
**Spec:** `docs/superpowers/specs/2026-12-28-comandos-do-dono-design.md`

## Global Constraints
- O número do dono nunca entra no repositório (público). Testes usam `+5511988887777` e afins.
- Dias: inteiro de 1 a 90. Confirmação: 15 minutos, uso único. Por dia (São Paulo): 10 liberações, 20 boas-vindas.
- O modelo nunca grava, envia nem escreve a confirmação. Dias ou mensagem sempre exigem "sim".
- Log, push e ntfy sem nome, telefone, e-mail ou texto.
- Textos: "Bubbly", nunca "Bolha"; sem travessão; neutros. Tela segue `docs/regras-ui.md` e as peças de `docs/modulos/liquid-glass.md`.
- Migration: hoje a próxima livre é a `0179` (a `0177` está no PR 598); reler na `main` e nos PRs abertos. Merge só com o ok do Fernando.
- Banco só `_test` (`bash scripts/test-db-nuvem.sh`).

## Review Focus
- Telefone incompleto ou inventado pelo modelo: pergunta de novo, nunca grava (tarefa 3).
- Dois "sim" seguidos ou webhook repetido: uma liberação e uma mensagem (tarefa 4).
- Número estrangeiro com os mesmos dígitos finais do dono: tratado como pessoa comum (tarefa 1).
- Banco grava e o WhatsApp falha: a resposta diz o que foi feito e o que não foi (tarefa 4).
- "Sim" que responde a outra coisa, sem pedido aberto ou vencido: não executa nada (tarefa 4).

## Tarefas
| Tarefa | Entrega testável |
|---|---|
| [1. Banco e número do dono](tarefa-1.md) | O Admin salva, desliga e a Bubbly reconhece o número |
| [2. Dias grátis e reserva](tarefa-2.md) | Conta em teste ganha dias; conta nova recebe os reservados |
| [3. Entender o pedido](tarefa-3.md) | Mensagem vira formulário validado; bateria de casos |
| [4. Confirmar e fazer](tarefa-4.md) | Conversa completa pelo webhook |
| [5. Contatos no Admin, limpeza e fichas](tarefa-5.md) | Lista, exclusão, retenção e documentação |

Um PR só. Ao fim: `pnpm typecheck && pnpm lint && pnpm test`, `graphify update .`. O código vai ao ar desligado: sem número salvo, nada muda.
**Desligar:** Admin > Suporte > "Comandos pelo meu WhatsApp" > Desligar. Vale na mensagem seguinte.

**Se o Fernando escolher PIN:** acrescentar antes da tarefa 4 a coluna `owner_pin_hash` (scrypt), o campo no Admin e, em pedido com dias, trocar o "sim" pelo PIN: 3 erros desligam os comandos e avisam o dono, e a mensagem com o PIN é gravada como `[pin]`.
