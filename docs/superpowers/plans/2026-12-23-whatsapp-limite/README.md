# Limite e saldo único do WhatsApp oficial: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** nenhum envio pago pela Bubbly sai sem saldo do salão, com um saldo só (aviso gasta 1, marketing gasta 10).

**Architecture:** um registro de uso (`wa_usage`) com reserva antes do envio e acerto depois. A regra de saldo é pura (`billing/wa-balance.ts`), o direito do salão vem do plano (`billing/wa-allowance.ts`) e a conferência envolve a porta dentro de `messagingForTenant`, então quem envia não muda.

**Tech Stack:** Next.js 16, Drizzle, Postgres (RLS), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-whatsapp-gupshup-pacotes-design.md` (§2, §7.1 e §7.2). Esta é a parte 1 da §8.

## Global Constraints

- Pesos: `notice` = 1, `marketing` = 10, definidos só em `billing/wa-balance.ts`.
- Mês civil de Brasília (`src/lib/dates.ts`, UTC-3 fixo).
- 400 mensagens por vaga: faixas 2 a 3 = 1.200, 4 a 6 = 2.400, 7 a 10 = 4.000.
- Pacotes `msgs_500` e `msgs_1000` ficam como estão. Pacote vale até o fim do mês civil seguinte ao pagamento.
- Só o provedor `gupshup` tem limite. `evolution` e `meta` se comportam exatamente como hoje.
- Migration `0160` (a 0159 é do PR 497). Só aditiva, com rollback no cabeçalho. Aplicar só em Postgres local `_test`, e só com a liberação do Fernando.
- Erros de tela só em `src/lib/errors.ts`, em pt-BR. Log sem telefone nem texto de mensagem.
- Sem dependência nova. Sem tela nova.
- Commit por tarefa, só com os arquivos da tarefa. Quem coordena envia e abre o PR.

## Decisões tomadas neste plano

1. **A reserva não trava a linha de `tenants`.** As filas gravam em `messages` dentro da própria transação, e a FK segura essa linha (`FOR KEY SHARE`). Um `FOR UPDATE` em outra conexão esperaria para sempre. A trava é `pg_advisory_xact_lock(hashtext('wa-usage:<tenant>'))`, com `lock_timeout` de 3 s.
2. **`franchise` é gravado em cada linha de `wa_usage`.** Sem isso, mudar de faixa em janeiro reescreveria quanto dezembro gastou dos pacotes. O mês passado usa o valor da última linha dele.
3. **`MessagingQuotaError` estende `MessagingOfflineError`.** As filas já fazem com "offline" o que a spec pede: devolvem o aviso e não o contam como recusado.
4. **Conta sem assinatura.** Teste grátis usa a menor faixa (1.200). Cortesia e cobrança desligada usam a faixa que comporta as profissionais ativas. A spec não define; vai no PR para o Fernando ver.
5. **Individual nunca envia pelo saldo da Bubbly.** `entitlementsFor("individual").msgFranchise` é `Infinity`, o que seria envio pago sem limite.
6. **`gupshup` já entra no `CHECK` e no tipo**, sem adaptador: o salão fica sem porta até a parte 2. Assim o saldo é testável com um salão real.
7. **Reembolso tira o pacote inteiro da conta**, inclusive o que ele cobriu: o dinheiro voltou inteiro.

**Fica para depois:** alertas de 80% e 100%, faixas e compra (parte 3, com a prancha); adaptador, webhook e chave `WHATSAPP_GUPSHUP_ENABLED` (parte 2); modelo de marketing da Divulgação (parte 4).

## Review Focus

1. Dois envios ao mesmo tempo com saldo para um só: exatamente um sai (tarefa 4).
2. Envio dentro de uma transação que já gravou em `messages`: a reserva não trava (tarefa 4).
3. A mensagem saiu e o acerto no banco falhou: o envio conta como feito e não repete (tarefa 5).
4. Envio às 23h do último dia do mês em Brasília, já dia 1 em UTC: conta no mês antigo (tarefa 1).
5. Aviso de falha repetido, ou que chega depois do "entregue": não devolve saldo indevido (tarefa 4).

## Tarefas

| # | Entrega | Depende de |
|---|---|---|
| [1](tarefa-1.md) | Regra pura de peso e saldo | |
| [2](tarefa-2.md) | Tabela `wa_usage` e provedor `gupshup` sem porta | |
| [3](tarefa-3.md) | Direito do salão no mês | 1 |
| [4](tarefa-4.md) | Reserva, acerto e devolução | 1, 2, 3 |
| [5](tarefa-5.md) | Porta com limite, erros e filas | 4 |
| [6](tarefa-6.md) | Divulgação no saldo único e fichas | 5 |

## Como testar

Banco `_test` local, conforme `AGENTS.md` (seção "Git e ambiente"), em container próprio na porta 54351 com o nome `limite_test`. Por tarefa: `pnpm vitest run <arquivo>`. No fim: `pnpm typecheck`, `pnpm lint` e `pnpm test`.
