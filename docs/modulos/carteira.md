# Carteira da cliente (sinal, crédito, devolução, pacotes)

Atualizado em 07/12/2026 (main em #384).

**Em linguagem simples:** é o dinheiro da cliente dentro do estabelecimento: o sinal para reservar, o que falta pagar, o crédito quando ela cancela, a devolução, os pacotes de sessões e as promoções. Tudo fica num extrato que não se apaga; o sinal pode ser cobrado por link do Mercado Pago ou por Pix próprio, com taxa do cartão opcional.


**Finalidade:** controlar o dinheiro da cliente do salão (manual, sem gateway; não é a cobrança do Bubbly): sinal e saldo restante, crédito quando cancela, devolução e, nas próximas fases, pacotes e promoções. Plano completo e decisões D1-D6 (aprovadas em 19/11/2026): doc "Plano: sinal, estorno, créditos e pacotes".

## PR 1 (base, 19/11)

- **Extrato imutável** `client_ledger` (migration 0049): cada linha é um movimento; saldos são sempre soma. O app só faz `SELECT`/`INSERT` (GRANT + gatilho `client_ledger_no_change`). Corrigir = linha do **mesmo tipo com valor negativo** e `reverses_id` apontando a original (uma anulação por linha, `UNIQUE`).
- **Tipos:** `payment`, `refund`, `credit_in`, `credit_use`, `retained`, `expire` e `session_*` (pacotes, ainda sem uso). Efeito de cada um no topo da migration e em `features/wallet/rules.ts`.
- **Política do salão** em `tenants`: `deposit_pct` (30), `cancel_notice_hours` (24), `late_cancel_keeps_deposit`, `no_show_keeps_deposit`, `no_show_uses_session` (todos true), `package_valid_days` (90), `pix_key`. Tela: Ajustes > Pagamentos (`WalletSettingsForm`, ação `saveWalletSettingsAction`).
- **Ligação com a agenda:** `insertAppointment` com "já pagou" e `setPayment` gravam/anulam pagamento do total no extrato (`wallet/core.recordPayment`, `reverseAppointmentPayments`). `paid_at`/`payment_method` continuam e são o que a tela lê; o extrato é a fonte para as próximas fases. A migration copiou os pagos de antes.
- **Clientes:** cliente com movimento na carteira é anonimizada, nunca apagada (`clients/core.deleteClientRow`).

## PR 2: sinal e saldo (19/11)

- **Agendar:** "A pagar" | "Sinal" | "Já pagou" (`PaymentFields`). Sinal vem preenchido com `suggestedDeposit(total, deposit_pct)` e mostra "Falta R$ X para pagar no dia". Campos do form: `paid` ("" | "deposit" | "1"), `depositAmount`, `paymentMethod`. Sinal inválido ou ≥ total = VALIDATION `depositAmount`.
- **Pago parcial:** `paid_at`/`payment_method` só quando pago o total (CHECK `appointments_payment_method_needs_paid`). O quanto foi pago vem do extrato: `paidCentsSql` (subquery em `listDay`/`pendencias`) e `livePaidCents`.
- **`setPayment`:** alvo maior que o pago = grava só a diferença; menor ou troca de forma = anula tudo e grava o alvo. Cancelado = NOT_ALLOWED.
- **Concluir = baixa automática:** `setStatus` para `done` grava o que faltava com motivo `AUTO_DONE_REASON` ("Recebido ao concluir"); sair de concluído anula só esses (`onlyAuto`). Migration 0050 fez a baixa dos concluídos antigos em `starts_at`.
- **Financeiro:** "A receber" = soma de (preço − pago) dos não concluídos; caixa **Entrou no caixa** = `cashInRange` (pagamentos − devoluções por `occurred_at`); lista "A pagar" mostra o que falta e "Adiantado e sinais" o que já entrou.
- Selo no card: "Sinal R$ X · falta R$ Y" (âmbar), ação "Receber o resto".

## PR 3: cancelar, faltar, crédito e devolver (19/11)

- **Status ↔ carteira** (`wallet/core.settleStatusChange`, chamado no `appointments/core.setStatus`): ir para `cancelled`/`no_show` aplica `cancelOutcome` com a política do salão: `credit_in` (vira crédito) e `retained` (sinal fica), os dois com `appointment_id`. Sair de cancelado/faltou anula esses dois (o pago volta ao atendimento). Cancelado/faltou não aceita `setPayment` (NOT_ALLOWED) e o card esconde o selo de pagamento.
- `setStatus` devolve `{ wallet: Outcome | null }`; o toast do card diz "R$ X virou crédito da cliente; sinal de R$ Y ficou para o salão". Recebe `createdBy`.
- **Crédito automático:** `insertAppointment` usa o crédito da cliente (`useCredit`, dentro do `lockTenant`) no que o sinal/"já pagou" não cobriu; cobrindo tudo, marca `paid_at`. Devolve `credit` e a folha de agendar avisa "Usou R$ X do crédito da cliente". `setPayment` desconta a parte paga com crédito.
- Pago do atendimento agora = `appointmentPaidCents` (pagamentos + crédito usado − o que saiu); concluir dá baixa só do que falta disso.
- **Ficha da cliente** (`ClientWallet`, dentro de `ClientCardContent`): "Crédito no salão", extrato (`rules.walletStatement`, só o que mexe no crédito) e **Devolver** (`refundCreditAction` → `refundCredit`, `refund` sem atendimento, no máximo o crédito, com `lockTenant`). Some quando nunca houve crédito.
- WhatsApp: a cliente "cancelar" vira `reschedule_requested` (não cancela), então não mexe na carteira.

## PR 4: pacotes (19/11)

- **Migration 0051:** `package_templates` (modelo: `pay_x` "Pague X, leve Y" ou `sessions`; um serviço; `sessions_paid`/`sessions_total`/`price_cents`/`valid_days`/`active`), `client_packages` (pacote vendido: cópia de nome, serviço, sessões e preço; `sold_on`, `expires_on`), `client_ledger.client_package_id` e `appointments.client_package_id`. FKs compostas com `tenant_id`; RLS `tenant_isolation`; `client_packages` só SELECT/INSERT.
- **Sessões no extrato:** venda = `session_grant` (+N) + `payment` com `client_package_id` (entra no caixa, **não** no crédito: `walletEffect` ignora movimento de pacote). Agendar = `session_reserve` (1 sessão, `amount_cents` = preço ÷ sessões, conta como pago). Cancelar (ou faltar com "sessão volta") = `session_return`. Restam = grant − reserve + return (`rules.packageSessionsLeft`).
- **Agendar** (`insertAppointment`): `packages.pickSession` acha o pacote valendo no dia para um dos serviços (vence primeiro); o serviço entra no total pelo valor da sessão (Ganhos por sessão, D3) e o resto segue sinal/crédito/"já pagou". Devolve `session` e a folha avisa "Usou 1 sessão do pacote X. Restam N de M".
- **Cancelar/faltar** (`settleStatusChange`): a parte do pacote nunca vira dinheiro; a sessão volta ou fica pela política. Toast: "a sessão voltou para o pacote".
- **Telas:** Ajustes > Pagamentos > "Pacotes à venda" (`PackageTemplates`, criar com prévia `rules.packagePreview`, Tirar = `active=false`); ficha da cliente > "Pacotes" (`ClientPackages` + `SellPackageSheet`, pago na hora).
- **Pacote vendido por link ainda não pago (opção A, 09/12):** o horário segura a 1ª sessão. `clientPackageList` devolve `usable` (total − reservas + devoluções, sem `session_grant`) e `pending`; `left` fica 0 enquanto pendente. `chooseSession`/`pickSession` usam `sessionsAvailable`. Pagou: `activatePaidPackage` lança o grant e sobra `total − 1`. Cancelou a venda: `cancelPendingPackage` devolve a sessão (`session_return`), solta `appointments.client_package_id` e o preço volta ao cheio (`releaseHeldSessions`). No agendar, o passo "Qual serviço?" mostra o selo "Pacote à venda" (`wallet/offer-pick.ts`) que abre `SellPackageSheet` com `templateId`.
- **Página do link de pacote (09/12):** `/p/<token>` abre também a cobrança `kind = package` (`pay-page.loadPayView` usa left join em horário/serviço e junta `client_packages`; a view traz `pkg {name, sessions}`, sem data nem "restante"). `PayClient` mostra "Pacote X · N sessões · valor", recibo e "Link vencido" no mesmo molde do sinal. O Pix/cartão vai ao Mercado Pago com descrição "Pacote · nome"; `payStatusDetail` (polling) confirma o Pix tardio.
- **Link vencido (09/12):** em 48 h `runPaymentsSync` marca a cobrança `expired`; se o pacote ainda aguarda (não pago, não cancelado), manda push à dona ("O link do pacote de Ana venceu": reenviar ou cancelar). Não cancela sozinho: a 1ª sessão segue segurada até ela decidir. A carteira (`clientPackageList`/`listSoldPackages`, campo `linkExpired` = aguardando, sem cobrança aberta e com uma vencida) mostra o selo "Link vencido" no lugar de "Aguardando pagamento", com "Reenviar link" e "Cancelar venda". Sem migration.
- Fora da v1: venda com parte a receber, editar atendimento com pacote (não recalcula), vencimento automático (PR 5, job `client-wallet-daily`).

## Promoções: período, limite e vários serviços (19/11)

- **Migration 0052:** `package_templates.starts_on/ends_on` (vende só no período), `max_clients` ("as N primeiras": 1 por cliente, esgota no limite), `service_ids uuid[]` (1 a 30 serviços; `service_id` = referência do preço, o mais caro: `rules.referenceService`). `client_packages.service_ids` guarda a cópia. Índice `client_packages_template`.
- **Venda** (`sellPackage`, dentro do `lockTenant`): recusa com `scheduled`/`ended`/`sold_out`/`already_bought` → erros `PROMO_*`. Situação: `rules.promoStatus`; linha "De 01/12 a 31/12 · 12 de 30 clientes": `rules.promoLine`. A folha de venda só mostra os valendo (`status === "running"`).
- **Uso:** `pickSession` aceita qualquer serviço do pacote; no agendamento a sessão cobre 1 serviço (o mais caro entre os agendados que o pacote cobre).
- **"Como funciona"** (`WalletRulesSheet` + `rules.walletGuide(policy)`): 3 passos (agendou → crédito/pacote → concluiu), "E se…" (resultado de cada situação em selo) e 3 lembretes, com a política do salão. Em Ajustes > Pagamentos (topo) e no Financeiro ("Pagamentos das clientes").
- **UX (19/11):** Ajustes > Pagamentos em abas "Regras" | "Pacotes e promoções" (`PaymentsTabs`, `?aba=pacotes` abre a segunda); textos curtos. Criar pacote = passo a passo de 3 telas (tipo → serviços e sessões → promoção opcional) com resumo (preço, economia, validade). Pacotes em cartões com selos (`PackageChips`: sessões, serviços, economia, até dd/mm, vagas, Agendada/Encerrada/Esgotada), também na venda.

## Desconto em % ou R$, nome e texto para divulgar (23/11)

- **Pacote de sessões:** o preço pode ser dado como **desconto em %**, **desconto em R$** ou **preço final** (`priceMode` na ação). Com desconto, o preço = sessões × serviço de referência − desconto (`rules.packagePrice` com `discount`, `applyDiscount`); o banco guarda só o `price_cents` final (sem migration). Prévia "De R$ 180 por R$ 144 · −20%" (`offPct`).
- **Nome da promoção** opcional com sugestões (Natal, Black Friday…; `NameField`); sem nome, `rules.autoPackageName`.
- **Texto pronto** (`promo-text.ts`, puro): `promoText(facts, salão, "status" | "message")` usa só dados que existem (nome, oferta, de/por, período, vagas que restam, validade, endereço e Instagram do salão). `packageFacts` monta os fatos; `views.templateView` já entrega `facts`. UI: `ShareText.tsx` (`ShareTextPanel` editável + Copiar/Compartilhar; `ShareTextSheet` = botão "Divulgar" no cartão). Ao criar, a folha vira "Pacote criado!" com o texto.
- **Cartão:** preço grande com o cheio riscado e −%; `CapBar` "N de M compraram · restam X" com barra.

## Promoção de desconto no agendamento e pausar (23/11)

- **Migration 0054:** `promotions` (nome opcional, `discount_kind` pct|brl + `discount_value`, `service_ids`, `starts_on/ends_on`, `max_clients`, `paused`, `ended_at`; RLS; app só pode UPDATE em `paused`/`ended_at`), `appointments.promotion_id` (FK composta) e `package_templates.paused`.
- **Ex.:** "as 30 primeiras clientes que agendarem ganham 20% em Esmaltação". Usos = clientes distintas com atendimento **não cancelado** com a promoção (cancelar libera a vaga). 1 por cliente.
- **Aplicar** (`insertAppointment`, dentro do `lockTenant`): só com `usePromotion` (a folha manda quando o selo está ligado), sem desconto digitado e sem sessão de pacote (não somam). `promotions.pickPromotion` escolhe a de maior desconto que vale hoje, cobre algum serviço, a cliente não usou e tem vaga. O desconto é gravado em **R$** (`discount_kind = 'brl'`) só sobre os serviços da promoção. Trocar o serviço na edição tira o desconto e a promoção (a vaga volta). Corrida coberta pelo lock (teste em `tests/db/promotions.test.ts`).
- **Passo "Qual serviço?" (08/12):** `loadRunningPromotions(clientId)` recarrega ao trocar de cliente e já tira a promoção que ela usou (`promotions.promotionIdsUsedBy`). O cartão do serviço mostra "Promoção −20% · restam X de Y" com preço de/por, já aplicada; serviço com pacote ativo mostra só o pacote (não somam). Servidor segue sendo a palavra final (`pickPromotion`).
- **Base do desconto (08/12):** promoção em % com valor adicional digitado ganha a escolha "Só o serviço" (padrão) ou "Serviço + adicional" no "Tudo certo?". Campo `promotionOnExtra` no form, `BookingInput.promotionOnExtra`, `promotionOffCents(p, booked, extraCents)`; o desconto continua gravado em R$ (sem migration) e nunca passa da soma dos serviços. Promoção em R$ ignora a escolha.
- **Folha de agendar** (`BookingSteps`, passo "Tudo certo?"): carrega `loadRunningPromotions`, mostra "Natal: −20% · −R$ 9,00 neste agendamento · restam 18 de 30" com interruptor "Usar a promoção"; toast "Promoção X aplicada" com "N de M já usaram".
- **Controle** (Ajustes > Pagamentos > Pacotes e promoções, `DiscountPromos.tsx`): cartões com −%, situação (Valendo, Agendada, Pausada, Esgotada, Encerrada), barra "N de M usaram · restam X", "o que acontece" em uma frase, Divulgar, Pausar/Retomar, Encerrar (confirma; fica em "Encerradas"). Pacotes ganharam Pausar/Retomar a venda (`promotionControlAction`, erro `PROMO_PAUSED` na venda).
- Regras puras em `promotion-rules.ts` (`promotionStatus`, `promotionOffCents`, `bestPromotion`, `promotionFacts`, `parsePromotionDraft`).
- Limite conhecido: reativar um atendimento cancelado não reconfere a vaga (pode passar 1 do limite).

## Sinal pedido à cliente (23/11)

- Antes, o "Sinal" do agendar só **lançava o sinal como pago**; nada era enviado à cliente (a chave Pix nunca ia em mensagem).
- **Migration 0055:** `appointments.deposit_requested_cents` (nulo = não pediu; CHECK > 0).
- **Agendar:** em "Sinal", `PaymentFields` (só com `form`) mostra "Pedir à cliente" (padrão) | "Já recebi". Pedir manda `paid=request`; `parsePayment` devolve `{ requestCents }`, que vai em `insertAppointment.depositRequestCents` (não grava extrato; pedido ≥ o que falta = VALIDATION `depositAmount`; sem nada a pagar, ignora).
- **Mensagem:** `sendBookingMessage` lê o pedido, o pago (`paidCentsSql`, crédito pode cobrir) e `tenants.pix_key`; `bookingText` acrescenta `depositLines` (valor, Pix, "Me manda o comprovante") antes do link do convite, mesmo com texto editado.
- **Estado:** `paymentState` = `deposit_requested` enquanto pago < pedido (sem `paid_at`, não concluído). Selo âmbar "Sinal pedido R$ X", ação "Sinal recebido": a `PaymentSheet` abre no sinal com o valor pedido. Financeiro: fica em "A pagar", não em "Adiantado"; caixa só muda quando marcar recebido.

## Uso do pacote à vista (23/11)

- **Regra única** em `wallet/session-use.ts` (puro): `chooseSession` (qual pacote cobre, mesma regra no navegador e no `packages.pickSession`), `totalWithSession` (total e o que falta), `parseSessionUse`, `sessionUseText` ("Sessão 3 de 6 · restam 3") e `sessionMessageLine` ("✨ Sessão 3 de 6 do seu pacote").
- **Agendar** (`BookingSteps`): ao escolher a cliente carrega `loadClientPackages`; no "Tudo certo?" mostra o grupo "Pacote da cliente" (pacote, sessão N de M, restam, "R$ X já pago pelo pacote · falta R$ Y") com o interruptor **Usar sessão do pacote**. Desligado manda `usePackage=0` → `insertAppointment` não usa o pacote (cobra normal, sessão fica). Com o pacote, promoção some (não somam) e Sinal/"Já pagou" usam o que falta; sem nada a pagar, somem.
- **Cartão** (`AppointmentCard`): selo "Pelo pacote X · Sessão 3 de 6 · restam 3". Vem de `packages.sessionUseSql` (no `listDay` e na Pendências): N = ordem por horário entre os atendimentos que **seguram** sessão do pacote (reserve − return > 0); cancelado não segura.
- **WhatsApp:** confirmação, 1º e 2º aviso ganham a linha sutil no fim do texto (antes das opções 1/2/3), sem valor nem nome do pacote. Liga/desliga em Ajustes > Mensagens > "Sessão do pacote" (`tenants.package_line`, migration 0057, padrão ligado).

## Página Planos (23/11)

- **Tudo de pacote e promoção num lugar só:** `/planos` (menu lateral, menu do avatar e `NAV_ITEMS`, ícone `planos`). Topo com 4 números (clientes com pacote em uso, sessões a usar, pacotes à venda, promoções valendo; `plan-views.planTotals`), botão **Vender pacote** (`SoldPackages.SellFromPlans` → `SellPackageSheet` com `clients`: pergunta "Para quem?" com busca na mesma folha) e "Como funciona".
- **Abas** (`PlansTabs`, `?aba=pacotes|promocoes`, troca sem recarregar e grava na URL): **Clientes** (`SoldPackages`: cada pacote vendido com N restam de M, barra de usadas, validade, próximo horário e "Ver ficha"; Acabando no topo; Acabou/Venceu em "Encerrados"; dados de `packages.listSoldPackages`, grupos de `plan-views.groupSold`/`soldState`), **Pacotes** (`PackageTemplates`) e **Promoções** (`DiscountPromos`).
- **Ajustes > Pagamentos** ficou só com as regras e um atalho "Pacotes e promoções → Planos"; `?aba=pacotes` redireciona para `/planos?aba=pacotes`. `PaymentsTabs` saiu. Ações de pacote/promoção revalidam `/planos`.
- **Estado vazio** (`wallet/PlansSetup`): sem serviço, a página mostra só o aviso "Cadastre um serviço primeiro" com o botão que abre `NewServiceSheet`; com serviço e sem cliente, mostra o aviso "Cadastre uma cliente" (`NewClientSheet` com `label`) e esconde "Vender pacote". Criar serviço ou cliente revalida `/planos`, e o aviso some sozinho.

## Desativar, editar e excluir em Planos (25/11)

- **Desativar nunca exclui.** Pacote e promoção ganharam o mesmo controle (`OfferControls.tsx`): selo de situação com ponto + texto (**Ativo/Ativa**, Agendado, **Desativado**, **Vencido** = passou do fim do período, **Esgotado** = chegou no limite), lista com os ativos em cima e "Fora do ar" embaixo (sempre à vista, cartão tracejado), frase "o que acontece" por situação. Desativar/Reativar = `paused` (`promotionControlAction`, só `pause`/`resume`; o "Encerrar" saiu). Reativar promoção limpa também o antigo `ended_at`, que agora conta como desativada em `promotionStatus`. Fora do ar não aparece em Vender pacote nem no agendar (filtro `status === "running"` de antes).
- **Editar:** promoção usa o mesmo passo a passo de criar já preenchido (`NewPromotionSheet` com `edit`, `updatePromotionAction` → `promotions.updatePromotion`): desconto, serviços, período, limite e nome; quem já agendou guarda o desconto em R$ no próprio atendimento. Pacote edita só nome, período e limite (`EditTemplateSheet`, `updatePackageTemplateAction` → `packages.updateTemplate`, `rules.parseOfferEdit`); sessões e preço não, porque o pacote vendido é cópia. Vencido mostra "Editar datas".
- **Excluir** à parte, em folha que só libera ao digitar "excluir" (`components/ui/TypeToConfirmSheet`, o mesmo do Excluir minha conta; a ação confere a palavra de novo, `rules.isDeleteWord`). `deleteOfferAction` (no `lockTenant`): **nunca usado** (sem `client_packages` / sem agendamento nenhum, nem cancelado, com a promoção) = `DELETE`; **já vendido/usado** = sai da lista e para de valer, mas a linha fica (pacote `active = false`; promoção `deleted_at`, migration 0062), então as sessões de quem comprou e o desconto de quem agendou continuam. Resultado `DeleteOutcome` = `deleted` | `archived` muda o toast.
- **Migration 0062:** `promotions.deleted_at`; GRANT UPDATE nas colunas editáveis das duas tabelas e GRANT DELETE nelas.

- Período de promoção e validade do pacote usam `components/ui/DateRangeField` (par de datas no calendário redondo do `DateField`, sem `<input type="date">`; o fim não aceita dia antes do início), em `wallet/PackageSheets` (07/12, #368). No agendar, o passo **Qual serviço?** mostra "Pacote ativo · nome · N sessões" nos serviços cobertos por pacote da cliente com sessão sobrando e dentro da validade (`BookingSteps`).

## Escopo por profissional (Empresa, 13/12, migration 0138)

Spec: `docs/superpowers/specs/2026-12-13-planos-por-profissional-design.md`. Puro em `features/wallet/offer-scope.ts` (`Scope` null = salão todo); quem pode em `offer-actor.ts`.

- R1: `professional_ids` em `package_templates`, `promotions` e `client_packages` (a venda copia o do modelo, em `sellPackage`).
- R2: sessão e desconto só entram se quem atende está no escopo: `chooseSession` e `pickPromotion`, chamados por `insertAppointment` (vale também para link online e lista de espera).
- R3: agendar com pacote fora do escopo mostra o porquê e "Trocar para a X" (`outOfScopePackage`, `BookingSteps`); promoção fora do escopo não aparece.
- R4: chave `professionals.can_own_offers` (null segue o vínculo, `canOwnOffers`).
- R5: profissional com a chave cria, edita, pausa, exclui e vende só as dela (`offerActorOf`, `canEditOffer`, `resolveScope`); as do salão ela só consulta, sem preço (`templateViews`/`promotionViews`); "Minhas clientes" = pacotes vendidos com escopo exatamente ela.
- Revisão do PR 441 (regra provisória, muda R5 na venda): vender e enviar o link = dona, gerente e profissional com ou sem a chave (cliente do recorte; pacote do salão todo ou que a inclua, `maySeeSale`/`maySellPackage`); a lista de venda (`loadPackageTemplates`) manda o preço desses. Restante e cancelar venda = dona, e a profissional com a chave nas vendas só dela. A tela de Planos segue R5.
- R6: sem a chave, `/planos` leva para `/agenda` (`canOpenPlans`).
- R7: desligar a chave pausa o que ela criou para si (`pauseOwnOffers`).
- R8: desativada, as ofertas só dela pausam; se os horários passaram para outra, a outra entra no escopo dos pacotes vendidos (`releaseOffersOf`).
- R9: a dona tem filtro (`ScopeFilter`), selo no cartão, "criado pela X" e "+ Criar oferta" (`CreateOffer`); "Vender pacote" fica na aba Clientes.
- R10: passo "Para quem?" (`ScopeStep`) só com 2+ profissionais ativas; gerente segue sem Planos.
- Falta (thread "Serviços por profissional"): filtrar serviços e preço de referência por profissional; hoje vale a lista de serviços ativos.

## Arquivos

- `features/wallet/rules.ts` (puro): `appointmentPaid`, `walletBalance`, `cashIn`, `remainingCents`, `suggestedDeposit`, `cancelOutcome` (D1/D2), `walletEffect`, `walletStatement`, `payXPrice`, `sessionValue`, `packageExpiresOn`, `parsePolicy`, `DEFAULT_POLICY`.
- `features/wallet/core.ts`: `settleStatusChange`, `useCredit`, `refundCredit`, `clientBalance`, `appointmentPaidCents`, `paidCentsSql`, `cashInRange`, `livePaidCents`, `AUTO_DONE_REASON`, `clientMoves`, `appointmentMoves`, `recordPayment`, `reverseAppointmentPayments`, `getWalletSettings`, `saveWalletSettings`.
- `features/wallet/views.ts` (`templateView`), `features/wallet/promo-text.ts` (texto para divulgar), `ShareText.tsx`. `features/wallet/packages.ts`: `listTemplates`, `createTemplate`, `updateTemplate`, `deleteTemplate`, `setTemplatePaused`, `sellPackage`, `clientPackageList`, `pickSession`, `reserveSession`. UI: `PackageSheets.tsx`, `ClientWallet.tsx`.
- Telas: `app/(app)/planos` (pacotes e promoções) e `app/(app)/pagamentos` (extrato e regras; `ajustes/pagamentos` redireciona). Linha em Ajustes > "Clientes e agenda" leva para lá.

## Próximas fases

(planejado, não está no código) automações do job `client-wallet-daily` e fidelidade. O aniversário entrou como presente de desconto (ver [clientes.md](clientes.md)); a assinatura do Bubbly só depois do Mercado Pago.

## Cuidados

- Nunca `UPDATE`/`DELETE` no extrato; nunca coluna de saldo.
- Mexer em saldo dentro do `lockTenant` (duas telas usando o mesmo crédito).
- Dinheiro em centavos. Ganhos (receita = atendido) e caixa (pagamentos − devoluções) são números diferentes de propósito (D3).
- Testes: `tests/unit/wallet.test.ts`, `tests/unit/promo-text.test.ts`, `tests/unit/promotion-rules.test.ts`, `tests/db/promotions.test.ts`, `tests/e2e/promocoes.spec.ts`, `tests/db/wallet.test.ts`, `tests/e2e/pagamentos-ajustes.spec.ts`, `tests/e2e/pagamento.spec.ts` (sinal).

- 24/11: "Sinal recebido" com sinal pedido confirma o horário e, com "Avisar a cliente" ligado, manda "Recebi seu sinal" pelo worker (ver `lembretes.md`, migration 0060).
- 24/11: **Pix copia e cola** (`wallet/pix-brcode.ts`): BR Code estático do Banco Central gerado no app (chave normalizada por `normalizePixKey`, valor do sinal, nome do salão ≤25, cidade do endereço ≤15 ou "BRASIL", txid `***`, CRC16). Sai numa 2ª mensagem só com o código, logo depois da mensagem de agendamento com sinal pendente (`booking-send`). Chave não reconhecida = só a chave em texto (Ajustes > Pagamentos avisa). Comprovante continua conferido pela dona.

## Sinal pelo Mercado Pago (03/12)

Plano: `/mnt/project-files/mercado-pago/plano-sinal-mercado-pago.md` (decisões D1–D14). Desligado até `MP_ENABLED=true`; estabelecimento só usa com `tenants.deposit_mode = 'mercadopago'` (padrão `pix_key` = como antes).

- **Migrations 0084/0085:** `payment_accounts` (conta do estabelecimento, tokens cifrados com `google/token-crypto`, `professional_id` reservado ao plano Empresa), `tenants.deposit_mode`/`accept_card`, `payments_online` (uma cobrança aberta por horário, link guarda só o hash do token), `payment_events` (avisos tratados), `client_ledger.external_id` (único: `mp:<id>`, `mp:<id>:refund`).
- **Módulo `features/payments/`:** `gateway.ts` (porta), `mercadopago.ts` (adaptador: OAuth com PKCE, Pix e cartão pela **API de Orders** `POST /v1/orders` com `X-Idempotency-Key` e `external_reference` = id da cobrança, `getPayment` = `GET /v1/orders/{id}`; a API de Payments está marcada como "será descontinuada" no painel; `payments_online.mp_payment_id` guarda o id da order `ORD...`), `signature.ts` (`x-signature`, HMAC-SHA256, 10 min), `oauth-state.ts`, `accounts.ts` (`saveAccount`, `activeAccount` renova faltando 7 dias; revogada → `pix_key`), `charges.ts`, `confirm-rules.ts`, `webhook.ts` (só o tópico `order` confirma; o `payment` legado é só respondido), `sync-run.ts`.
- **Regras:** valor = `deposit_requested_cents` − pago (servidor). Link vale 24 h ou até 2 h antes (mín. 30 min). Só confirma pagamento lido na API, desta cobrança, da conta do estabelecimento, aprovado, BRL e valor exato. Sinal já coberto ou horário encerrado → vira crédito. Estorno/chargeback anula o lançamento uma vez. Confirmar usa `afterPaymentChange(..., notify=true)`: o recibo "Recebi seu sinal" sai pelo worker de sempre.
- **Rotas:** `GET /api/payments/mercadopago/connect` e `/callback` (OAuth), `POST /api/payments/mercadopago` (webhook: pagamentos e `mp-connect`).
- **Worker:** fila `payments-sync` de 5 em 5 min (aviso perdido e vencidos).
- **Página do cliente `/p/<token>`** (pública, sem conta): `pay-page.ts` (`loadPayView`, `payByLink`, `payStatus`), `ui/PayClient.tsx`. Celular em passos (Resumo com serviço, dia, endereço/mapa, sinal agora × resto no dia e contagem do prazo → Pix ou Cartão com **Voltar** → resultado); desktop em 2 colunas (resumo fixo + pagamento com abas). Animações do agendar (`components/feedback/ResultBubble.tsx`, compartilhado com `BookingOverlay`): processando (mascote concentrado + passos), confirmado (anel, faíscas, ok), não aprovado (X + motivo de `reject-reason.ts`), em análise (relógio), vencido (WhatsApp do estabelecimento com texto pronto). Confirmado mostra recibo, "Salvar na minha agenda" (.ics) e "Falar com o estabelecimento". API `GET|POST /api/p/[token]` com limite por token, `no-store`/`noindex`; CSP própria em `next.config.ts` liberando os domínios do Mercado Pago só nessa rota. Link só guarda o hash do token; reabrir troca o token.
- **Confirmação na hora:** `payStatus` (a página pergunta a cada 5 s; o Mercado Pago no máximo a cada 15 s) + webhook + `payments-sync`. Pago (`applyProviderPayment`) confirma o horário na hora e `notify.ts` (`sendDepositNoticesNow`, depois do commit) manda o "Recebi seu sinal" no WhatsApp e o push "Ana pagou o sinal" ao responsável.
- **Card do horário:** `ui/OnlineDepositStatus.tsx` + `charge-actions.ts` (`onlineChargeAction`, `resendDepositLinkAction`): link enviado/vence, pago (Pix/cartão e quando), vencido e "Mandar novo link" (prazo novo; o anterior para de abrir). Só no modo Mercado Pago (ou cobrança já paga); no Pix próprio o quadro some e o reenvio devolve `PAY_LINK_OFF`; horário fechado (`canSend` falso) não mostra o botão e devolve `PAY_LINK_CLOSED`. Ver [agenda.md](agenda.md), "Regras de tempo e pagamento".
- **WhatsApp:** `booking-send.ts` abre a cobrança (`openCharge`) e manda "Pague por Pix ou cartão: <link>" no lugar da chave (`depositLines` com `payUrl`); falhou, cai no Pix próprio.
- **Configuração do sinal** (hoje na página Pagamentos, aba Configurar): `ui/DepositModeCard.tsx` + `actions.ts` (`setDepositModeAction` só aceita Mercado Pago com conta ativa, `setAcceptCardAction`, `disconnectMercadoPagoAction`); toast do `?mp=ok|erro`. Só aparece com `MP_ENABLED=true`.
- **Guia "Como configurar o Mercado Pago"** (04/12, prancha `/mnt/project-files/mercado-pago/prancha-guia-mercado-pago.html`): linha dentro do `DepositModeCard` que abre `ui/MpGuideSheet.tsx` (folha no celular, painel lateral no desktop). Texto em `mp-guide.ts` (4 passos: criar conta, chave Pix com o caminho Área Pix › Gerenciar chaves Pix › Cadastrar chave, conectar, testar com R$ 1; dúvidas comuns; taxas citadas com fonte e data). Estado de cada passo vem do servidor (`mpGuideStatus`): conta existe = 1 feito; conta ativa = 3 feito; algum `payments_online` pago = 2 e 4 feitos (a página consulta e passa `mpPaid`); sem isso a chave Pix fica "Confira no app". Testes: `tests/unit/mp-guide.test.ts`, `tests/e2e/guia-mercado-pago.spec.ts` (só com `MP_ENABLED=true`).
- **Link do restante (04/12, migration 0091 `payments_online.kind` = `deposit` | `balance`):** no card do horário com "Sinal R$ X · falta R$ Y", o botão **Enviar link do restante · R$ Y** (`OnlineDepositStatus`, ação `balanceOfferAction` decide se aparece) manda pelo WhatsApp o link `/p/<token>` só do saldo (`sendBalanceLinkAction` → `charges.openBalanceCharge`; texto em `balance-text.ts`, reaproveita o envio direto, a gravação em `messages` e os tiques do sinal). Regras: só com Mercado Pago ativo, sinal pedido já coberto (`depositPending` falso), horário vivo **ou concluído** e `balanceDue` = preço − pago de verdade > 0 (a baixa automática "Recebido ao concluir" não conta como dinheiro: ao pagar o link ela é anulada e entra o pagamento real; quitado por outro meio antes = crédito); mensagem curta sem saudação (receita: serviço, sinal já pago, falta, link); vale 48 h (não depende da hora do horário); reenviar troca o token (WhatsApp falhou = link antigo segue); valor mudou = cobrança antiga `cancelled` e nasce outra; `openCharge` do sinal só reaproveita cobrança `deposit`. Pago (`applyBalancePayment`): lançamento `Restante pelo Mercado Pago` no atendimento, `paid_at`/forma quando zera o falta, sem mexer em confirmação nem no recibo "Recebi seu sinal"; horário cancelado/faltou = crédito; estorno anula e tira `paid_at`. A página do cliente (`PayView.kind`) fala em "restante". O aviso "sinal não pago" (`unpaid-warning`) ignora cobrança `balance`; push do responsável diz "pagou o restante". Extrato: `PayMove.chargeKind`. Testes: `tests/db/payments-balance.test.ts`.
- **Comprovante no modo Mercado Pago:** a IA não lê (`mp_mode`), só avisa o responsável.
- **Sinal não pago (03/12, migration 0086 `payments_online.warned_at`):** `unpaid-warning.ts` (`sendUnpaidDepositWarnings`, na rodada de 5 min de `reminders/run.ts`). Link vencido sem pagamento → uma vez por horário: link novo à cliente ("Ainda não recebi o sinal… o horário pode ser liberado… pague por aqui") e push "Ana não pagou o sinal" ao responsável. Menos de 6 h para o horário, sem telefone ou SAIR: só o push. Nunca cancela; nada de 21h às 6h; WhatsApp fora tenta na próxima rodada.
- **Revisão de bugs (03/12):** pagamento que não confirma também avisa o responsável no celular (`notifyOwnerOutcome`: estorno/contestação, pago tarde → crédito, valor diferente), vindo do webhook, do `payments-sync` ou da página. Cartão recusado não apaga o Pix já gerado (QR e order seguem). Cartão em análise recusado depois: `payStatusDetail` devolve `rejected` e a página sai da espera. "Mandar novo link" troca o token e envia na mesma transação (WhatsApp falhou = link antigo continua valendo). "Recebi seu sinal" com WhatsApp desconectado volta para a fila (antes se perdia).
- **Falta:** entrada pelo celular e Minha conta, avisos ao responsável de vencido/valor diferente/estorno, privacidade/termos.

## Página Pagamentos (03/12)

Prancha: `/mnt/project-files/pagamentos-pagina/prancha-pagamentos-variacoes.html` (versão **A, "Extrato do mês"**, aprovada).

- **Rota `/pagamentos`** no menu, grupo Gestão, depois de Financeiro (`nav-items.ts`, `AppMenu`, ícone `pagamentos`). `PageShell back` (não é tela da barra de baixo).
- **Topo:** mês com setas (`?m=AAAA-MM`, mesmo `finance/period`), cartão "Recebido em <mês>" (pagamentos − devoluções do extrato no mês, quantos e quantos pelo Mercado Pago), Aguardando, Estornos e, no desktop, Crédito de clientes (`statement.creditTotals`, soma dos saldos positivos com a regra do `walletEffect`).
- **Abas** (`ui/PaymentsTabs`, `?aba=configurar`): no celular/tablet Movimentos | Configurar; no desktop (lg) lado a lado.
- **Movimentos** (`ui/PaymentsMoves`): `statement.loadStatement` junta, sem tabela nova, (1) extrato `client_ledger` payment/refund do mês sem as correções (anulada e anulação), com origem por `statement-rules.ledgerSource` (Mercado Pago por `external_id mp:`, pacote, "Recebido ao concluir", crédito avulso, comprovante aceito em `deposit_proofs`, manual); (2) `payments_online` sem pagamento que valeu no mês (a mais nova por horário; aberto no prazo = aguardando, senão vencido; horário cancelado/faltou some); (3) sinal pedido pelo Pix próprio sem pagar e sem cobrança online. Chips Todos/Pagos/Aguardando/Vencidos/Estornos com contagem, grupos por dia (Hoje/Ontem), detalhe em folha com Horário, Forma, Quando, Falta no dia, imagem do comprovante (`/api/deposit-proofs/<id>`), "Mandar novo link" (mesma `resendDepositLinkAction` do card), "Ver o horário" (`/agenda?d=`) e "Ficha do cliente".
- **Configurar:** `DepositModeCard` (com `MP_ENABLED`) + `ui/PaymentRules` (linhas no estilo Ajustes: Sinal sugerido, Chave Pix, Cancelamento e falta, Validade dos pacotes; cada uma abre folha com `WalletSettingsForm only=[...]`, que mantém os outros campos escondidos no form para o salvar não zerar nada) + atalho Pacotes e promoções → Planos + "Como funciona".
- **Pix próprio sem chave (13/12):** o `DepositModeCard` mostra faixa âmbar com "Cadastrar chave Pix" (abre a mesma `ui/WalletSheet` das linhas) e avisa por toast ao escolher o modo. Como o cartão, só aparece com `MP_ENABLED=true`.
- **Ajustes:** a linha Pagamentos (`settings/sections.ts`) leva a `/pagamentos?aba=configurar`; `/ajustes/pagamentos` só redireciona (`?aba=pacotes` → Planos; `?mp=ok|erro` vai junto). Retorno do OAuth (`urls.settingsUrl`) e `DepositModeCard` usam o endereço novo. Ações revalidam `/pagamentos`.
- Testes: `tests/unit/payments-statement.test.ts`, `tests/db/payments-statement.test.ts`, `tests/e2e/pagamentos-ajustes.spec.ts`.
- Plano Empresa (depois): profissional vê só os movimentos dele.

## Pagamento total no pedido de sinal (04/12)
- O pedido pode ser **igual ao valor a pagar** (maior que isso continua erro `depositAmount`). Atalhos 30% · 50% · **Total** no agendar (`BookingSteps`/`DepositSheet`, `appointments/payment.ts`).
- `wallet/rules.isFullRequest(requested, owed)` e `depositWord(full)` trocam "sinal" por "pagamento" em mensagem de agendamento, "Sinal pendente", link vencido, recibo, selo "Pagamento pedido R$ X", página `/p/` e push.
- Pago (link ou à mão) cobrindo o total confirma e grava `paid_at`/forma (quitado). Editar o valor de um atendimento com pedido total: o pedido acompanha o total novo.
- Pagamento com cobrança MP aberta: `leftCents` da reserva sem piso negativo (`Math.max(0, ...)`, 07/12).
- Testes: `tests/unit/wallet.test.ts`, `tests/unit/payment.test.ts`, `tests/db/payments-flow.test.ts`, `deposit-link.test.ts`.

## Link agendado (04/12, migration 0093)
- Migration **`0093_deposit_link_schedule.sql`** (era 0092 até 07/12; `main` já tinha `0092_products`): `appointments.deposit_link_at` / `deposit_link_sent_at` (nulas) + índice parcial `appointments_deposit_link_due`. Aplicar em produção só no merge, com ok escrito do Fernando. Banco de teste que já aplicou a antiga `0092_deposit_link_schedule` precisa ter o nome trocado em `_migrations` (colunas já existem).
- Regras: `payments/link-schedule.ts` (`parseLinkSchedule`: futuro ≥ agora + 15 min, até a véspera do horário, fora do silêncio via `nextSendable`; a UI oferece 09h/12h/18h).
- Ao agendar com link agendado: a confirmação sai **sem link nem Pix** ("O link para o pagamento de R$ X chega na qua, 9/12...") e não há cobrança aberta. Mensagem de agendamento desligada = nada sai.
- Envio: `payments/scheduled-link.ts` (`sendDepositLinkNow`, `claimSend`/`releaseSend` com trava de ~60 s contra worker x "Mandar agora"; MP abre cobrança nova de 24 h; **sem conta MP ativa, falha de `openCharge` ou sem tempo cai calado no Pix próprio**, igual à mensagem de agendamento; sem Pix nem MP = falha com push).
- Pendente/atenção: crash entre claim e envio perde o link e retém "Sinal pendente" por 12 h sem aviso; texto do link é fixo (`link-sent-text.depositLinkText`), não editável na Central.
- Testes: `tests/db/deposit-link.test.ts`, `payments-schema.test.ts`, unit `link-schedule`, `link-sent-text`, `slot-long`; e2e `reserva.spec.ts` (link agendado).


## Pedir sinal depois de agendar (21/12, sem migration)
- "Pedir sinal" em Mensagens ao cliente (`messaging/ui/RequestDepositItem`): só para horário `pending_confirmation`, futuro, sem `deposit_requested_cents` e sem nada pago (`payments/deposit-request.canRequestDeposit`). Valor sugerido = `suggestedDeposit(owed, tenants.deposit_pct)`, editável de R$ 0,01 até o que a cliente deve.
- Envio: `payments/request-deposit.requestDepositNow` grava o pedido (só se continua sem pedido) e chama `sendDepositLinkNow` (mesmo texto, trava e Pix copia e cola). Não saiu = o pedido volta a `null`. Sem chave Pix e sem Mercado Pago = `PAY_NO_WAY` antes de gravar. Ação: `sendAppointmentMessageAction(id, "deposit", cents)` (permissão, só leitura e limite diário de mensagens manuais).
- Chave Pix: `payments/payout.hasPixKey` é a verdade única (tela e envio). Linha `payments/ui/PixKeyLine` ("Chave Pix cadastrada" / "Sem chave Pix cadastrada · Cadastrar" → `/pagamentos?aba=configurar`) sob "Pedir sinal", "Cobrar sinal" e "Receber o resto" (cartão, via `pixKeyStatusAction`). Olha a chave de quem recebe o atendimento (`receiverOf`). Em "Cobrar sinal" com Pix próprio só a linha aparece (o `PayoutChip` repetiria o mesmo); com Mercado Pago o chip continua, mais a linha da chave Pix.
- Horário já confirmado não oferece "Pedir sinal" (ficaria fora de `isReserved`).
- Testes: `tests/unit/deposit-request`, `pix-key-line`, `request-deposit-item`; `tests/db/request-deposit.test.ts`; e2e `sinal-pendente.spec.ts`.
## Presente de aniversário e promoção (07/12, onda 1, Task 4)

- O presente de aniversário **não soma** com promoção, sessão de pacote nem desconto digitado: a promoção (`pickPromotion`) e o pacote (`pickSession`) têm prioridade e, quando um deles aplica, o presente fica livre para o próximo horário. Quem desligou a promoção na folha pode usar o presente.
- Guardado como desconto em R$ do atendimento (`discount_cents`), então Financeiro, extrato e pizza enxergam o preço já descontado sem regra nova. Cancelar/faltar devolve o presente (`birthday_gifts.appointment_id` = null). Sem lançamento no extrato `client_ledger`.
- Detalhes em [agenda.md](agenda.md) e [clientes.md](clientes.md).

## Taxa do cartão (onda 1, Task 9, migration 0116)

- `tenants.card_fee_bps` (pontos-base, 399 = 3,99%, CHECK 0-2000; 0 = sem taxa; `GRANT UPDATE` de coluna para `app_user`). Tela: Pagamentos > "Taxa do cartão" (campo "Taxa do cartão (%)" no `WalletSettingsForm`, parte `fee`; aceita vírgula ou ponto, até 2 casas, validado em `rules.parsePolicy`).
- `client_ledger.fee_cents` (inteiro, default 0): `wallet/core.recordPayment` lê a taxa do estúdio e grava `rules.cardFeeCents` na linha, só para `method === "cartao"` e sem `externalId` (pagamento do Mercado Pago já vem com a taxa do provedor). Trocar a taxa depois **não mexe** nos pagamentos antigos.
- `reverseMoves` copia `-fee_cents` na anulação, então desmarcar pago/sair de concluído anula a taxa junto. O extrato continua só com INSERT.
- `feesInRange(tx, range)` soma `fee_cents` por `occurred_at` (anulações já negativas); alimenta "Taxas do cartão" e "Líquido" no Financeiro (ver `financeiro.md`).
- Testes: `tests/unit/wallet.test.ts`, `tests/db/wallet.test.ts` ("taxa do cartão").

## Saldo do pacote, envio manual (onda 1, Task 10)

- Textos puros em `wallet/package-text.ts` (`packageBalanceText`, `packageNudgeText`; este último é da Task 11). Nada sai sozinho: o texto entra pronto no campo da conversa (`ChatSheet` com `initialText`) e a dona revisa e envia.
- Dois pontos de entrada: botão "Enviar saldo" por pacote ativo em `ClientPackages` (ficha da cliente) e item "Saldo do pacote" na folha "Mensagens ao cliente" quando o horário usa sessão de pacote (`AppointmentMessages.balance`, montado em `messaging/appointment-messages.ts`).
- Na ficha, "Próxima sessão" não entra no texto (o cartão não sabe qual horário é do pacote); na folha do horário entra o próprio horário, se ainda for futuro.
- Testes: `tests/unit/package-text.test.ts`.

## Saldo do pacote, aviso automático (onda 1, Task 11)

- Job `package-nudges` (pg-boss, `0 13 * * *` = 10h BRT) em `src/worker/index.ts` chama `wallet/package-nudge.ts` (`runPackageNudges`). Só roda para estabelecimentos com `tenants.package_nudge_on` (padrão desligado; chave "Saldo do pacote" em Ajustes > Mensagens, `PackageNudgeCard`) e WhatsApp conectado. Mesmas regras do parabéns: janela 9h–20h, telefone, sem SAIR, não anonimizada.
- Regra pura em `wallet/package-nudge-rules.ts` (`nudgeKind`): `expiring` se vence em até 15 dias; `idle` se 30+ dias sem uso (ou desde a venda); nada se acabou, venceu ou houve aviso há menos de 30 dias. Texto: `packageNudgeText`.
- Idempotência: tabela `package_nudges` (migration 0117; o plano previa 0106), UNIQUE (pacote, tipo, dia); a linha é reservada (`sending`) antes do envio. Saldo = grant − reserve + return no `client_ledger`.
- Testes: `tests/unit/package-nudge.test.ts`, `tests/db/package-nudge.test.ts`.

## Cobrança do assinante: regras e transições (07/12, `features/billing`)

Assinatura da própria Bubbly pelo Mercado Pago (desligada por `BILLING_ENABLED`). Tabelas `billing_subscriptions`, `billing_payments`, `billing_events` (migration 0122; escrita só pelo dono do banco, `app_user` só lê).

- `rules.ts` (puro): `mapPreapprovalStatus` (authorized→active, paused→past_due, cancelled→canceled; `canceled`/`expired` nunca voltam) e `matchesPlan` (id, valor do `plans.json` no cartão, BRL e intervalo iguais).
- `apply.ts`: `applyPreapproval` e `applyAuthorizedPayment` decidem pelo objeto lido na API, uma transação por assinatura com a linha travada (`for update`), sem chamar o MP. Aviso com valor/moeda/intervalo/`external_reference` diferente = `ignored`. Troca de plano (`replaces_id`): a antiga vira `canceled` na mesma transação e `cancelOldMpId` volta para quem chamou cancelar no MP depois do commit. Pagamento: um por `mp_payment_id`; `refunded`/`charged_back` são finais (leitura atrasada não desfaz); `rejected`/devolvido põe `active`→`past_due`, `approved` põe `past_due`→`active`.
- `webhook.ts` + rota `POST /api/billing/mercadopago` (07/12): `handleBillingWebhook(req, gw, env?, now?, hooks?)`. Confere `x-signature` com `MP_BILLING_WEBHOOK_SECRET` (`verifyMpSignature` de payments) → 401; `BILLING_ENABLED` desligado → 200 `disabled` sem tocar no banco. Só os tópicos `subscription_preapproval` e `subscription_authorized_payment` agem (o resto = `ignored`); nunca confia no corpo, relê na API e aplica via `apply.ts`. Evento `billing:<tópico>:<x-request-id>` em `billing_events` (repetido já processado = `duplicate`; `processed_at` marcado ao fim). Com `MP_BILLING_COLLECTOR_ID` definido, recebedor lido (`MpPreapproval.collectorId`, para a cobrança do ciclo lê o preapproval dela) diferente = `ignored`. `cancelOldMpId` → `gw.cancelPreapproval` depois do commit (falha só é logada); `past_due` chama `hooks.notifyPastDue(tenantId)` (no-op até a Task 8). Erro inesperado (inclui índice único do apply) propaga e a rota responde 500 para o MP reenviar.
- Testes: `tests/unit/billing-rules.test.ts`, `tests/db/billing-apply.test.ts`, `tests/db/billing-webhook.test.ts`.

## Pacote com desconto e sinal + restante (10/12, migration 0133)

- **Migration `0133_package_balance`** (só aditiva): `client_packages.balance_cents` / `balance_link_at` / `balance_link_sent_at` (nulas), `payments_online.kind` ganha `'package_balance'` (check recriado) e índice parcial `client_packages_balance_due_idx`. Aplicar em produção só no merge, com OK do dono.
- **`sellPackage`** (`wallet/packages.ts`): `priceCents` substitui o preço do modelo (0 < x ≤ preço do modelo, senão `bad_price`, mapeado a `VALIDATION` em `wallet/actions.ts`). `split: { depositCents, balanceLinkAt }`: 0 < sinal < preço final; `balance_cents = preço − sinal`; com `method: "link"`, `link.chargeCents` tem de ser o sinal; método pago grava o `payment` só do sinal. `activatePaidPackage` não zera o restante. `clientPackageList` devolve `balanceCents`, `balanceLinkAt`, `balanceLinkExpired`.

- **Cobrança e pagamento do restante (10/12):** `package-link.openPackageBalanceCharge` abre a cobrança `kind = 'package_balance'` (valor = `balance_cents`, 48 h, só com pacote ativo: `awaiting_cents` nulo, não cancelado, Mercado Pago; mesma regra de reaproveitar/cancelar da do pacote, filtrando por `kind` para uma não fechar a outra). `charges.applyPackageBalancePayment`: com restante aberto grava `payment` ("Restante do pacote <nome>", `external_id = mp:<id>`), zera `balance_cents`/`balance_link_at` e devolve `package_paid`; sem restante, com o sinal ainda aguardando ou pacote cancelado vira `payment` + `credit_in` (`package_credit`); mesmo id = `duplicate`. Estorno/chargeback do restante que quitou (`reverseProviderPayment`): devolve a dívida (`balance_cents` soma o valor estornado, `balance_link_at` nulo, só em pacote não cancelado); se o pagamento tinha virado crédito, só o crédito sai. Push (`notifyOwnerOutcome`): "<Nome> pagou o restante do pacote", crédito do restante, "O pagamento do pacote/restante de <Nome> foi estornado". `packages.receivePackageBalance` ("Recebi", dinheiro/Pix/cartão fora do link) grava o `payment`, zera o restante e cancela a cobrança aberta. A página `/p/<token>` trata `package_balance` ("Restante do pacote X"; fecha se o pacote cancelou, ainda aguarda o sinal ou não tem mais restante).
- **Link do restante (10/12):** `sendPackageBalanceLinkNow` / `sendDuePackageBalanceLinks` (mesmo motor de `sendPackageLinkNow`, parametrizado; trava em `balance_link_sent_at`, agenda em `balance_link_at`, `not_pending` sem restante ou com o sinal ainda aguardando) chamado em `reminders/run.ts` junto do varredor do pacote; texto `packageBalanceLinkText`; falha deixa a agenda nula e manda push "O link do restante do pacote de <nome> não saiu". `runPaymentsSync`: cobrança `package_balance` vencida com restante aberto manda push "Restante do pacote de <nome> em aberto" (tag `restante-pacote`). Ação `packageBalanceAction` (`wallet/actions.ts`): `send` ou `received` + forma. Testes: `tests/db/package-balance`, `package-balance-link`; unit `package-balance-text`.

## Agendar vendendo o pacote (10/12)

- `createAppointment` aceita o campo `packageSale` (JSON, `PackageSalePlan` em `wallet/package-sale.ts`, lido por `parsePackageSale`: `full`/`later`/`split` x `link`/`paid`). Com plano, tudo roda no mesmo `withTenant`: `sellWithBooking` (`wallet/book-sale.ts`) trava o salão, confere link (`linkSaleBlocker`: Mercado Pago do salão + `MP_ENABLED` + cliente com telefone, senão `PAY_LINK_OFF`/`NO_PHONE`), valida o horário do link (`later`) e o do restante (`restDate`/`restTime`, opcionais; sem MP ou sem eles o restante fica "a receber", `balance_link_at` nulo), chama `sellPackage` e depois `insertAppointment({ usePackage: true, packageId })`. `packageId` faz `pickSession` olhar só esse pacote; sem cobrir os serviços agendados, `VALIDATION`. Qualquer recusa lança `RollbackWith` e nada fica gravado (pacote, sessão, horário). Promoção e presente de aniversário são ignorados com pacote.
- Depois do commit: confirmação de sempre e, com `via: "link"` e não `later`, `sendPackageLinkNow`; o retorno traz `packageLink: "sent" | "scheduled" | <falha> | null` para o toast. Falha no envio não desfaz a venda (a carteira oferece "Reenviar link").
- `wallet/sale-guards.ts` concentra `REFUSAL`, `CHECK_FAILURE` e `linkSaleBlocker` (antes locais de `wallet/actions.ts`; agora o bloqueio também exige `MP_ENABLED`). Testes: `tests/unit/package-sale.test.ts`, `tests/db/booking-package-sale.test.ts`.

## Pacote como serviço no agendar: restante na ficha, Planos e cartão (10/12, migration 0133)

A venda no agendar, o desconto e a cobrança do restante estão nas duas seções acima; aqui só o que aparece depois da venda.
- **Selo do pacote** (`wallet/ui/PackagePayBadge`, usado na ficha do cliente `ClientWallet`, em Planos `SoldPackages` e na lista de `loadClientCard`): pacote ativo com `balance_cents` > 0 mostra "R$ X a receber" um toque acima das ações, mais "Link do restante sai ter, 09/12 às 09:00 pelo WhatsApp" (`balance_link_at` ainda preenchido) ou "Link do restante vencido" (`balanceLinkExpired`). O `PayoutChip` diz por onde recebe (Mercado Pago ou chave Pix) sempre que há restante.
- **Ações** (`packageBalanceAction`, carregando/erro/sucesso com `notify`): **Mandar link do restante** só com o payout em Mercado Pago (`usePayout`) e cliente com telefone (`clientHasPhone`; em Planos vem de `listSoldPackages.hasPhone`); **Restante recebido** abre um bloco pequeno com Pix, Dinheiro ou Cartão (forma obrigatória) e só grava ao confirmar (`receivePackageBalance`). Pacote pago com restante aparece na ficha mesmo sem sessões.
- **Cartão do horário:** `sessionUseSql` ganhou `'due', cp.balance_cents`; `parseSessionUse` devolve `due` e o selo "Pelo pacote" mostra "· R$ X a receber". `listSoldPackages` devolve `balanceCents`, `balanceLinkAt`, `balanceLinkExpired`, `hasPhone`. Testes: `tests/unit/package-pay-badge.test.tsx`, `session-use.test.ts`, `tests/db/wallet-package-link.test.ts`.

## Venda de pacote por link de pagamento (09/12, migrations 0128 e 0129)

Plano: `docs/superpowers/plans/2026-12-08-venda-pacote-link-agendado.md`. Mesmo Mercado Pago do sinal (só com `MP_ENABLED` e `deposit_mode = 'mercadopago'`); sem isso a folha "Vender pacote" não mostra a forma **Link**.

- **Migrations (aplicar em produção só com OK do dono, no merge):** `0128_package_payment_link` (`client_packages.awaiting_cents` / `link_at` / `link_sent_at` / `cancelled_at`; `payments_online.appointment_id` passa a aceitar nulo e ganha `client_package_id`, com CHECK de exatamente um dos dois; `payments_online_kind_check` derrubado e recriado com `'package'`; índices `payments_online_package` e `client_packages_link_due_idx`) e `0129_package_link_grants` (`GRANT UPDATE` de coluna em `client_packages` para `app_user`). Só aditivas. A 0128 faz `DROP CONSTRAINT payments_online_kind_check` sem `IF EXISTS`: confirmar o nome no banco de produção antes.
- **Estados do pacote** (`packagePayState`, `wallet/packages.ts`): `cancelled` (`cancelled_at`), `paid` (`awaiting_cents` nulo: ativo, com `session_grant`), `scheduled` (`awaiting_cents` e `link_at` preenchidos: link ainda não saiu) e `awaiting` (`awaiting_cents` com `link_at` nulo: link enviado ou envio que falhou). Selos na ficha da cliente e em Planos (`wallet/ui/PackagePayBadge.tsx`): "Link agendado", "Aguardando pagamento", "Ativo"; ações Enviar agora, Mudar horário, Reenviar link e Cancelar venda.
- **Venda** (`wallet/actions.ts`, `sellPackage`): Link agora (abre cobrança e manda no WhatsApp na hora) ou agendado; atalhos de horário de `payments/package-link-schedule.ts` (`packageLinkShortcuts(hours, today, firstSession, now)`: ≥ 15 min à frente, dentro do expediente, "Na 1ª sessão" quando houver). Falha de envio (sem telefone, WhatsApp fora) não desfaz a venda: o pacote fica "Aguardando pagamento" com "Reenviar link".
- **Cobrança e texto:** `payments/package-link.ts` (`openPackageCharge`, `sendPackageLinkNow`, `packageLinkText`). Cobrança `kind = 'package'` vale 48 h; reenviar troca o token; trava de ~60 s contra envio duplo (worker x botão).
- **Varredor:** `sendDuePackageLinks`, chamado em `reminders/run.ts` pela fila `send-reminders` (a cada rodada, logo depois de `sendDueDepositLinks`). Respeita o silêncio da noite; WhatsApp indisponível reagenda +5 min; outras falhas deixam `link_at` nulo e mandam push "O link do pacote de <nome> não saiu".
- **Pagamento** (`charges.applyPackagePayment`, via webhook, `payStatus` e `payments-sync`): valor e conta conferidos como no sinal; `activatePaidPackage` lança o `session_grant`, o `payment` (`external_id = mp:<id>`) e define a validade a partir do dia do pagamento. **Pagamento duplicado** (outro pagamento na mesma cobrança já ativada) **ou de pacote já cancelado** vira `payment` + `credit_in` (crédito da cliente) e push à dona. Estorno anula o pagamento e o crédito ligado; as sessões já liberadas ficam (a dona decide cancelar o pacote). Mesmo `id` repetido = `duplicate`.
- **Cancelar a venda** (`packages.cancelPendingPackage`): marca `cancelled_at`, fecha a cobrança aberta (link antigo para de abrir) e devolve as sessões que horários seguravam (`releaseHeldSessions`).
- **Vender no passo "Qual serviço?" do agendamento** (`appointments/BookingSteps.tsx`, `wallet/offer-pick.ts`): com cliente escolhida, o serviço coberto por pacote à venda mostra o selo "Pacote à venda · nome · N sessões · R$"; abre `SellPackageSheet` com o modelo escolhido (inclui Link). **Sessão segura por pacote pendente (opção A):** o horário é marcado e usa a 1ª sessão mesmo com o link ainda não pago (`clientPackageList` devolve `usable` e `pending`; `left` fica 0; `sessionUseSql` conta o pacote inteiro); o cartão mostra "Pacote aguardando pagamento". Se a venda é cancelada antes de pagar, a sessão volta ao pacote, o horário perde `client_package_id` e o preço volta ao cheio (sessão paga só se o que entrou cobre o preço cheio). Venda cancelada não conta no limite "1 por cliente".
- **Riscos herdados do sinal:** envio dentro da transação (COMMIT que falha deixa link morto) e varredor que zera `link_at` antes de enviar (queda perde o envio sem aviso); recuperável por "Reenviar link". Texto do link fixo (não editável na Central).
- Testes: `tests/db/package-link-schema`, `package-link`, `payments-package`, `wallet-package-link`, `wallet-package-link-actions`, `wallet-package-pending-session`; unit `package-link-schedule`, `offer-pick`, `booking-package-offer`, `session-use`.

- **Forma de receber (chip, 10/12):** `payments/payout.ts` (`payoutOf`, mesma regra do envio: MP escolhido + `MP_ENABLED` + conta ativa, senão chave Pix) e `ui/PayoutChip.tsx` (`PayoutChip`, `usePayout`, ação `payoutAction`). Aparece onde se pede sinal/link: folha do Sinal no agendar, "Cobrar sinal" em Mensagens ao cliente, quadro do cartão (`OnlineDepositStatus`), link agendado, pacote por link, "Mandar novo link" em Pagamentos. Sem forma configurada vira aviso com atalho para `/pagamentos?aba=configurar`. Chave Pix sempre mascarada. Telas novas que pedem pagamento devem usar o mesmo chip.

## Quem recebeu (pagamentos da equipe, migration 0140)
- `client_ledger.payee` = `salon` | `professional` (padrão `salon`; `professional` só em atendimento de quem aluga; a anulação copia o do original). Crédito do cliente e sessão de pacote ficam sempre `salon`.
- Quem recebe o sinal ou o link: `payments/receiver.receiverOf`. O Movimentos do salão (`payments/statement`) não lista nem soma `professional`; quem aluga vê o dela em Meus números > Meus recebimentos (`payroll/queries.myReceiptsOf`).

## Horário fixo (13/12, migration 0136)

Em equipe (Empresa): a regra não guarda profissional. `slotProfessional` escolhe a do último atendimento da série, senão a do último da cliente, senão a primeira ativa da equipe, sempre dentro das que o pacote aceita; agenda, bloqueio, conflito e marcação usam a dela. Profissional logada só marca para cliente do recorte dela (a série fica com ela) e só muda, encerra ou resolve a série que atende. Aviso do robô: dona, gerente e quem atende.

Spec: `docs/superpowers/specs/2026-12-13-horario-fixo-design.md`. Código em `features/fixed-slots`: `rules.ts` (datas e conflito, puro), `core.ts` (banco), `run.ts` (robô), `actions.ts`, telas `SessionsChoice`, `FixedSlotForm`, `BookAllList`, `PickDaysList`, `FixedSheets`, `ClientFixedCard`. Parte da agenda: [agenda.md](agenda.md), "Horário fixo". Prints: `docs/superpowers/evidencias/horario-fixo/`.

- **Tabelas:** `fixed_slots` (a regra: cliente, pacote, serviços, dia, horário, a cada 1, 2 ou 4 semanas; `ended_at` encerra, nada é apagado; um ativo por pacote) e `fixed_slot_misses` (data não marcada: `busy`, `blocked` ou `closed`), com RLS. `appointments.fixed_slot_id` e `fixed_date`, únicos por série: dia cancelado não volta e rodar duas vezes não duplica.
- **Robô:** fila `fixed-slots` no worker, 00:20 BRT. Mantém marcadas as próximas 4 semanas (28 dias) e avisa o dono por push (dia não marcado `/clientes?c={id}&fixo=1`; pacote acabou `&renovar={modelo}`). Estúdio só leitura ou encerrado é pulado; erro num horário fixo não para os outros.
- **Ficha:** "feitas" = atendimentos concluídos; "marcadas" = ainda por concluir (`packageSessionStatus`). No saldo as duas contam como usadas; pacote sem saldo e com marcadas segue na ficha como "todas as sessões já marcadas".
- **Venda:** na ficha e em Planos, pacote com 2 ou mais sessões pergunta "Como ficam as sessões?" (Agendar depois, Agendar todas agora, Horário fixo). No agendar, não. Renovar o pacote passa o horário fixo para o novo (`relinkOnRenew`).
- **Horário escolhido entre os livres (17/12):** o campo digitado virou grade de botões (`TimeGrid`). `freeTimes` (core) / `freeTimesAction` devolvem os horários livres de cada data com a mesma agenda do `previewDates` (expediente, ocupados com intervalo, bloqueios, profissional do cliente; `slotId` não conta a própria série). No horário fixo e no "Agendar todas", a grade junta as 2 próximas datas do dia da semana; horário que some da grade vira o primeiro livre; dia sem horário avisa e não deixa fixar. Os cards das datas têm ícone de calendário e de relógio.
- **Ficha do cliente com pacote (17/12):** o link "Criar horário fixo" virou o botão "Agendar sessões do pacote" (`PackageScheduleSheet`): **Horário fixo** ou **Dias avulsos** (`PickDaysList`: próximos 28 dias com horário livre, toca no dia, escolhe o horário, até as sessões que faltam; salva por `bookAllAction`). Prints: `docs/evidencias/horario-fixo-padroniza/`.
- **Regras:**
  1. Pacote acabou: o horário fixo continua, o dono recebe um push para renovar e os próximos entram "a pagar" no preço normal.
  2. Cada horário usa 1 sessão (`pickSession`). Renovado o pacote do mesmo cliente, os futuros da série sem pacote e sem nada pago ganham a sessão.
  3. Bloqueio, fora do expediente ou ocupado: não marca e avisa uma vez (Escolher outro ou Pular). Feriado só mostra "Confira" na prévia; o robô marca.
  4. Sem sinal. Lembrete de 24h e menu 1/2/3 seguem normais.
  5. Uma única mensagem de WhatsApp ao cliente ao criar, com as datas. O robô não manda mensagem de agendamento.
  6. Mexer em um dia só não muda a série; dia cancelado não é recriado.
  7. Encerrar pergunta se cancela os futuros já marcados (padrão sim, sem aviso ao cliente).
- **Testes:** `tests/db/fixed-slots*.test.ts`, `tests/unit/fixed-slots-*.test.ts(x)`.
