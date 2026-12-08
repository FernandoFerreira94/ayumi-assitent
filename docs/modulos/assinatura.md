# Assinatura do Bubbly (planos e cobrança do assinante)

**Finalidade:** cobrar o estabelecimento pelo plano do Bubbly (Individual e Empresa) pelo Mercado Pago da WEB CODE, e mostrar os planos no site. Tudo **desligado** por `BILLING_ENABLED` até o ok escrito do Fernando; hoje o uso é grátis e **não há bloqueio de acesso por plano**. Spec: `docs/superpowers/specs/2026-12-04-planos-cobranca-assinante-design.md`. Plano: `docs/superpowers/plans/2026-12-04-planos-cobranca-assinante.md`. Preços: `docs/decisoes/precos-finais-2026-12-07.md` (o `plans.json` é a fonte).

Não confundir com o **sinal** do cliente final ([carteira.md](carteira.md), `features/payments`): aquele cai na conta de cada estabelecimento (OAuth); este cai na conta da WEB CODE, com aplicação separada no painel do MP.

## Status (07/12)

| Parte | Estado |
| --- | --- |
| Preços e chaves (`plans.json`, `plans.ts`, `flags.ts`) | feito |
| Tabelas (migration `0122_billing.sql`), porta e adaptador do MP, regras de estado, webhook, conferência no worker | feito |
| Direitos por plano (`entitlements.ts`), sem bloqueio | feito |
| Regra pura do pós-cancelamento (`closure.ts`) | feito |
| Site com planos (`scripts/site-planos.mjs`, páginas do site) | feito |
| Ações do estabelecimento (assinar, cancelar, trocar para anual) e tela `/ajustes/plano` | **em andamento** |
| Admin lendo `billing_*` (Assinantes e Pagamentos) | **em andamento** (`BILLING_LIVE` ainda é `false`) |
| Pacote de mensagens avulso (migration 0123 prevista) | a fazer, desligado |
| Cancelar em 3 etapas, cortesia por período, só consulta de 90 dias, limpeza e tela "Conta encerrada" (migration 0124 prevista) | a fazer |

## Arquivos

- `src/features/billing/plans.json` + `plans.ts`: única fonte de preço (centavos inteiros). `getPlan`, `priceCents(plan, interval, method)` (Pix paga `pixDiscountPercent` a menos, arredondado para baixo), `autoAgendaPriceCents`, `PACKS`, `LAUNCH_FREE`. `available` = site mostra; `sellable` = app deixa assinar.
- `flags.ts`: `billingEnabled()` (só `"true"` liga) e `isCourtesyEmail()` (lista sem diferenciar caixa nem espaços).
- `gateway.ts` (porta `BillingGateway`: `createPreapproval`, `getPreapproval`, `getAuthorizedPayment`, `cancelPreapproval`) e `mercadopago-billing.ts` (adaptador, token `MP_BILLING_ACCESS_TOKEN`). Erros `MpApiError`/`MpAuthError` vêm de `features/payments/gateway`.
- `rules.ts`: `mapPreapprovalStatus` (`canceled` e `expired` são finais) e `matchesPlan` (`external_reference`, moeda BRL, intervalo e valor conferidos contra o `plans.json`).
- `apply.ts`: `applyPreapproval` e `applyAuthorizedPayment`, em transação com a linha travada; decidem só pelo que a API do MP devolveu, nunca pelo corpo do aviso nem pela ordem dos avisos.
- `webhook.ts` + `app/api/billing/mercadopago/route.ts`: rota **independente** da do sinal. Confere `x-signature` (`verifyMpSignature` com `MP_BILLING_WEBHOOK_SECRET`), grava `billing_events` (aviso repetido só responde 200), relê o recurso na API e aplica. Chave desligada: 200 sem processar. Erro inesperado: 500 (o MP repete; aplicar de novo é idempotente).
- `sync-run.ts` + `src/worker/index.ts` (fila `billing-sync`, a cada 15 min, só com a chave ligada): relê assinaturas `pending` com mais de 2 min e `active`/`past_due` com preapproval (pega aviso perdido e cancelamento feito direto no painel do MP); `pending` com mais de 24 h vira `expired` e a preapproval é cancelada no MP.
- `entitlements.ts`: `entitlementsFor(planId, withAutoAgenda)` e `usageState(used, franchise)` (`ok`, `warn80`, `capped`). Franquia de 400 mensagens e 70 conversas de IA por vaga, agrupadas pela faixa (2–3 = 3 vagas, 4–6 = 6, 7–10 = 10); Individual sem franquia de mensagens e com 150 conversas de IA; 5 mensagens por conversa. **Nada chama isto para bloquear**: o enforcement fica atrás de `BILLING_ENFORCE` (não existe, desligado).
- `closure.ts`: `closureDates(periodEnd)` (os 90 dias de "só consulta" começam no **fim do período pago**, não no clique de cancelar; aviso 7 dias antes da limpeza) e `accountPhase` (`normal`, `read_only`, `closed`; `closedAt` vence). Função pura, ainda sem quem a use.
- Site: `scripts/site-planos.mjs` reescreve os preços do `site/public/index.html` e `barbearia.html` a partir do `plans.json` (`--check` só compara). Teste: `tests/unit/site-planos.test.ts`.
- Em andamento: `actions.ts` (assinar, cancelar, trocar para anual), `view.ts`, seção `/ajustes/plano` em `features/settings/sections.ts` e `features/billing/ui/*`; `features/admin/queries.ts` (corpo das funções de cobrança).

## Tabelas (migration `0122_billing.sql`)

