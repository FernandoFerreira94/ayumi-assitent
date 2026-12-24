# Assinatura do Bubbly (planos e cobrança do assinante)

**Finalidade:** cobrar o estabelecimento pelo plano do Bubbly (Individual e Empresa) pelo Mercado Pago da WEB CODE, e mostrar os planos no site. Tudo **desligado** por `BILLING_ENABLED` e `BILLING_CHECKOUT_ENABLED` (esta abre só o caminho do pagamento) até o ok escrito do Fernando; hoje o uso é grátis e **não há bloqueio de acesso por plano**. Spec: `docs/superpowers/specs/2026-12-04-planos-cobranca-assinante-design.md`. Plano: `docs/superpowers/plans/2026-12-04-planos-cobranca-assinante.md`. Preços: `docs/decisoes/precos-finais-2026-12-07.md` (o `plans.json` é a fonte).

Não confundir com o **sinal** do cliente final ([carteira.md](carteira.md), `features/payments`): aquele cai na conta de cada estabelecimento (OAuth); este cai na conta da WEB CODE, com aplicação separada no painel do MP.

## Status (07/12)

| Parte | Estado |
| --- | --- |
| Preços e chaves (`plans.json`, `plans.ts`, `flags.ts`) | feito |
| Tabelas (migration `0122_billing.sql`), porta e adaptador do MP, regras de estado, webhook, conferência no worker | feito |
| Direitos por plano (`entitlements.ts`), sem bloqueio | feito |
| Site com planos (`scripts/site-planos.mjs`, páginas do site) | feito |
| Ações do estabelecimento (assinar, cancelar, trocar para anual, trocar de plano) e tela `/ajustes/plano` | feito (atrás de `BILLING_ENABLED`) |
| Admin lendo `billing_*` (Assinantes e Pagamentos) | feito no código; `BILLING_LIVE` segue a chave |
| Pacote de mensagens avulso (`0123_billing_message_packs.sql`, `packs.ts`) | feito, sem tela de compra ligada |
| Cancelar em 3 etapas, oferta de 14 dias, cortesia por período (`0124_billing_courtesy_closure.sql`, `courtesy.ts`) | feito |
| Só consulta de 90 dias, guarda de escrita, aviso de 7 dias, limpeza e tela "Conta encerrada" com "Começar de novo" | feito |
| Cortesia concedida pelo admin (`features/admin/courtesy-*.ts`) | feito |
| Validação real no MP e e-mail/NF/termos para ligar a chave | **pendente** (ver "Pendências") |

## Pendências reais

- **Step 0 da Task 15, no sandbox do MP, ainda não feito:** confirmar que `PUT /preapproval` com `paused` não cobra e que retomar (`authorized`) volta a cobrar ao fim da cortesia, e se a retomada cobra na hora ou só na data. O código assume isso (`pausePreapproval` ao conceder, `resumeEndedCourtesies` ao acabar); sem a confirmação, não ligar a chave.
- **Não existe e2e com a chave ligada.** `plano.spec.ts` e `ajustes.spec.ts` rodam com `BILLING_ENABLED` desligado; o fluxo cancelar, só consulta e conta encerrada só tem teste unitário e de banco.
- **`onlineChargeAction` (`features/payments/charge-actions.ts`) não mostra o texto do "só consulta":** em conta só para consulta devolve o erro genérico em vez da mensagem de `ACCOUNT_READ_ONLY`.
- **No reinício ("Começar de novo") as assinaturas `canceled` viram `expired`**, para o job `account-closure` não recolocar a conta em "só consulta" por um cancelamento antigo. Pagamentos e cortesias ficam; só o status muda.
- **Decisão de 07/12: nada é enviado aos clientes finais** do estabelecimento (nem aviso de "só consulta", nem de encerramento); só o dono é avisado, por e-mail. Qualquer envio novo a cliente final nessa fase precisa de nova decisão.

## Arquivos

