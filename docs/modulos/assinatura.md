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
| Ações do estabelecimento (assinar, cancelar, trocar para anual, trocar de plano) e telas `/assinar` e `/ajustes/plano` | feito (atrás de `BILLING_ENABLED` ou, só o pagamento, `BILLING_CHECKOUT_ENABLED`) |
| Admin lendo `billing_*` (Assinantes e Pagamentos) | feito no código; `BILLING_LIVE` segue a chave |
| Pacote de mensagens avulso (`0123_billing_message_packs.sql`, `packs.ts`) | compra em Ajustes > WhatsApp (`features/whatsapp/BuyPackSheet.tsx`) |
| Cancelar segurando, proposta de 7 dias com 15% em 1 mensalidade (`offer.ts`), cortesia por período (`0124_billing_courtesy_closure.sql`, `courtesy.ts`) | feito; a proposta espera a prova no MP |
| Só consulta de 90 dias, guarda de escrita, aviso de 7 dias, limpeza e tela "Conta encerrada" com "Começar de novo" | feito |
| Cortesia concedida pelo admin (`features/admin/courtesy-*.ts`) | feito |
| Validação real no MP e e-mail/NF/termos para ligar a chave | **pendente** (ver "Pendências") |

## Pendências reais

- **Step 0 da Task 15, no sandbox do MP, ainda não feito:** confirmar que `PUT /preapproval` com `paused` não cobra e que retomar (`authorized`) volta a cobrar ao fim da cortesia, e se a retomada cobra na hora ou só na data. O código assume isso (`pausePreapproval` ao conceder, `resumeEndedCourtesies` ao acabar); sem a confirmação, não ligar a chave.
- **Antes de ligar a proposta:** prova no MP com `scripts/mp-assinatura-desconto.mjs` (uma cobrança só, com desconto, não antes dos 7 dias; a seguinte um mês depois).
- **Fora da proposta:** cortesia do admin pode passar dos 90 dias de pausa do MP; cobrança recusada não tem botão de cancelar.
- **Não existe e2e com a chave ligada.** `plano.spec.ts` e `ajustes.spec.ts` rodam com `BILLING_ENABLED` desligado; o fluxo cancelar, só consulta e conta encerrada só tem teste unitário e de banco.
- **`onlineChargeAction` (`features/payments/charge-actions.ts`) não mostra o texto do "só consulta":** em conta só para consulta devolve o erro genérico em vez da mensagem de `ACCOUNT_READ_ONLY`.
- **No reinício ("Começar de novo") as assinaturas `canceled` viram `expired`**, para o job `account-closure` não recolocar a conta em "só consulta" por um cancelamento antigo. Pagamentos e cortesias ficam; só o status muda.
- **Decisão de 07/12: nada é enviado aos clientes finais** do estabelecimento (nem aviso de "só consulta", nem de encerramento); só o dono é avisado, por e-mail. Qualquer envio novo a cliente final nessa fase precisa de nova decisão.

## Arquivos