- `billing_subscriptions`: `tenant_id`, `plan_id`, `interval` (`month`/`year`), `payment_method` (`card` renova sozinho; `pix` é cobrança avulsa por período), `status` (`pending`, `active`, `past_due`, `canceled`, `expired`), `amount_cents`, `mp_preapproval_id` (único), `replaces_id` (troca mensal para anual, mantém histórico), `current_period_end`, `next_payment_at`, `canceled_at`. Índices parciais: no máximo uma `pending` e uma `active`/`past_due` por estabelecimento (as duas convivem na troca para anual).
- `billing_payments`: um pagamento do MP por linha (`mp_payment_id` único), `status` (`approved`, `pending`, `rejected`, `refunded`, `charged_back`, `cancelled`), `status_detail` só código. Trigger impede mudar `amount_cents`: o status avança, o valor não.
- `billing_events`: ids dos avisos já tratados (idempotência). Sem policy e sem GRANT.
- RLS ligada sem `FORCE`: `app_user` só **lê** a própria assinatura e pagamentos (`tenant_isolation`, SELECT). A escrita é do dono do banco (webhook, worker, actions via `getDb()`). Rollback no cabeçalho da migration. Próximas previstas: 0123 (pacote de mensagens) e 0124 (cortesia e só consulta), ainda não criadas.

## Variáveis

| Variável | Onde | Para quê |
| --- | --- | --- |
| `BILLING_ENABLED` | web e worker | `true` liga tudo; ausente = desligado |
| `BILLING_COURTESY_EMAILS` | web e worker | contas em cortesia (lista separada por vírgula); **nunca no repositório** (é público) |
| `MP_BILLING_ACCESS_TOKEN` | web e worker | token da aplicação "Bubbly Assinaturas" da WEB CODE |
| `MP_BILLING_WEBHOOK_SECRET` | web | confere `x-signature` do webhook |
| `MP_BILLING_COLLECTOR_ID` | web e worker (opcional) | quando definido, ignora avisos de outra conta recebedora |

Segredos só no Railway, colados pelo Fernando; a thread nunca digita nem lê valor. Webhook da aplicação: `https://app.bubbly.app.br/api/billing/mercadopago` (tópicos `subscription_preapproval` e `subscription_authorized_payment`).

## Fluxo

1. (em andamento) Ajustes › Plano › "Assinar": a action confere chave, cortesia, plano `sellable` e ausência de assinatura vigente; o valor sai do `plans.json`; cria a linha `pending` e a preapproval (`external_reference` = id da linha, idempotência pelo mesmo id) e leva à página do MP (cartão só lá, SAQ A).
2. O MP avisa o webhook. O Bubbly **relê** a preapproval ou a cobrança na API e só então aplica: `pending → active` (autorizada + 1º pagamento aprovado), `active → past_due` (cobrança recusada; o MP tenta de novo), `past_due → active` só por pagamento aprovado, `→ canceled` (app ou painel do MP). Estorno ou chargeback marca o pagamento e deixa a assinatura `past_due`.
3. Datas (`next_payment_at`, `current_period_end`) vêm do MP, que também decide quanto tempo dura a tentativa de cobrança.
4. Trocar para anual: nova linha `pending` com `replaces_id` e início no fim do período; quando a anual fica autorizada, ela vira `active` e a mensal é cancelada no MP, sem dupla cobrança no período. `applyPreapproval` devolve `cancelOldMpId` e quem chamou cancela depois do commit.
5. Cancelar não corta na hora: usa até `current_period_end`. Só depois entram os 90 dias de "só consulta" (parte 2, a fazer): novas reservas e automações param, nenhum aviso vai aos clientes finais, depois dos 90 dias os dados de operação são apagados e fica só o exigido por lei (`billing_*`).

## Estados

`pending` (aguarda pagamento; vence em 24 h) · `active` · `past_due` · `canceled` · `expired`. Cortesia por e-mail não cria linha em `billing_subscriptions` e não aparece em Assinantes; a tela mostra "Cortesia" e a action recusa assinar. Fase da conta (`closure.ts`): `normal`, `read_only`, `closed`.

## Como ligar (antes de `BILLING_ENABLED=true`, §10 da spec)

1. Termos e privacidade: assinatura, renovação, cancelamento, arrependimento de 7 dias, Mercado Pago como operador.
2. Nota fiscal da WEB CODE (manual ou integração futura).
3. Aviso a todos os usuários (Admin › Avisos e texto do `LaunchNotice`), com data.
4. Decidir teste grátis e bloqueio por plano.
5. Variáveis no Railway (web e worker) e webhook da aplicação "Bubbly Assinaturas".
6. Trocar `launchFree` para `false` no `plans.json` e rodar `node scripts/site-planos.mjs`.
7. Validação real só com ok do Fernando: uma assinatura em conta de teste do MP (ou valor mínimo), cancelada e devolvida em seguida.

Não ligar a chave nem mergear sem o ok do Fernando (cada merge passa por card de decisão).

## Cuidados

- Preço só no `plans.json`; "R$ 39,90" digitado em outro lugar é erro. Site e app não podem divergir (teste do site).
- Nunca confiar no corpo do aviso; nunca logar e-mail, payload ou token (use `errCode`).
- Tabela nova com `tenant_id` criada no futuro precisa entrar na limpeza dos 90 dias (parte 2).
- A thread do admin repaginado mexe em `features/admin`: ao ligar `BILLING_LIVE`, trocar só o corpo de `queries.ts`.
- Testes: `tests/unit/billing-*.test.ts` e `site-planos.test.ts`; banco em `tests/db/` só no Postgres `_test`, nunca com o `.env.local`.