- `src/features/billing/plans.json` + `plans.ts`: única fonte de preço (centavos inteiros). `getPlan`, `priceCents(plan, interval, method)` (Pix paga `pixDiscountPercent` a menos, arredondado para baixo), `autoAgendaPriceCents`, `PACKS`, `LAUNCH_FREE`. `available` = site mostra o botão Contratar (false vira "Em breve", sem link; Empresa está assim desde 09/12); `sellable` = app deixa assinar.
- `flags.ts`: `billingEnabled()` (só `"true"` liga), `checkoutOpen()` (`BILLING_CHECKOUT_ENABLED="true"` ou `billingEnabled()`) e `isCourtesyEmail()` (lista sem diferenciar caixa nem espaços).
- `gateway.ts` (porta `BillingGateway`: `createPreapproval`, `getPreapproval`, `getAuthorizedPayment`, `cancelPreapproval`) e `mercadopago-billing.ts` (adaptador; o token vem de `receiver.ts`, e `MP_BILLING_ACCESS_TOKEN` é só reserva). Erros `MpApiError`/`MpAuthError` vêm de `features/payments/gateway`.
- **Conta que recebe (`receiver.ts`, migration `0150_billing_receiver.sql`, desenho de 17/12, prancha `bubbly/prancha-recebimento-admin.html`):** o admin conecta a conta do Mercado Pago por OAuth em `/admin/recebimento` (aplicação "Bubbly Assinaturas": `MP_BILLING_CLIENT_ID` e `MP_BILLING_CLIENT_SECRET`; o redirect `/api/admin/recebimento/callback` precisa estar cadastrado no painel do MP). Tabela `billing_receiver`: uma linha, sem GRANT para `app_user`, tokens cifrados por `google/token-crypto` (mesma rotina dos salões). `resolveBillingToken`: sem linha vale a variável; com linha vale o token salvo, renovado quando faltam menos de 30 dias (acesso de 180 dias, renova a cada ~5 meses); **com linha nunca cai na variável**. 401/403 do MP (`reportReceiverRefusal`) ou refresh recusado gravam `last_error`, mostram faixa no painel e mandam push e ntfy ao admin (uma vez enquanto o erro estiver marcado; reconectar limpa). `saveReceiver` recusa trocar de conta com assinatura no cartão (`payment_method = card`, `mp_preapproval_id` e status `active`, `past_due` ou `pending`) com `BILLING_RECEIVER_LOCKED`; reconectar a mesma conta vale sempre; sem linha, compara com `MP_BILLING_COLLECTOR_ID`. O Pix passa à conta nova na próxima cobrança. `billingCollectorId` (webhook, sync e conferência ao assinar) usa a conta conectada; sem ela, `MP_BILLING_COLLECTOR_ID`. Código no ar antes da migration: tabela ausente = sem conta conectada. Testes: `tests/unit/billing-receiver.test.ts`, `tests/db/billing-receiver.test.ts`. **Pendência:** teste real no ambiente de teste do MP (conectar conta de teste e criar assinatura por ela); migration em produção só com OK do Fernando.
- `rules.ts`: `mapPreapprovalStatus` (`canceled` e `expired` são finais) e `matchesPlan` (`external_reference`, moeda BRL, intervalo e valor conferidos contra o `plans.json`).
- `apply.ts`: `applyPreapproval` e `applyAuthorizedPayment`, em transação com a linha travada; decidem só pelo que a API do MP devolveu, nunca pelo corpo do aviso nem pela ordem dos avisos.
- `webhook.ts` + `app/api/billing/mercadopago/route.ts`: rota **independente** da do sinal. Confere `x-signature` (`verifyMpSignature` com `MP_BILLING_WEBHOOK_SECRET`), grava `billing_events` (aviso repetido só responde 200), relê o recurso na API e aplica. Cadastro fechado (`checkoutOpen`): 200 sem processar. Erro inesperado: 500 (o MP repete; aplicar de novo é idempotente).
- `sync-run.ts` + `src/worker/index.ts` (fila `billing-sync`, a cada 15 min, só com o cadastro aberto, `checkoutOpen`): relê assinaturas `pending` com mais de 2 min e `active`/`past_due` com preapproval (pega aviso perdido e cancelamento feito direto no painel do MP); `pending` com mais de 24 h vira `expired` e a preapproval é cancelada no MP.
- `entitlements.ts`: `entitlementsFor(planId, withAutoAgenda)` e `usageState(used, franchise)` (`ok`, `warn80`, `capped`). Franquia de 400 mensagens e 70 conversas de IA por vaga, agrupadas pela faixa (2–3 = 3 vagas, 4–6 = 6, 7–10 = 10); Individual sem franquia de mensagens e com 150 conversas de IA; 5 mensagens por conversa. O único limite ligado é o do WhatsApp pago pela Bubbly (`wa-allowance.ts`, `wa-balance.ts`): [saldo único](whatsapp/envio.md#saldo-único-whatsapp-pago-pela-bubbly).
- `seats.ts` e `seat-limit.ts`: limite de pessoas pelo plano, o único bloqueio por plano que existe (vale também com a cobrança desligada). Regra em [equipe.md](equipe.md).
- `free-plan-action.ts` (`setFreePlanAction`): a dona troca entre Individual e Empresa sem pagar, só com a cobrança desligada ou em cortesia; com ela ligada devolve `BILLING_UNAVAILABLE`. Voltar ao Individual com 2 ou mais ativas devolve `BILLING_SEATS_EXCEED`.
- `closure.ts`: `closureDates(periodEnd)` (os 90 dias de "só consulta" começam no **fim do período pago**, não no clique de cancelar; aviso 7 dias antes da limpeza) e `accountPhase` (`normal`, `read_only`, `closed`; `closedAt` vence). Função pura.
- `courtesy.ts`: `grantCourtesy` (cortesia de 14, 30, 60 ou 90 dias, origem `cancel_offer` ou `admin`; com cartão **pausa** a preapproval no MP e empurra `next_payment_at`/`current_period_end`; se o MP falhar nada é gravado; `cancel_offer` vale uma vez por assinatura: lock por estabelecimento + índice único), `activeCourtesy`, `resumeEndedCourtesies` (retoma no MP o que o MP ainda diz `paused`, só para cortesia encerrada nos últimos 30 dias; roda no `billing-sync`).
- `actions.ts`: `startSubscriptionAction`, `cancelSubscriptionAction` (motivo + opt-in de novidades; cancela a renovação no MP, usa até o fim do período pago), `acceptRetentionOfferAction` (oferta de 14 dias das etapas 1 e 2 do cancelar), `switchToYearlyAction`, `changePlanAction` (subir vale na hora; descer fica em `pending_change` até a próxima cobrança aprovada), `syncMySubscriptionAction`, `restartAccountAction` ("Começar de novo"). Telas em `features/billing/ui/` (`CancelFlow` em 3 etapas, `StayedCard`, `ReadOnlyCard`, `AccountClosed`). A tela `app/conta-encerrada` fica fora do layout do app (sem barra de navegação); com `closed_at` o layout do app redireciona para ela.
- `closure-run.ts` (fila `account-closure`, de hora em hora, só com a chave ligada): (1) quem cancelou e passou do fim do período pago, sem cortesia em curso, entra em "só consulta" (`read_only_since` = fim do período, `purge_at` = +90 dias); (2) e-mail ao **dono** 7 dias antes da limpeza (`closure-email.ts`; reserva `purge_warned_at` antes de enviar, libera se nada saiu); (3) depois de `purge_at` chama `purge.ts`. Só vale a assinatura mais recente que já foi de verdade; cortesia por e-mail (`BILLING_COURTESY_EMAILS`) nunca entra no pós-cancelamento. Cada passo é idempotente e erro de um estabelecimento não para os outros.
- `purge.ts` (`purgeTenantData`): apaga **toda** tabela com `tenant_id` que não esteja em `KEEP_TABLES` (`tenants`, `billing_subscriptions`, `billing_payments`, `billing_message_packs`, `billing_courtesy_grants`, `billing_events`, `memberships`), na ordem das FKs, na mesma transação, só se o estabelecimento ainda está em "só consulta" e vencido (quem reativou no meio não é tocado). Antes, fora do banco, revoga o Google e remove a instância do WhatsApp. A linha de `tenants` fica anonimizada ("Estabelecimento encerrado", contatos, endereço, modelos de mensagem e instância zerados) com `closed_at`. Tabela nova com `tenant_id` é apagada por padrão: só entra em `KEEP_TABLES` o que a lei exige guardar.
- Guarda de "só consulta": `lib/read-only.ts` (`isTenantReadOnly`: `read_only_since` ou `closed_at`), `lib/tenant.ts` (`requireWritableTenant` lança `AccountReadOnlyError`, código `ACCOUNT_READ_ONLY`) e `lib/writable.ts` (`writableOrReadOnly` para actions que devolvem `ActionResult`). Toda action de escrita (agenda, clientes, serviços, horários, finanças, mensagens, pagamentos, produtos, etc.) passa por ela; a varredura de teste (`tests/unit/writable-guard.test.ts`) falha se surgir action nova sem a guarda. Jobs e entradas automáticas filtram por `read_only_since is null and closed_at is null`: lembretes (`reminders/run.ts`), avisos ao dono (`owner-notices/run.ts`), respostas do WhatsApp (`messaging/inbound.ts`), link do sinal `/p/[token]` (`payments/pay-page.ts`), conferência do sinal (`payments/sync-run.ts`), despesas recorrentes e concluir sozinho.
- Cortesia pelo admin: `features/admin/courtesy-actions.ts` (`grantCourtesyAdminAction`, só com `requireAdmin`), `courtesy-core.ts` (valida, concede, grava `courtesy_granted` em `admin_audit_log` e só então avisa), `courtesy-rules.ts` (esquema, texto e prévia "Sem cobrança até …"), `courtesy-notify.ts` (push + e-mail só ao responsável). Ver [admin.md](admin.md).
- Página de pagamento `/assinar` (`app/assinar/page.tsx`, fora do layout do app, `noindex`): o que aparece sai de `pay-state.ts#payState`, nesta ordem: app da loja, visitante, quem não é dono, conta encerrada, cadastro fechado ("abre em breve"), cortesia e o estado do plano (escolher, confirmando, já assina, cobrança recusada). `chargeDay` dá o dia da primeira cobrança (null = hoje). Telas: `ui/PayPage.tsx`, `PayForm.tsx` (preço, período, e-mail do Mercado Pago; visitante vai ao login) e `ManageSubscription.tsx` (anual, ajustar). A volta do Mercado Pago é `/assinar?voltou=1`, ou `voltou=anual` na troca para anual (`backUrl` em `actions.ts`); pendente sem `voltou` mostra a escolha de novo. A data de início sai de `first-charge.ts#chargeStartAt` (o maior entre o fim do teste e o fim do período já pago de uma cancelada), usada pela ação, por `apply.ts` e pela tela, que a recalcula enquanto está aberta.
- App da loja: a página não mostra preço nem caminho para pagar (só "Voltar para a agenda") (conferido no servidor e no aparelho, `useNativeShell`), e `startSubscriptionAction`, `switchToYearlyAction` e `changePlanAction` recusam o `BubblyApp/` com `BILLING_UNAVAILABLE`.
- Escolha do site (`site-choice.ts`): `/assinar` é pública no `proxy`. Quem precisa entrar passa por `/login?plano=&ia=&periodo=`: o `proxy` guarda a escolha no cookie `bubbly_plano` (1 dia) e o link de confirmação de e-mail leva os mesmos parâmetros (vale em outro navegador). O `/entrar` devolve a `/assinar?plano=…` com o cadastro aberto (`checkoutOpen`) e fora do app da loja, antes do `/primeiro-acesso`; convite e `/sem-acesso` vêm primeiro; apaga o cookie. O `SeatUpgradeSheet` ainda usa `planSheetHref` (`/ajustes/plano?plano=…` abre a folha marcada). O app do iPhone não abre `/assinar` (`well-known.ts`). Testes: `tests/unit/site-plan-choice.test.ts`, `tests/unit/entrar-route.test.ts`, `tests/unit/login-form-callback.test.tsx`.
- Site: `scripts/site-planos.mjs` reescreve os preços do `site/public/index.html` e `barbearia.html` e o botão Contratar de cada cartão a partir do `plans.json` (`--check` só compara); o Contratar aponta para `https://app.bubbly.app.br/assinar?de=site[&seg=barbearia]` (`data-base`). A seção `#planos` é uma escolha guiada (período, sozinho/equipe, tamanho, Agenda automática) com tabela comparativa; lógica em `site/public/js/planos.js` (detalhes em `site/README.md`). Teste: `tests/unit/site-planos.test.ts`.
- `view.ts`: `PlanView` (inclui `courtesyUntil` e `retentionOfferUsed`) e seção `/ajustes/plano` em `features/settings/sections.ts`; `features/admin/queries.ts` (corpo das funções de cobrança).
- Meu plano (17/12): `/ajustes/plano` abre também com a cobrança desligada e usa `ui/MyPlan.tsx` (variação A da prancha), com `PlanDetailSheet` para cada plano e a troca grátis por `setFreePlanAction`. `PlanView.accountPlan` traz o plano da conta em todo estado. Menu: "Meu plano" na Conta e "Pacotes" (`/planos`) em Gestão; `ProfilePlanCard` no topo de Meu perfil, só para a dona. Agenda automática em "Em breve" (`plans.json` `autoAgendaAvailable: false`): assinar com ela devolve `BILLING_PLAN_UNAVAILABLE`. No app do iPhone a tela é `ui/StorePlan.tsx`, sem preço nem assinatura (ver a regra de loja em [apps-loja.md](apps-loja.md)).

## Tabelas (migration `0122_billing.sql`)

- `billing_subscriptions`: `tenant_id`, `plan_id`, `interval` (`month`/`year`), `payment_method` (`card` renova sozinho; `pix` é cobrança avulsa por período), `status` (`pending`, `active`, `past_due`, `canceled`, `expired`), `amount_cents`, `mp_preapproval_id` (único), `replaces_id` (troca mensal para anual, mantém histórico), `current_period_end`, `next_payment_at`, `canceled_at`. Índices parciais: no máximo uma `pending` e uma `active`/`past_due` por estabelecimento (as duas convivem na troca para anual).
- `billing_payments`: um pagamento do MP por linha (`mp_payment_id` único), `status` (`approved`, `pending`, `rejected`, `refunded`, `charged_back`, `cancelled`), `status_detail` só código. Trigger impede mudar `amount_cents`: o status avança, o valor não.
- `billing_events`: ids dos avisos já tratados (idempotência). Sem policy e sem GRANT.
- RLS ligada sem `FORCE`: `app_user` só **lê** a própria assinatura e pagamentos (`tenant_isolation`, SELECT). A escrita é do dono do banco (webhook, worker, actions via `getDb()`). Rollback no cabeçalho da migration. Pacote de mensagens avulso na `0123_billing_message_packs.sql` e cortesia/só consulta na `0124` (abaixo).

## Tabelas da parte 2 (migrations `0123` e `0124`)

- `0123_billing_message_packs.sql`: `billing_message_packs` (compra única de 500 ou 1000 mensagens, `mp_payment_id` único, `valid_until` = fim do ciclo seguinte). Só leitura para `app_user`.
- `0124_billing_courtesy_closure.sql`: `billing_courtesy_grants` (`days`, `source` `cancel_offer` ou `admin`, `reason`, `granted_by`, `starts_at`, `ends_at`; índice único parcial `(subscription_id) where source = 'cancel_offer'`; leitura própria para `app_user`); `billing_subscriptions.cancel_reason` e `marketing_opt_in`; em `tenants`: `read_only_since`, `purge_at`, `purge_warned_at`, `closed_at` (índice parcial `tenants_purge_at`). Rollback no cabeçalho da migration.

## Variáveis

| Variável | Onde | Para quê |
| --- | --- | --- |
| `BILLING_ENABLED` | web e worker | `true` liga tudo; ausente = desligado |
| `BILLING_CHECKOUT_ENABLED` | web e worker | `true` abre só o cadastro do pagamento: assinar, trocar, cancelar, oferta de 14 dias, atualizar, tela de Plano, webhook, `billing-sync` e telas de cobrança do admin. Não liga só consulta, limpeza, avisos de fim de teste, limites nem "Começar de novo"; ausente = desligado |
| `BILLING_COURTESY_EMAILS` | web e worker | contas em cortesia (lista separada por vírgula); **nunca no repositório** (é público) |
| `MP_BILLING_ACCESS_TOKEN` | web e worker | token da aplicação "Bubbly Assinaturas" da WEB CODE; reserva: só vale sem conta conectada em `/admin/recebimento` |
| `MP_BILLING_CLIENT_ID` e `MP_BILLING_CLIENT_SECRET` | web | OAuth da aplicação "Bubbly Assinaturas", para conectar a conta em `/admin/recebimento` |
| `MP_BILLING_WEBHOOK_SECRET` | web | confere `x-signature` do webhook |
| `MP_BILLING_COLLECTOR_ID` | web e worker (opcional) | quando definido, ignora avisos de outra conta recebedora |

Segredos só no Railway, colados pelo Fernando; a thread nunca digita nem lê valor. Webhook da aplicação: `https://app.bubbly.app.br/api/billing/mercadopago` (tópicos `subscription_preapproval` e `subscription_authorized_payment`).

## Fluxo

1. (em andamento) Ajustes › Plano › "Assinar": a action confere chave, cortesia, plano `sellable` e ausência de assinatura vigente; o valor sai do `plans.json`; cria a linha `pending` e a preapproval (`external_reference` = id da linha, idempotência pelo mesmo id) e leva à página do MP (cartão só lá, SAQ A).
2. O MP avisa o webhook. O Bubbly **relê** a preapproval ou a cobrança na API e só então aplica: `pending → active` (autorizada + 1º pagamento aprovado), `active → past_due` (cobrança recusada; o MP tenta de novo), `past_due → active` só por pagamento aprovado, `→ canceled` (app ou painel do MP). Estorno ou chargeback marca o pagamento e deixa a assinatura `past_due`.
3. Datas (`next_payment_at`, `current_period_end`) vêm do MP, que também decide quanto tempo dura a tentativa de cobrança. Exceção: quem assina durante o teste grátis só é cobrado no fim dele (`first-charge.ts#firstChargeAt`: `trial_ends_at` + 1 ms, nunca menos de 10 min à frente; teste encerrado cobra na hora). `startSubscriptionAction` envia essa data como início ao MP e, enquanto o teste corre e sem cortesia, `applyPreapproval` não deixa `next_payment_at`/`current_period_end` de assinatura ativa ficarem antes dela (cancelar no teste vale até o fim dele). **Nunca duas assinaturas pagáveis ou autorizadas** (só a troca para anual convive com a mensal até ativar). Com link pendente, `rules.ts#pendingLinkAction` decide pelo que o MP devolve: reaproveita (mesma escolha, com endereço e com a data de início que um novo levaria, `linkStartStillRight`); cancela e troca (outra escolha, data vencida ou sem endereço; se o MP não confirmar o cancelamento, `BILLING_UNAVAILABLE` e nada muda); já autorizado ou pausado lá (aviso ainda não chegou): aplica pelo `applyPreapproval`, devolve `BILLING_ALREADY_ACTIVE` e não cria outro. O checkout trava a linha `pending` antes de ler a vigente, para uma ativação simultânea não passar entre as duas leituras. Data do MP anterior ao fim do teste gera o aviso `billing_next_payment_before_trial_end`.
4. Trocar para anual: nova linha `pending` com `replaces_id` e início no fim do período (nunca a menos de 10 min de agora, `first-charge.ts#notTooSoon`); quando a anual fica autorizada, ela vira `active` e a mensal é cancelada no MP, sem dupla cobrança no período. `applyPreapproval` devolve `cancelOldMpId` e quem chamou cancela depois do commit.
5. Cancelar (3 etapas, com motivo): nas etapas 1 e 2 há a oferta de 14 dias de cortesia (uma por assinatura); se aceita, a preapproval é pausada no MP e a cobrança volta sozinha no fim. Se segue, cancela a renovação no MP e o estabelecimento usa até `current_period_end`.
6. Fim do período pago sem renovação: `account-closure` põe a conta em "só consulta" por 90 dias (lê agenda e clientes, exporta os dados, apaga já ou reativa pagando, com tudo de volta; reservas, automações, lembretes, IA do WhatsApp e link do sinal param; **nenhum aviso vai aos clientes finais**). Reativar zera `read_only_since`/`purge_at`.
7. Dia 83: e-mail ao dono. Dia 90: limpeza (`purge.ts`); o login continua e leva à tela "Conta encerrada" com "Começar de novo" (conta vazia, links novos; o link antigo não volta; assinaturas `canceled` viram `expired`).
8. Cortesia: `cancel_offer` (oferta ao cancelar) ou `admin`. Soma ao que já está pago, nunca cobra antes de `ends_at`. Cortesia por e-mail (`BILLING_COURTESY_EMAILS`) é outra coisa e nunca entra no pós-cancelamento.

## Teste grátis (migration `0145_tenant_trial.sql`)

Spec: `docs/superpowers/arquivo/specs/2026-12-10-teste-gratis-14-dias-design.md`. Só age com `BILLING_ENABLED` ligada.

- **Fim do teste:** `tenants.trial_ends_at` = `max(created_at + 7 dias, 07/01/2027 23:59:59.999 SP)` (era 14 dias até 17/12/2026; `0151_trial_7_dias.sql` recalculou quem estava no padrão) (`trial.ts`, `LAUNCH_TRIAL_END`). Conta existente recebe o corte de lançamento. "Começar de novo" **não** dá teste novo: a data antiga fica e a conta reiniciada precisa assinar (o job a leva a só consulta, com 90 dias contados de agora).
- **Colunas:** `trial_ends_at` (not null, default SQL igual à regra), `trial_warned_at` (aviso de 3 dias), `trial_last_day_at` (aviso do último dia).
- **Assinatura vigente** (protege do fim do teste e dos avisos): `active`, `past_due`, `pending` criada há menos de 24 h, ou `canceled` com período em curso. Cortesia por e-mail nunca recebe aviso nem só consulta.
- **Job `account-closure`** (`closure-run.ts`, de hora em hora, antes do passo de cancelados): (1) teste vencido, sem vigente e sem nenhuma assinatura `canceled` (essa segue o fluxo pós-cancelamento) vira só consulta com `read_only_since = trial_ends_at` e `purge_at = +90 d`; (2) avisos ao dono: push só nos aparelhos da dona (`pushTenant`; gerente e profissional não pagam) + e-mail só ao dono, 3 dias antes (dia civil em SP) e no último dia; reserva condicional antes de enviar, libera se nada saiu; se a primeira rodada já cai no último dia, manda só o dele e marca os dois. Textos em `trial-notice.ts`; (3) na véspera, WhatsApp da Bubbly à dona, desligado por padrão (`SUPPORT_NOTICES_ENABLED`, ver [bolha.md](bolha.md)).
- **Tela:** `loadPlanView` devolve `state: "trial"` (com `trialEndsAt`) quando não há assinatura em curso e o teste não venceu; só consulta sem nenhuma `canceled` tem `readOnlyReason: "trial"` ("Seu teste grátis acabou", botão Assinar). `layout.tsx` mostra `TrialBanner` nos últimos 3 dias (chave ligada, sem só consulta, sem vigente, sem cortesia) e `ReadOnlyBanner cta="Assinar"` quando o só consulta veio do teste. Na equipe, `TrialBanner` é só da dona, gerente e profissional veem o `ReadOnlyBanner` sem link, e `/ajustes/plano` redireciona quem não é dona.
- **Admin:** Assinantes lista contas em teste (`toTrialRow`, `status: "trialing"`, sem MRR).
- **Empresa** está `sellable: false` no `plans.json` (decisão tomada quando a equipe ainda estava fora da main; rever antes de ligar a cobrança, senão salão com equipe não tem plano Empresa para assinar ao fim do teste); Bolha diz `trialDays: 14`.
- **Worker:** precisa de `RESEND_API_KEY` e `EMAIL_FROM` para o e-mail; sem elas o push sai e o e-mail falha com log.
- **Pendência:** ligar = `BILLING_ENABLED` + `launchFree: false` no mesmo dia, com ok escrito do Fernando.

## Plano de teste por conta (10/12, migration `0135`)
- `tenants.billing_test`: a conta marcada vê as telas de plano com `BILLING_ENABLED` desligado, sem Mercado Pago. Quem marca é o admin em Assinantes (cartão "Plano de teste"): Individual, Empresa (3 faixas), Só consulta, Conta encerrada ou Normal.
- Regra única de leitura: `billing/tenant-flag.ts#billingEnabledFor`. Assinar, trocar de plano e anual são recusados na conta de teste mesmo com o cadastro aberto (`canCheckout`); webhook e `billing-sync` seguem em `checkoutOpen`; cancelar, a oferta de 14 dias, atualizar (`checkoutOpenFor`) e "Começar de novo" (`billingEnabledFor`) funcionam na conta de teste.
- `admin/test-plan-core.ts#setTestPlan` recusa conta com cobrança de verdade (pagamento, assinatura no MP, ou qualquer assinatura/cortesia fora do teste) e nunca apaga isso.
- Conta de teste não entra no `account-closure` (sem aviso e sem limpeza) nem nos números de Assinantes.
- "Só consulta" e "Encerrada" bloqueiam a conta de verdade: sem escrita, sem lembretes de WhatsApp, link público desligado.

## Estados

`pending` (aguarda pagamento; vence em 24 h) · `active` · `past_due` · `canceled` · `expired`. Cortesia por e-mail não cria linha em `billing_subscriptions` e não aparece em Assinantes; a tela mostra "Cortesia" e a action recusa assinar. Fase da conta (`closure.ts`): `normal`, `read_only` (`tenants.read_only_since`), `closed` (`tenants.closed_at`).

## Como ligar (antes de `BILLING_ENABLED=true`, §10 da spec)

1. Termos e privacidade: assinatura, renovação, cancelamento, arrependimento de 7 dias, Mercado Pago como operador.
2. Nota fiscal da WEB CODE (manual ou integração futura).
3. Aviso a todos os usuários (Admin › Avisos e texto do `LaunchNotice`), com data.
4. Teste grátis de 7 dias já está no código (seção acima); falta decidir só o bloqueio por plano.
5. Variáveis no Railway (web e worker) e webhook da aplicação "Bubbly Assinaturas".
6. Trocar `launchFree` para `false` no `plans.json` e rodar `node scripts/site-planos.mjs`.
7. Validação real só com ok do Fernando: uma assinatura em conta de teste do MP (ou valor mínimo), cancelada e devolvida em seguida.

Não ligar a chave nem mergear sem o ok do Fernando (cada merge passa por card de decisão).

## Cuidados

- Preço só no `plans.json`; "R$ 39,90" digitado em outro lugar é erro. Site e app não podem divergir (teste do site).
- Nunca confiar no corpo do aviso; nunca logar e-mail, payload ou token (use `errCode`).
- Tabela nova com `tenant_id` é apagada pela limpeza dos 90 dias por padrão; só vai para `KEEP_TABLES` (`purge.ts`) o que a lei exige guardar. Action de escrita nova precisa da guarda (`requireWritableTenant`/`writableOrReadOnly`), senão o teste de varredura falha.
- A thread do admin repaginado mexe em `features/admin`: ao ligar `BILLING_LIVE`, trocar só o corpo de `queries.ts`.
- Testes: `tests/unit/billing-*.test.ts` e `site-planos.test.ts`; banco em `tests/db/` só no Postgres `_test`, nunca com o `.env.local`.

## Pós-cancelamento

Regras e transições da cobrança: [assinatura/regras-e-transicoes.md](assinatura/regras-e-transicoes.md).
