# Teste grátis de 14 dias do assinante · design (10/12/2026)

## Por quê
Decisão do Fernando (09/12): uso grátis para todos até 31/12/2026. A partir de 01/01/2027 cada conta tem 14 dias de teste; depois precisa assinar. Fica pronto e mergeado antes de 01/01, mas **só age com `BILLING_ENABLED=true`** (ligada só com ok escrito dele). Preço de fundadora saiu (PR #421).

## Metas
- Conta existente: teste até **14/01/2027 23:59:59.999 America/Sao_Paulo** (= `2027-01-15T02:59:59.999Z`).
- Conta nova: `max(created_at + 14 dias, 2027-01-15T02:59:59.999Z)` (cadastro em dezembro nunca acaba antes de 14/01).
- Fim do teste sem assinatura vigente => "só consulta" de 90 dias já existente (`read_only_since = trial_ends_at`, `purge_at = +90 d`, aviso dia 83, limpeza dia 90).
- Ajustes > Plano: estado "Teste grátis até dd/mm" com dias restantes e Assinar.
- Faixa leve no topo do app nos últimos 3 dias (no último dia, tom de alerta).
- Aviso ao dono 3 dias antes e no último dia: push (todos os aparelhos do estabelecimento, como `notifyBillingPastDue`) + e-mail ao dono.
- Só consulta vinda do teste: cartão com "Seu teste grátis acabou" e Assinar (não "reativar").
- Admin > Assinantes lista contas em teste (`status: "trialing"`, `trialEndsAt`).
- `plans.json`: Empresa `sellable: false` no lançamento (equipe não está na main). `launchFree` **não** muda aqui (só no dia de ligar).
- Bolha (bot de vendas): `trialDays: 14`.

## Não metas / anti-metas
- Nada é enviado a clientes finais (decisão 07/12).
- Cortesia por e-mail (`BILLING_COURTESY_EMAILS`: fernandoeqp59, ayumikawaguchi, webcode.ff) nunca entra em teste nem em só consulta.
- Sem estender teste pelo admin (fica para depois; a coluna permite).
- Sem cobrança atrasada para o fim do teste: assinar durante o teste cobra na hora (MP preapproval já existente).
- "Começar de novo" após a limpeza **não** ganha teste novo (escolha da thread: teste já usado); `trial_ends_at` antigo fica e a conta reiniciada precisa assinar.
- Não ligar `BILLING_ENABLED`, não trocar `launchFree`.

## Abordagens
- **A (escolhida):** coluna `tenants.trial_ends_at` + job `account-closure` (de hora em hora) também move teste vencido para só consulta e manda os avisos. Reaproveita guarda de escrita, banner, cartão, limpeza.
- B: teste como linha em `billing_subscriptions` (`trialing`). Mistura teste com estado do MP, mexe em índices únicos e `apply.ts`. Rejeitada.
- C: calcular por `created_at` sem coluna. Não permite ajuste por conta nem backfill. Rejeitada.
Coordenador confirmou A em nome do pedido "pode fazer o plano e executar" (10/12 11h45).

## Regras
- "Assinatura vigente" = existe `billing_subscriptions` com status `active`, `past_due` ou `pending` (pending criada há < 24 h), ou `canceled` com `current_period_end > now`. Com vigente, o teste não leva a só consulta.
- Avisos: `trial_warned_at` (3 dias: `trial_ends_at - 3d <= now < trial_ends_at`) e `trial_last_day_at` (mesmo dia em SP que `trial_ends_at`, `now < trial_ends_at`). Reserva antes de enviar (padrão do `closure-run`), libera se nada saiu. Se a primeira rodada já está no último dia, manda só o do último dia e marca os dois.
- Tela: estado `trial` só com cobrança ligada, sem cortesia, sem assinatura vigente e `now < trial_ends_at`.
- Worker precisa das variáveis do Resend (`RESEND_API_KEY`, `EMAIL_FROM`) para e-mail; sem elas, push sai e e-mail falha com log (já é o comportamento do `sendEmail`).

## Prancha
`Projetos\bubbly\prancha-teste-14-dias.html` (cópia em `/mnt/project-files/teste-14-dias/`): cartão em teste, faixa 3 dias / último dia, só consulta após teste, push + e-mail.
