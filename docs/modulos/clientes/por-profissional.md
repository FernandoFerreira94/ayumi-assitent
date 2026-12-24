# Clientes · Por profissional

Parte da ficha [Clientes](../clientes.md).

## Clientes da profissional

- Recorte em `clients/scope.ts` (regra de app; a RLS segue por salão): `clientScope(professionalId)` = cliente com algum atendimento com ela **ou** `created_by_professional_id` = ela. `scopeFor(tx, actor)`: dona e gerente = sem recorte; profissional = a dela, a não ser que Recursos > "profissional vê todas as clientes" (`tenant_features.professional_sees_all_clients`) esteja ligado. Login `professional` sem profissional ligada segue o `ownAgendaId` (sem recorte). `inClientScope(tx, id, scopeId)` para o card/conversa; `scope-server.clientScopeOf(me)` para páginas (dona e gerente nem abrem transação).
- Onde vale: `/clientes` (`searchClients(tx, q, scopeId)`, `countClients(tx, scopeId)`, `listDueReturns(..., scopeId)`; `clientStats(tx, now, ownAgendaId)` conta só os atendimentos com ela), seletor de cliente do agendar (`loadBookingOptions`, `DaySchedule clientScopeId`), sino (`messaging/store.listUnread(tx, scopeId)`), conversa (`loadConversation`, `loadChatClient`, `sendClientMessage` = `NOT_ALLOWED` fora do recorte), card e histórico (`loadClientCard`, `loadClientHistory` = `NOT_ALLOWED` fora do recorte).
- Telefone completo no agendar: com recorte e a busca com o telefone completo de uma cliente de fora (`fullPhoneOf`: 10 ou 11 dígitos; com 12 ou 13 começando por 55, o 55 do país sai), `searchClients` devolve também essa cliente com `outsideScope: true` e só id, nome e telefone (o resto vazio). Ação `appointments/actions.searchBookingClients(q)` (a tela que a chama espera a prancha). A lista de `/clientes` descarta as `outsideScope`.
- Histórico de cada uma: `clientSummary(tx, id, now, professionalId?)` e `history.ts` (`HistoryView { professionalId?, salonMoney }`): profissional vê só os atendimentos com ela e o gasto com ela; gerente e profissional não veem crédito no salão, venda de pacote nem dinheiro avulso (só o dinheiro de atendimento que veem). Gerente não vê o gasto da cliente (`spentCents`/`spent` null: a ficha e o Histórico escondem o quadro "gastou"). No Histórico a gerente não recebe nenhum valor (`history.seesVisitMoney` = dona ou profissional): preço, pago, desconto, extra e sinal saem null dos atendimentos, as linhas de pagamento nem são consultadas e o filtro "Pagamentos" some (`summary.payments`). A profissional mantém os valores dos atendimentos dela (`finance.own`). O Painel da profissional usa `clientSummary` com o recorte dela. Carteira da ficha: só a dona (`ClientCard.salonMoney`); fora dela o servidor não consulta nem manda. Pacotes: todos veem as sessões (sem preço, que nunca sai do servidor); "Vender pacote" só a dona (`ClientPackages canSell`).
- Salão de uma pessoa: dona sem recorte = mesmas consultas e mesmas linhas (teste).
- Profissional sem nenhuma cliente no recorte (acabou de entrar): `/clientes` mostra "Nenhuma cliente sua ainda" com o botão Agendar (`filters.emptyClientsCopy`, decisão b da prancha; teste `tests/unit/clients-empty.test.ts`). Dona e gerente: igual a antes.
- Ligar "Profissional vê todos os clientes" fica em Ajustes > Recursos (`saveFeatures`, ver `equipe.md`); e2e em `tests/e2e/equipe.spec.ts`.
- Cuidados: "não respondeu" do sino (`listNoReplies`) e "Para chamar" do Painel (`loadDashboard`) ainda são do salão para a profissional.
- Teste: `tests/db/clients-professional.test.ts`.

## Quem atende e contatos da profissional (Empresa)
- Lista e ficha mostram quem atende cada cliente (`features/clients/serves.ts`), com filtro `?p=` para dona e gerente. Só em salão com 2+ profissionais ativas.
- O bloco "Clientes" (`team/ProClientsBlock.tsx`) abre em folha pela linha "Clientes" da ficha (`team/TeamProfile.tsx`), não na folha de edição.
- Na folha da Equipe, "atende no salão" conta os mesmos clientes da lista (`servedCounts`): atendimento não cancelado com ela ou cadastro dela, sem excluídos.
- A profissional traz os próprios contatos (nada pré-marcado); o cliente grava `brought_from` e o compartilhamento soma o total. Pedido, recusa e desligar: ver [equipe.md](../equipe.md).