- `src/features/billing/plans.json` + `plans.ts`: única fonte de preço (centavos inteiros). `getPlan`, `priceCents(plan, interval, method)` (Pix paga `pixDiscountPercent` a menos, arredondado para baixo), `autoAgendaPriceCents`, `PACKS`, `LAUNCH_FREE`. `available` = site mostra o botão Contratar (false vira "Em breve", sem link; Empresa está assim desde 09/12); `sellable` = app deixa assinar.
- `flags.ts`: `billingEnabled()` (só `"true"` liga), `checkoutOpen()` (`BILLING_CHECKOUT_ENABLED="true"` ou `billingEnabled()`) e `isCourtesyEmail()` (lista sem diferenciar caixa nem espaços).
- `gateway.ts` (porta `BillingGateway`: `createPreapproval`, `getPreapproval`, `getAuthorizedPayment`, `listAuthorizedPayments`, `cancelPreapproval`) e `mercadopago-billing.ts` (adaptador; o token vem de `receiver.ts`, e `MP_BILLING_ACCESS_TOKEN` é só reserva). Erros `MpApiError`/`MpAuthError` vêm de `features/payments/gateway`.
- **Conta que recebe (`receiver.ts`, migration `0150_billing_receiver.sql`, desenho de 17/12, prancha `bubbly/prancha-recebimento-admin.html`):** o admin conecta a conta do Mercado Pago por OAuth em `/admin/recebimento` (aplicação "Bubbly Assinaturas": `MP_BILLING_CLIENT_ID` e `MP_BILLING_CLIENT_SECRET`; o redirect `/api/admin/recebimento/callback` precisa estar cadastrado no painel do MP). Tabela `billing_receiver`: uma linha, sem GRANT para `app_user`, tokens cifrados por `google/token-crypto` (mesma rotina dos salões). `resolveBillingToken`: sem linha vale a variável; com linha vale o token salvo, renovado quando faltam menos de 30 dias (acesso de 180 dias, renova a cada ~5 meses); **com linha nunca cai na variável**. 401/403 do MP (`reportReceiverRefusal`) ou refresh recusado gravam `last_error`, mostram faixa no painel e mandam push e ntfy ao admin (uma vez enquanto o erro estiver marcado; reconectar limpa). `saveReceiver` recusa trocar de conta com assinatura no cartão (`payment_method = card`, `mp_preapproval_id` e status `active`, `past_due` ou `pending`) com `BILLING_RECEIVER_LOCKED`; reconectar a mesma conta vale sempre; sem linha, compara com `MP_BILLING_COLLECTOR_ID`. O Pix passa à conta nova na próxima cobrança. `billingCollectorId` (webhook, sync e conferência ao assinar) usa a conta conectada; sem ela, `MP_BILLING_COLLECTOR_ID`. Código no ar antes da migration: tabela ausente = sem conta conectada. Testes: `tests/unit/billing-receiver.test.ts`, `tests/db/billing-receiver.test.ts`. **Pendência:** teste real no ambiente de teste do MP (conectar conta de teste e criar assinatura por ela); migration em produção só com OK do Fernando.
- `rules.ts`: `mapPreapprovalStatus` (`canceled` e `expired` são finais) e `matchesPlan` (`external_reference`, moeda BRL, intervalo e valor conferidos contra o `amount_cents` gravado na linha).
- `apply.ts`: `applyPreapproval` e `applyAuthorizedPayment`, em transação com a linha travada; decidem só pelo que a API do MP devolveu, nunca pelo corpo do aviso nem pela ordem dos avisos.
- `webhook.ts` + `app/api/billing/mercadopago/route.ts`: rota **independente** da do sinal. Confere `x-signature` (`verifyMpSignature` com `MP_BILLING_WEBHOOK_SECRET`), grava `billing_events` (aviso repetido só responde 200), relê o recurso na API e aplica. Cadastro fechado (`checkoutOpen`): 200 sem processar. Erro inesperado: 500 (o MP repete; aplicar de novo é idempotente).
- `sync-run.ts` + `src/worker/index.ts` (fila `billing-sync`, a cada 15 min, só com o cadastro aberto, `checkoutOpen`): relê assinaturas `pending` com mais de 2 min e `active`/`past_due` com preapproval (pega aviso perdido e cancelamento feito direto no painel do MP); `pending` com mais de 24 h tem a preapproval cancelada no MP e só então vira `expired` (cancelamento falhou: fica como está até a próxima rodada; autorizada lá e dentro do padrão: aplica). Antes das 24 h também vencem: a autorizada ou pausada que não ativa (valor ou recebedor diferente: loga, avisa o admin por `alert.ts`, cancela e vence; referência que não é da linha: só avisa) e o link anual cuja mensal, ou a própria data de início, está a 30 min ou menos (`first-charge.ts#yearlyLinkTooLate`). Linha que falha ganha `updated_at` novo para não segurar o lote. Conserta valor e fecha o desconto: [proposta](assinatura/regras-e-transicoes.md#proposta-ao-cancelar).
- **Compra de pacote** (`pack-purchase.ts`, `pack-actions.ts`, `0163`): pagamento único; [regras](assinatura/regras-e-transicoes.md#compra-de-pacote). No app da loja não há preço nem botão ([apps-loja.md](apps-loja.md)).
- **Avisos do saldo** (`wa-alerts.ts`, fila `wa-alerts`): [envio](whatsapp/envio.md#saldo-único-whatsapp-pago-pela-bubbly).
- `entitlements.ts`: `entitlementsFor(planId, withAutoAgenda)` e `usageState(used, franchise)` (`ok`, `warn80`, `capped`). Franquia de 400 mensagens e 70 conversas de IA por vaga, agrupadas pela faixa (2–3 = 3 vagas, 4–6 = 6, 7–10 = 10); Individual sem franquia de mensagens e com 150 conversas de IA; 5 mensagens por conversa. O único limite ligado é o do WhatsApp pago pela Bubbly (`wa-allowance.ts`, `wa-balance.ts`): [saldo único](whatsapp/envio.md#saldo-único-whatsapp-pago-pela-bubbly).
- `seats.ts` e `seat-limit.ts`: limite de pessoas pelo plano, o único bloqueio por plano que existe (vale também com a cobrança desligada). Regra em [equipe.md](equipe.md).
- `buyable.ts`: `canBuy` (o que está à venda, mais as faixas do Empresa para conta que já é Empresa; o `plans.json` segue `sellable: false`) e `suggestedPlan` (menor faixa que comporta a equipe, já marcada em `/assinar`). Assinar e trocar contam profissionais ativas; equipe maior que o plano dá `BILLING_SEATS_EXCEED` e `/assinar` explica, com link para `/equipe`. Conta Empresa que escolhe o Individual lê antes do botão que não dá para voltar (`leavesEmpresaWarning`, em `/assinar` e em "Ajustar plano").
- **Plano da conta (`tenants.plan`): só o admin muda direto**, em `/admin/uso` (`features/admin/account-plan-actions.ts#setAccountPlanAdminAction`, registro `account_plan_set`; voltar ao Individual com 2 ou mais ativas devolve `ADMIN_PLAN_TEAM`). A dona não troca de graça, nem em cortesia. Fora do admin, só o que o Mercado Pago confirma como pago (`apply.ts#syncAccountPlan`), na transação que muda o plano da assinatura: ativação, descida agendada efetivada e subida em `changePlanAction`. Abrir o checkout e desistir não muda nada. `tests/unit/account-plan-writers.test.ts` falha se outro arquivo escrever `tenants.plan`.
- `closure.ts`: `closureDates(periodEnd)` (os 90 dias de "só consulta" começam no **fim do período pago**, não no clique de cancelar; aviso 7 dias antes da limpeza) e `accountPhase` (`normal`, `read_only`, `closed`; `closedAt` vence). Função pura.
- `courtesy.ts`: `grantCourtesy` (cortesia de 7 dias na proposta; 14, 30, 60 ou 90 pelo admin, origem `cancel_offer` ou `admin`; com cartão **pausa** a preapproval no MP e empurra `next_payment_at`/`current_period_end`; se o MP falhar nada é gravado; `cancel_offer` é a [proposta](assinatura/regras-e-transicoes.md#proposta-ao-cancelar), uma vez por conta; link anual pendente é cancelado no MP antes da pausa, e se o cancelamento falhar ou o link já estiver autorizado a cortesia é recusada), `activeCourtesy`, `resumeEndedCourtesies` (retoma no MP o que o MP ainda diz `paused`, só para cortesia encerrada nos últimos 30 dias; roda no `billing-sync`).
- `actions.ts`: `startSubscriptionAction`, `cancelSubscriptionAction` (sem argumentos; cancela a renovação no MP, 404 vale como já cancelada; usa até o fim do período pago), `saveCancelFeedbackAction` (motivo opcional e opt-in, só na assinatura cancelada mais nova), `acceptRetentionOfferAction` (a proposta), `switchToYearlyAction`, `changePlanAction` (subir vale na hora, com o lock de cobrança do estabelecimento e o estado relido dentro dele; o link anual aberto é cancelado no MP e vencido antes, e se já estiver autorizado é aplicado e nada sobe. Descer fica em `pending_change` até a próxima cobrança aprovada. Com a proposta valendo, subir dá `BILLING_OFFER_ACTIVE`), `syncMySubscriptionAction`, `restartAccountAction` ("Começar de novo"). Telas em `features/billing/ui/` (`CancelFlow`: segurar, convite, proposta e, depois de cancelado, motivo; nos apps sem preço e no iPhone sem citar desconto; `StayedCard`, `ReadOnlyCard`, `AccountClosed`). A tela `app/conta-encerrada` fica fora do layout do app (sem barra de navegação); com `closed_at` o layout do app redireciona para ela.
- `closure-run.ts` (fila `account-closure`, de hora em hora, só com a chave ligada): (1) quem cancelou e passou do fim do período pago, sem cortesia em curso, entra em "só consulta" (`read_only_since` = fim do período, `purge_at` = +90 dias); (2) e-mail ao **dono** 7 dias antes da limpeza (`closure-email.ts`; reserva `purge_warned_at` antes de enviar, libera se nada saiu); (3) depois de `purge_at` chama `purge.ts`. Só vale a assinatura mais recente que já foi de verdade; cortesia por e-mail (`BILLING_COURTESY_EMAILS`) nunca entra no pós-cancelamento. Cada passo é idempotente e erro de um estabelecimento não para os outros.
- `purge.ts` (`purgeTenantData`): apaga **toda** tabela com `tenant_id` que não esteja em `KEEP_TABLES` (`tenants`, `billing_subscriptions`, `billing_payments`, `billing_message_packs`, `billing_courtesy_grants`, `billing_events`, `memberships`), na ordem das FKs, na mesma transação, só se o estabelecimento ainda está em "só consulta" e vencido (quem reativou no meio não é tocado). Antes, fora do banco, revoga o Google e remove a instância do WhatsApp. A linha de `tenants` fica anonimizada ("Estabelecimento encerrado", contatos, endereço, modelos de mensagem e instância zerados) com `closed_at`. Tabela nova com `tenant_id` é apagada por padrão: só entra em `KEEP_TABLES` o que a lei exige guardar.
- Guarda de "só consulta": `lib/read-only.ts` (`isTenantReadOnly`: `read_only_since` ou `closed_at`), `lib/tenant.ts` (`requireWritableTenant` lança `AccountReadOnlyError`, código `ACCOUNT_READ_ONLY`) e `lib/writable.ts` (`writableOrReadOnly` para actions que devolvem `ActionResult`). Toda action de escrita (agenda, clientes, serviços, horários, finanças, mensagens, pagamentos, produtos, etc.) passa por ela; a varredura de teste (`tests/unit/writable-guard.test.ts`) falha se surgir action nova sem a guarda. Jobs e entradas automáticas filtram por `read_only_since is null and closed_at is null`: lembretes (`reminders/run.ts`), avisos ao dono (`owner-notices/run.ts`), respostas do WhatsApp (`messaging/inbound.ts`), link do sinal `/p/[token]` (`payments/pay-page.ts`), conferência do sinal (`payments/sync-run.ts`), despesas recorrentes e concluir sozinho.
- Cortesia pelo admin: `features/admin/courtesy-actions.ts` (`grantCourtesyAdminAction`, só com `requireAdmin`), `courtesy-core.ts` (valida, concede, grava `courtesy_granted` em `admin_audit_log` e só então avisa), `courtesy-rules.ts` (esquema, texto e prévia "Sem cobrança até …"), `courtesy-notify.ts` (push + e-mail só ao responsável). Ver [admin.md](admin.md).
- Página de pagamento `/assinar` (`app/assinar/page.tsx`, fora do layout do app, `noindex`): o que aparece sai de `pay-state.ts#payState`, nesta ordem: app da loja, visitante, quem não é dono, conta encerrada, cadastro fechado ("abre em breve"), cortesia e o estado do plano (escolher, confirmando, já assina, cobrança recusada). `chargeDay` dá o dia da primeira cobrança (null = hoje). Telas: `ui/PayPage.tsx`, `PayForm.tsx` (preço, período, e-mail do Mercado Pago; visitante vai ao login) e `ManageSubscription.tsx` (anual, ajustar). A volta do Mercado Pago (`ui/PayConfirming.tsx`: mesma espera do agendamento, `MascotProgress`; releitura em `useSubscriptionPoll`) é `/assinar?voltou=1`, ou `voltou=anual` na troca para anual (`backUrl` em `actions.ts`); pendente sem `voltou` mostra a escolha de novo. A data de início sai de `first-charge.ts#chargeStartAt` (o maior entre o fim do teste e o fim do período de uma cancelada, `paid-period.ts`; cancelada cujo último pagamento foi recusado, estornado ou contestado não conta), usada pela ação, por `apply.ts` e pela tela, que a recalcula pela hora do servidor enquanto está aberta. A ação recebe o dia mostrado e recusa se não bater (`field: "shownDay"`).
- App da loja: a página não mostra preço nem caminho para pagar (só "Voltar para a agenda") (conferido no servidor e no aparelho, `useNativeShell`), e `startSubscriptionAction`, `switchToYearlyAction` e `changePlanAction` recusam o `BubblyApp/` com `BILLING_UNAVAILABLE`.
- Escolha do site (`site-choice.ts`): `/assinar` é pública no `proxy`. Quem precisa entrar passa por `/login?plano=&ia=&periodo=`: o `proxy` guarda a escolha no cookie `bubbly_plano` (1 dia) e o link de confirmação de e-mail leva os mesmos parâmetros (vale em outro navegador). O `/entrar` devolve a `/assinar?plano=…` com o cadastro aberto (`checkoutOpen`) e fora do app da loja, antes do `/primeiro-acesso`; convite e `/sem-acesso` vêm primeiro; apaga o cookie. Faixa Empresa na URL só vale para conta Empresa; o cookie guarda só o que está à venda. O app do iPhone não abre `/assinar` (`well-known.ts`). Testes: `tests/unit/site-plan-choice.test.ts`, `tests/unit/entrar-route.test.ts`, `tests/unit/login-form-callback.test.tsx`.
- Site: `scripts/site-planos.mjs` reescreve os preços do `site/public/index.html` e `barbearia.html` e o botão Contratar de cada cartão a partir do `plans.json` (`--check` só compara); o Contratar aponta para `https://app.bubbly.app.br/assinar?de=site[&seg=barbearia]` (`data-base`). A seção `#planos` é uma escolha guiada (período, sozinho/equipe, tamanho, Agenda automática) com tabela comparativa; lógica em `site/public/js/planos.js` (detalhes em `site/README.md`). Teste: `tests/unit/site-planos.test.ts`.
- `view.ts`: `PlanView` (inclui `courtesyUntil`, `offer` e `discountFullCents`) e seção `/ajustes/plano` em `features/settings/sections.ts`; `features/admin/queries.ts` (corpo das funções de cobrança).
- Meu plano (24/12): `/ajustes/plano` abre também com a cobrança desligada e **só informa e cancela** (`ui/MyPlan.tsx`, `PlanCard`, `ReadOnlyCard`, `PlanDetailSheet`). Com o cadastro aberto, o cartão leva a `/assinar`, dizendo o dia da cobrança (`chargeDay`). Apps (`ui/StorePlan.tsx`): sem botão, link ou preço; no Android só "Assine pelo nosso site.". Preço e link só depois de o aparelho ser reconhecido (`useSettled`). A faixa do topo leva a `/assinar` no navegador e a Meu plano nos apps; e-mails de fim de teste e "Reativar" também vão a `/assinar`. `PlanView.accountPlan` traz o plano da conta em todo estado. Menu: "Meu plano" na Conta e "Pacotes" (`/planos`); `ProfilePlanCard` em Meu perfil, só para a dona. Agenda automática "Em breve": assinar com ela devolve `BILLING_PLAN_UNAVAILABLE`. A folha de detalhe de cada plano tem o caminho para `/assinar` (27/12): "Assinar este plano" com plano e período (teste, sem plano, pendente, cancelada, só consulta) ou "Mudar plano ou período" (ativa); sem link com o cadastro fechado, em cortesia, atrasada, cancelamento agendado, Agenda automática e Empresa em conta Individual.

## Tabelas (migration `0122_billing.sql`)

- `billing_subscriptions`: `tenant_id`, `plan_id`, `interval` (`month`/`year`), `payment_method` (`card` renova sozinho; `pix` é cobrança avulsa por período), `status` (`pending`, `active`, `past_due`, `canceled`, `expired`), `amount_cents`, `mp_preapproval_id` (único), `replaces_id` (troca mensal para anual, mantém histórico), `current_period_end`, `next_payment_at`, `canceled_at`. Índices parciais: no máximo uma `pending` e uma `active`/`past_due` por estabelecimento (as duas convivem na troca para anual).
- `billing_payments`: um pagamento do MP por linha (`mp_payment_id` único), `status` (`approved`, `pending`, `rejected`, `refunded`, `charged_back`, `cancelled`), `status_detail` só código. Trigger impede mudar `amount_cents`: o status avança, o valor não.
- `billing_events`: ids dos avisos já tratados (idempotência). Sem policy e sem GRANT.
- RLS ligada sem `FORCE`: `app_user` só **lê** a própria assinatura e pagamentos (`tenant_isolation`, SELECT). A escrita é do dono do banco (webhook, worker, actions via `getDb()`). Rollback no cabeçalho da migration. Pacote de mensagens avulso na `0123_billing_message_packs.sql` e cortesia/só consulta na `0124` (abaixo).

- `wa_usage_alerts` (`0163`): aviso do saldo já enviado, por estabelecimento, mês, nível e limite. Sem policy e sem GRANT.

## Tabelas da parte 2 (migrations `0123` e `0124`)

- `0123_billing_message_packs.sql`: `billing_message_packs` (compra única de 500 ou 1000 mensagens, `mp_payment_id` único, `valid_until` = fim do ciclo seguinte). Só leitura para `app_user`.
- `0124_billing_courtesy_closure.sql`: `billing_courtesy_grants` (`days`, `source` `cancel_offer` ou `admin`, `reason`, `granted_by`, `starts_at`, `ends_at`; índice único parcial `(subscription_id) where source = 'cancel_offer'`; leitura própria para `app_user`); `billing_subscriptions.cancel_reason` e `marketing_opt_in`; em `tenants`: `read_only_since`, `purge_at`, `purge_warned_at`, `closed_at` (índice parcial `tenants_purge_at`). Rollback no cabeçalho da migration.

## Variáveis

| Variável | Onde | Para quê |
| --- | --- | --- |
| `BILLING_ENABLED` | web e worker | `true` liga tudo; ausente = desligado |
| `BILLING_CHECKOUT_ENABLED` | web e worker | `true` abre só o cadastro do pagamento: assinar, trocar, cancelar, proposta de 7 dias, atualizar, tela de Plano, webhook, `billing-sync` e telas de cobrança do admin. Não liga só consulta, limpeza, avisos de fim de teste, limites nem "Começar de novo"; ausente = desligado |
| `BILLING_COURTESY_EMAILS` | web e worker | contas em cortesia (lista separada por vírgula); **nunca no repositório** (é público) |
| `MP_BILLING_ACCESS_TOKEN` | web e worker | token da aplicação "Bubbly Assinaturas" da WEB CODE; reserva: só vale sem conta conectada em `/admin/recebimento` |
| `MP_BILLING_CLIENT_ID` e `MP_BILLING_CLIENT_SECRET` | web | OAuth da aplicação "Bubbly Assinaturas", para conectar a conta em `/admin/recebimento` |
| `MP_BILLING_WEBHOOK_SECRET` | web | confere `x-signature` do webhook |
| `MP_BILLING_COLLECTOR_ID` | web e worker (opcional) | quando definido, ignora avisos de outra conta recebedora |

Segredos só no Railway, colados pelo Fernando; a thread nunca digita nem lê valor. Webhook da aplicação: `https://app.bubbly.app.br/api/billing/mercadopago` (tópicos `subscription_preapproval` e `subscription_authorized_payment`; o pacote usa `payment`).

## Fluxo e teste grátis

Ver [Fluxo e teste grátis](assinatura/fluxo-e-teste-gratis.md).

## Plano de teste por conta (10/12, migration `0135`)
- `tenants.billing_test`: a conta marcada vê as telas de plano com `BILLING_ENABLED` desligado, sem Mercado Pago. Quem marca é o admin em Assinantes (cartão "Plano de teste"): Individual, Empresa (3 faixas), Só consulta, Conta encerrada ou Normal.
- Regra única de leitura: `billing/tenant-flag.ts#billingEnabledFor`. Assinar, trocar de plano e anual são recusados na conta de teste mesmo com o cadastro aberto (`canCheckout`); webhook e `billing-sync` seguem em `checkoutOpen`; cancelar, a proposta de 7 dias, atualizar (`checkoutOpenFor`) e "Começar de novo" (`billingEnabledFor`) funcionam na conta de teste.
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
