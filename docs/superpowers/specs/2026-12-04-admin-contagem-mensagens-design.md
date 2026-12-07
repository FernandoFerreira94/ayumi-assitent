# Contagem de mensagens do /admin (PR1 do admin repaginado)

Data: 04/12/2026. Aprovado pelo usuário na thread "Melhorar gestão de usuários no admin" (opção B, "faço já a correção da contagem como primeiro PR").

## Por quê

O /admin/uso mostrava "808 enviadas" para a Afrodite Studio com 17 agendamentos. Leitura do banco de produção (04/12, só SELECT): 774 dessas eram `kind = 'phone'` (a dona digitando no próprio celular, gravado pelo eco `fromMe` do webhook) e só 63 saíram do sistema. O número serve para estimar o custo da API oficial do WhatsApp (plano Empresa), então precisa contar só o que o sistema envia.

## Achados

1. `getUsage` (`src/features/admin/usage.ts`) e `getPlatformStats` (`src/features/admin/platform.ts`) contam toda mensagem `direction = 'out'`, inclusive `phone` e falhas.
2. O sistema envia **antes** de gravar (`recordMessage` depois do `sendText`). Quando o eco `fromMe` chega primeiro, `inbound.ts` grava a mensagem do sistema como `phone`, e o insert do sistema cai no `onConflictDoNothing` (tenant_id, external_id) e some. Resultado: o sistema fica subcontado e a dona supercontada.
3. "Agendamentos (30 dias)" conta só horários que **já passaram**; lembretes saem para os futuros. Afrodite: 18 passados x 79 criados.
4. Janela é "30 dias corridos" enquanto o cartão diz "no mês".

## Decisões

- **Mensagem do sistema** = `direction = 'out'` e `kind <> 'phone'` e `delivery` diferente de `'failed'` (null conta: é anterior à 0089 ou eco ainda sem status).
- **Mensagem do celular** = `kind = 'phone'`, mostrada à parte, em cinza, "fora da conta".
- **Período** = mês do calendário no fuso America/Sao_Paulo (mesmo cálculo de `platform.ts`).
- **Agendamentos** = criados no mês (`appointments.created_at`), sem cancelados.
- **Eco gravado primeiro**: `recordMessage` do sistema, ao bater no conflito com uma linha `kind = 'phone'` do mesmo `external_id`, assume a linha: troca `kind`, `appointment_id`, `intent` pelos do sistema e mantém `delivery` já recebido (ou "pending" se null). Linha que não é `phone` continua intocada (devolve null como hoje).
- Sem backfill dos dados antigos (só existem desde 29/11; casar texto é frágil). Anotado como limitação.
- Sem migration neste PR.

## Fora deste PR

Finalidade de cada mensagem (agendamento, lembrete, sinal...), contador de IA, telas novas (prancha `/mnt/project-files/admin-repaginado/prancha-admin.html`). Vêm nos PRs seguintes, com design próprio.
