# Planos no site e cobrança do assinante (Mercado Pago) · Design

**Data:** 04/12/2026 · **Status:** design para aprovação · **Prancha aprovada:** `Projetos\bubbly\prancha-planos.html` (cópia `/mnt/project-files/planos-site/`)
**Origem:** pedido do Fernando (04/12 13h04) e decisões desta thread. Preços: `docs/decisoes/proposta-planos-precos.md` e `individual-x-empresa.md` (PR #333).

## 1. Intenção
Mostrar no site os planos aprovados (Bolha no salão, Topete na /barbearia) e deixar **pronta** a cobrança da assinatura do Bubbly pelo Mercado Pago, caindo na conta da WEB CODE, para começar a receber quando o Fernando decidir. Hoje o uso é grátis para todos; a cobrança só liga depois, com aviso a todos os usuários.

## 2. Metas
1. Site (página inicial e /barbearia): seção Planos igual à prancha; textos de "14 dias grátis" trocados pelo lançamento grátis.
2. App: assinatura do Individual (mensal ou anual) pelo Mercado Pago, com folha "Plano" em Ajustes nos 6 estados da prancha.
3. Tudo **desligado** por chave até o ok escrito do Fernando.
4. Preços num lugar só, fácil de mudar.
5. Admin: Assinantes e Pagamentos passam a ler as tabelas reais quando a chave liga.

## 3. Não metas (fora deste trabalho)
- **Bloqueio de acesso por plano** (decisão 04/12: tudo livre). Não há trava, tela de bloqueio, nem "só leitura".
- Teste grátis de 14 dias para contas novas (não há bloqueio, então não há teste para contar; decidir antes de ligar o bloqueio).
- Assinatura do **Empresa** e da **Agenda automática** (ainda não estão no ar; aparecem "em breve" com preço). O arquivo de preços já tem os dois para o dia em que entrarem.
- Pix recorrente / Pix mensal avulso (opção C descartada por agora).
- Nota fiscal automática (NFS-e), compras dentro do app das lojas (IAP).

## 4. Anti-metas (falha mesmo que "funcione")
- Cobrar alguém com a chave desligada, ou cobrar duas vezes.
- Dar acesso pago a partir do corpo do webhook sem conferir na API do Mercado Pago.
- Dado de cartão passando pelo Bubbly (só a página do Mercado Pago vê o cartão).
- Segredo no código, em log ou digitado pela thread.
- E-mails das contas de cortesia no repositório (o repo é **público**).
- Site e app mostrando preços diferentes.

## 5. Decisões do Fernando (04/12)
- Contas que já usam (as 3 dele) ficam **liberadas para sempre** (cortesia).
- Bloqueio por plano **não** liga agora; o sistema de pagamento fica feito.
- **Opção A:** a pessoa paga na página de assinatura do próprio Mercado Pago (cartão ou saldo MP); o Bubbly nunca vê o cartão.
- Prancha aprovada (site Salão/Barbearia, celular/computador, folha Plano com 6 estados).

## 6. Abordagens consideradas
| | Escolhida? | Ganha | Perde |
|---|---|---|---|
| **A. Página de assinatura do MP** (`/preapproval` com `init_point`) | **Sim** | Rápida, segura (SAQ A), reaproveita webhook/assinatura do sinal | Tela de pagamento com a cara do MP |
| B. Cartão embutido (Card Payment Brick + `card_token_id`) | Não | Tela com a cara do Bubbly | Mais código e testes, mesmo resultado |
| C. A/B + Pix mensal gerado pelo Bubbly | Não (depois) | Atende quem não tem cartão | Dobro de trabalho, mais calote |

Gateway: Mercado Pago já é o do projeto (sinal no ar desde 03/12); Pagar.me/Stripe não reavaliados.

## 7. Como funciona

### 7.1 Preços num lugar só
- `src/features/billing/plans.json`: planos (`individual`, `empresa_2_3`, `empresa_4_6`, `empresa_7_10`, adicional `agenda_auto_individual`, `agenda_auto_empresa`, `empresa_extra_prof`), valor mensal e anual em centavos, `available` (hoje só `individual`), textos curtos, e `launchFree: true`.
- `plans.ts` lê o JSON, com tipos e `formatBRL`.
- **Site estático:** `scripts/site-planos.mjs` reescreve, nas duas páginas, os trechos marcados (`data-price="individual.month"` etc., o JSON-LD `offers` e a faixa "Grátis no lançamento", que some quando `launchFree` vira `false`). Um teste (Vitest) falha se o HTML não bate com o JSON, então mudar preço = editar o JSON + rodar o script.

### 7.2 Site (`site/public/index.html`, `barbearia.html`, `css/home.css`)
- Seção `#planos` da prancha: título, chave Mensal/Anual (JS pequeno, sem lib), faixa "Grátis no lançamento" (Bolha / Topete), cartão Individual com CTA "Começar grátis" (`/login?criar=1`, `&seg=barbearia` na barbearia), cartão Empresa "em breve" com faixas e CTA "Quero saber quando sair" (WhatsApp da WebCode com texto pronto), faixa Agenda automática "em breve", linha "Mercado Pago".
- Lista do Individual só com o que está no ar. Barbearia: "para barbeiro que atende sozinho", "retorno do corte".
- Trocar todos os "14 dias grátis" (hero, CTA final, meta description, JSON-LD, FAQ) pelo lançamento grátis. FAQ "Quanto custa?" com o texto da prancha.
- Acessível: chave com `aria-pressed`, preços legíveis sem JS (mensal por padrão), sem salto de layout.

### 7.3 Dados (migration nova; **próxima livre a conferir na hora**, 0092-0094 estão reservadas pelo admin repaginado, provável 0095)
- `billing_subscriptions` (uma por estabelecimento): `tenant_id` único, `plan_id`, `interval` (`month`/`year`), `status` (`pending`, `active`, `past_due`, `canceled`, `expired`), `amount_cents`, `mp_preapproval_id` único, `next_payment_at`, `current_period_end`, `cancel_at_period_end`, `canceled_at`, `created_at`, `updated_at`. `replaces_id` (troca mensal → anual). Linha antiga cancelada fica (histórico). Índice parcial: no máximo uma linha `active`/`past_due` por estabelecimento e no máximo uma `pending`.
- `billing_payments` (só acrescenta, nunca edita valor): `mp_payment_id` único, `tenant_id`, `subscription_id`, `amount_cents`, `status`, `status_detail` (código), `paid_at`, `created_at`. Status pode avançar (aprovado → estornado), valor não.
- `billing_events`: `id` = `billing:<tópico>:<x-request-id>` (idempotência do webhook), `received_at`, `processed_at`.
- RLS: `tenant_id` + `tenant_isolation`; `app_user` só **lê** a própria assinatura/pagamentos. Escrita pelo sistema (webhook/worker sem sessão), no mesmo padrão do sinal.
- Valores sempre em centavos (inteiro).

### 7.4 Cortesia
- Variável `BILLING_COURTESY_EMAILS` (Railway, web e worker; lista separada por vírgula). Se o e-mail de **qualquer membro** do estabelecimento (tabela `memberships`, que ainda não tem papel; no Individual é uma pessoa só) está na lista: folha mostra "Cortesia", nenhum botão de assinar, server action recusa. Nada de e-mail no código. Cortesia não cria linha em `billing_subscriptions` e não aparece em Assinantes.

### 7.5 Chave e segredos (o Fernando cola no Railway; a thread nunca digita)
- `BILLING_ENABLED` (`true` liga; ausente = desligado) no web e no worker.
- Aplicação **separada** no painel de desenvolvedor do MP da WEB CODE ("Bubbly Assinaturas"), para não misturar com a aplicação OAuth do sinal (que recebe avisos de contas dos estabelecimentos): `MP_BILLING_ACCESS_TOKEN`, `MP_BILLING_WEBHOOK_SECRET`. Webhook dela: `https://app.bubbly.app.br/api/billing/mercadopago`, tópicos de assinaturas (`subscription_preapproval`, `subscription_authorized_payment`) e pagamentos.
- Desligado: item "Plano" não aparece em Ajustes, actions respondem "indisponível", webhook responde 200 sem processar, job do worker não roda.

### 7.6 Assinar (opção A)
1. Folha Plano → "Assinar com Mercado Pago" chama a server action `startSubscription(planId, interval)`.
2. Servidor confere: chave ligada, sem cortesia, plano `available`, sem assinatura ativa; valor **vem do `plans.json`**, nunca do navegador. Limite de tentativas por estabelecimento.
3. `POST /preapproval` com `status: pending`, `reason` ("Bubbly Individual · mensal"), `external_reference` = id da `billing_subscriptions` criada como `pending`, `payer_email` = e-mail informado na folha (vem preenchido com o e-mail de login e pode ser trocado, porque o MP costuma exigir o e-mail da conta MP de quem paga; uma linha pequena "E-mail da sua conta Mercado Pago" na folha de assinar), `auto_recurring` (1 mês ou 12 meses, valor, BRL), `back_url` = `https://app.bubbly.app.br/ajustes?plano=voltou`. Chave de idempotência (`X-Idempotency-Key`) = id da linha.
4. Redireciona para `init_point`. A pessoa paga no MP e volta.
5. Na volta, a folha abre no estado "Confirmando…" e consulta a cada poucos segundos (até ~1 min); depois disso diz que avisa quando confirmar.

### 7.7 Confirmação (nunca confia no corpo)
- `POST /api/billing/mercadopago` (rota **independente** da `/api/payments/mercadopago` do sinal, que segue intocada): confere `x-signature` (reusa `verifyMpSignature` com `MP_BILLING_WEBHOOK_SECRET`), grava `billing_events` (repetido = só responde 200), lê o recurso **na API do MP** com o token da WEB CODE e aplica a transição numa transação. Responde rápido.
- Confere: `external_reference` aponta para uma linha nossa, valor e moeda iguais ao `plans.json` daquele plano/intervalo, recebedor = conta da WEB CODE. Diferente = ignora e registra alerta.
- Worker `billing-sync` a cada 15 min: confere `pending` com mais de 2 min e `active` perto do vencimento (aviso perdido); `pending` sem pagar há 24 h vira `expired`.
- Transições: `pending → active` (assinatura autorizada + 1º pagamento aprovado) · `active → past_due` (cobrança recusada; MP tenta de novo sozinho) · `past_due → active` (pagou) · `→ canceled` (cancelou no app ou no MP) · estorno/chargeback marca o pagamento e a assinatura `past_due`. Estado fora de ordem: decide pelo estado atual lido na API, não pela ordem dos avisos.
- **Datas e prazos vêm do MP:** `next_payment_at` e `current_period_end` = `next_payment_date` da preapproval lida na API. Quanto tempo fica `past_due` também é do MP (ele tenta de novo e, se desistir, cancela a preapproval); o Bubbly só espelha o status da API (`authorized` → `active`, `paused`/pagamento recusado → `past_due`, `cancelled` → `canceled`).

### 7.8 Ativo, recusado, cancelar, anual
- **Onde mora:** seção nova `/ajustes/plano` registrada em `features/settings/sections.ts` (padrão "Ajustes = lista + seções" do AGENTS.md), escondida quando a chave está desligada. A seção mostra o cartão de estado (cortesia, ativo, recusado); as **ações** (escolher e assinar, cancelar) abrem sheet, como na prancha.
- **Ativo:** próxima cobrança, valor, "Cartão pelo Mercado Pago".
- **Recusado:** "Não conseguimos cobrar" + "Trocar cartão no Mercado Pago" (link da assinatura no MP). Motivo do MP traduzido, nunca o código cru. Push ao dono do estabelecimento.
- **Cancelar:** pergunta da prancha; `PUT /preapproval/{id}` `status: cancelled`; segue usando até o fim do período (sem bloqueio hoje de qualquer forma). Nada é apagado. Sem fricção (CDC).
- **Mudar para anual:** cria linha `pending` anual com `replaces_id` = a mensal e preapproval com início no fim do período atual (`auto_recurring.start_date`). Quando a anual fica `authorized` na API, numa transação: anual → `active`, cancela a mensal no MP e marca `canceled` (o período já pago continua valendo). A primeira cobrança anual só acontece na `start_date`, então nunca há duas cobranças no mesmo período.

### 7.9 Admin
- `features/admin/queries.ts`: `BILLING_LIVE` passa a seguir `BILLING_ENABLED`; com a chave ligada, Assinantes e Pagamentos leem `billing_subscriptions`/`billing_payments` como dono do banco (mesmo padrão de `platform.ts`/`usage.ts`, com `requireAdmin`), **sem** views nem papel `bubbly_admin` (fica para depois, sem migration extra). Mapeamento: `planKind`/`planName` do `plans.json`; `founder=false`; `trialEndsAt=null`; `seats=1`; `activeProfessionals=1`; `mrrCents` = mensal ou anual/12; `pastDueSince` = `updated_at` quando `past_due`, `daysPastDue` calculado; `cancelReason=null`; `ownerName`/`ownerEmail` do primeiro membro; `PaymentRow.method="card"`; `feeCents`/`netCents`/`periodStart`/`periodEnd`/`dueAt` = null. `MrrMonthRow` e eventos ficam vazios nesta entrega. **Cuidado:** a thread do admin repaginado mexe nessas telas: mudar só o corpo de `queries.ts`, sem tocar na UI.

## 8. Segurança (skill secure-payment-implementation)
Cartão só no MP (SAQ A) · webhook com HMAC + janela de tempo + idempotência por `x-request-id` · recurso relido na API · valor conferido contra o `plans.json` · segredos só em variáveis · sandbox/produção separados · limite de taxa nas actions e no webhook · logs com `errCode`, sem e-mail nem payload · recusa traduzida.

## 9. Testes
Unitários (Vitest, gateway falso): assinatura inválida → 401 · aviso repetido não duplica · fora de ordem resolve pelo estado da API · valor diferente do plano é ignorado · `external_reference` desconhecido é ignorado · chave desligada não processa nem mostra item · cortesia não assina · cancelar marca e mantém histórico · `pending` vence em 24 h · site bate com `plans.json`. Banco (Postgres local `_test`, nunca o `.env.local`): RLS (estabelecimento A não lê B; `app_user` não escreve). e2e: folha Plano nos estados (com gateway falso).
**Validação real** (só com ok do Fernando, depois de ele colar as variáveis): uma assinatura em conta de teste do MP ou um valor mínimo real, cancelada e devolvida em seguida.

## 10. Antes de ligar a cobrança (não faz parte deste PR; checklist para o Fernando)
1. Termos e privacidade: assinatura, renovação, cancelamento, direito de arrependimento (7 dias), Mercado Pago como operador.
2. Nota fiscal da WEB CODE (manual ou integração futura).
3. Aviso a todos os usuários (Admin › Avisos + texto do `LaunchNotice`), com data.
4. Decidir teste grátis e bloqueio por plano.
5. Variáveis no Railway (web e worker) + webhook da aplicação "Bubbly Assinaturas".
6. `launchFree: false` no `plans.json` + rodar o script do site.

## 11. Entrega
Um PR na main (feature desligada não afeta ninguém): site + app + worker + admin + ficha nova `docs/modulos/assinatura.md` + linha em `docs/decisoes/README.md`. Execução no PC por Sonnet, revisão por outro Sonnet.

## 12. Deixado ao construtor
Nomes exatos de arquivos e componentes, intervalo do polling, texto dos toasts, ícones, formato do log, se a folha usa o `Sheet` existente (sim, se houver), detalhes da API do MP conferidos na documentação na hora.
