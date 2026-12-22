# Carteira · Página Planos

Parte da ficha [Carteira](../carteira.md).

## Página Planos

- **Tudo de pacote e promoção num lugar só:** `/planos` (menu lateral, menu do avatar e `NAV_ITEMS`, ícone `planos`). Topo com 4 números (clientes com pacote em uso, sessões a usar, pacotes à venda, promoções valendo; `plan-views.planTotals`), botão **Vender pacote** (`SoldPackages.SellFromPlans` → `SellPackageSheet` com `clients`: pergunta "Para quem?" com busca na mesma folha) e "Como funciona".
- **Abas** (`PlansTabs`, `?aba=pacotes|promocoes`, troca sem recarregar e grava na URL): **Clientes** (`SoldPackages`: cada pacote vendido com N restam de M, barra de usadas, validade, próximo horário e "Ver ficha"; Acabando no topo; Acabou/Venceu em "Encerrados"; dados de `packages.listSoldPackages`, grupos de `plan-views.groupSold`/`soldState`), **Pacotes** (`PackageTemplates`) e **Promoções** (`DiscountPromos`).
- **Ajustes > Pagamentos** ficou só com as regras e um atalho "Pacotes e promoções → Planos"; `?aba=pacotes` redireciona para `/planos?aba=pacotes`. `PaymentsTabs` saiu. Ações de pacote/promoção revalidam `/planos`.
- **Estado vazio** (`wallet/PlansSetup`): sem serviço, a página mostra só o aviso "Cadastre um serviço primeiro" com o botão que abre `NewServiceSheet`; com serviço e sem cliente, mostra o aviso "Cadastre uma cliente" (`NewClientSheet` com `label`) e esconde "Vender pacote". Criar serviço ou cliente revalida `/planos`, e o aviso some sozinho.

## Desativar, editar e excluir em Planos

- **Desativar nunca exclui.** Pacote e promoção ganharam o mesmo controle (`OfferControls.tsx`): selo de situação com ponto + texto (**Ativo/Ativa**, Agendado, **Desativado**, **Vencido** = passou do fim do período, **Esgotado** = chegou no limite), lista com os ativos em cima e "Fora do ar" embaixo (sempre à vista, cartão tracejado), frase "o que acontece" por situação. Desativar/Reativar = `paused` (`promotionControlAction`, só `pause`/`resume`; o "Encerrar" saiu). Reativar promoção limpa também o antigo `ended_at`, que agora conta como desativada em `promotionStatus`. Fora do ar não aparece em Vender pacote nem no agendar (filtro `status === "running"` de antes).
- **Editar:** promoção usa o mesmo passo a passo de criar já preenchido (`NewPromotionSheet` com `edit`, `updatePromotionAction` → `promotions.updatePromotion`): desconto, serviços, período, limite e nome; quem já agendou guarda o desconto em R$ no próprio atendimento. Pacote edita só nome, período e limite (`EditTemplateSheet`, `updatePackageTemplateAction` → `packages.updateTemplate`, `rules.parseOfferEdit`); sessões e preço não, porque o pacote vendido é cópia. Vencido mostra "Editar datas".
- **Excluir** à parte, em folha que só libera ao digitar "excluir" (`components/ui/TypeToConfirmSheet`, o mesmo do Excluir minha conta; a ação confere a palavra de novo, `rules.isDeleteWord`). `deleteOfferAction` (no `lockTenant`): **nunca usado** (sem `client_packages` / sem agendamento nenhum, nem cancelado, com a promoção) = `DELETE`; **já vendido/usado** = sai da lista e para de valer, mas a linha fica (pacote `active = false`; promoção `deleted_at`, migration 0062), então as sessões de quem comprou e o desconto de quem agendou continuam. Resultado `DeleteOutcome` = `deleted` | `archived` muda o toast.
- **Migration 0062:** `promotions.deleted_at`; GRANT UPDATE nas colunas editáveis das duas tabelas e GRANT DELETE nelas.

- Período de promoção e validade do pacote usam `components/ui/DateRangeField` (par de datas no calendário redondo do `DateField`, sem `<input type="date">`; o fim não aceita dia antes do início), em `wallet/PackageSheets` (07/12, #368). No agendar, o passo **Qual serviço?** mostra "Pacote ativo · nome · N sessões" nos serviços cobertos por pacote da cliente com sessão sobrando e dentro da validade (`BookingSteps`).

## Escopo por profissional

Migration 0138.

Spec: `docs/superpowers/arquivo/specs/2026-12-13-planos-por-profissional-design.md`. Puro em `features/wallet/offer-scope.ts` (`Scope` null = salão todo); quem pode em `offer-actor.ts`.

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
