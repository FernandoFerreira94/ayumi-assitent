# Clientes (cadastro e importação)

Atualizado em 07/12/2026 (main em #384).

**Em linguagem simples:** é o cadastro das clientes: buscar enquanto digita, ver a ficha (visitas, faltas, crédito, pacotes, aniversário), conversar no WhatsApp, importar contatos do celular, Google ou arquivo e saber quem está sumida para chamar de volta. A cliente pode não ter telefone, e a profissional manda parabéns (ou deixa automático às 9h) com um presente de desconto.


**Finalidade:** lista das clientes do estúdio com busca enquanto digita, cartão com histórico/resumo e conversa, e importação de contatos (Google Contatos, arquivo `.vcf`/`.csv`, iCloud via vCard exportado e, no app da loja, a agenda do celular).

## Arquivos
- `features/clients/actions.ts`: `createClient`, `updateClient`, `deleteClient`, `loadClientCard`.
- `features/clients/core.ts`: `insertClient`, `searchClients`, `updateClientRow`, `deleteClientRow`, `clientSummary`.
- UI: `ClientRow.tsx` (cartão grande, abre conversa), `ClientSearch.tsx` (troca `?q=` sem Enter/reload), `NewClientSheet.tsx`.
- `features/contacts/*`: `parse.ts` (vCard/CSV, dedup por telefone), `google.ts` (People API; 401/403 = reconectar), `core.markExisting`/`importClients(tx, tenantId, list, createdBy?)` (importação feita pela profissional grava `created_by_professional_id` = ela e as importadas entram na lista dela), `actions.previewFromFile`/`previewFromGoogle`/`previewFromDevice`/`importSelected`, `ImportSheet.tsx`. Agenda do celular: `features/native/device-contacts*` (plugin `@capacitor-community/contacts`; botão só aparece com o plugin no APK); `NewClientSheet` tem "Escolher da agenda do celular". iPhone fora do app da loja (Safari/PWA): link de texto "Como exportar os contatos do iPhone" abre o passo a passo do .vcf (`contacts/iphone-guide.tsx`, StepGuide de 6 passos); no app da loja no iPhone, permissão negada mostra o "Como liberar". Quem mostra o quê: `contacts/platform.ts` (`contactsHelpFor`). Nome ou telefone mudado no Google Contatos: faixa "N contatos mudaram no Google" no topo de Clientes (`contacts/GoogleChanges.tsx`), regras em [google.md](google.md). Arquivo > 2 MB = `FILE_TOO_LARGE` (cliente e servidor); `serverActions.bodySizeLimit` = 3mb no `next.config.ts`.
- Tela: `app/(app)/clientes`.

## Dados
- `clients` (nome, telefone E.164 **opcional** e único por estúdio, `instagram` opcional, e-mail só vindo de importação). E-mail recebe o convite do Google Agenda.
- `clients.created_by_professional_id` (0079, `on delete set null`): a profissional que cadastrou. `createClient` grava `ownAgendaId(me)` (login de profissional); dona e gerente gravam null. Importação de contatos não grava (é da dona). Usado no recorte "clientes da profissional" (ver abaixo).

## Ligações
- **Usa:** appointments (resumo/histórico), messaging (conversa no cartão), google (token para contatos).
- **Usado por:** appointments (seletor `LetterPicker`, `loadBookingOptions`), messaging/inbound (acha a cliente pelo telefone: `replies.phoneCandidates`), reminders.

## Cuidados
- Telefone sempre por `lib/phone.ts`; a resposta do WhatsApp só casa com a cliente se o telefone estiver normalizado.
- Nomes curto/completo aparecem nas mensagens (primeiro nome).
- Excluir cliente com agendamentos: confira o efeito em agenda e financeiro.
- Testes: `tests/e2e/clientes.spec.ts`, `tests/e2e/retorno.spec.ts`, `tests/db/contacts.test.ts`.
- **Tour da página** (`PageTourGate id="clientes"`): alvos `data-tour="cli-trazer"` (Importar/Novo) e `cli-busca`. Não abre em link com `q`, `f`, `p`, `c` ou `trazer`; parâmetro novo que abra folha ou filtro entra no `quiet`. E2e: `tour-paginas.spec.ts`.

## Retorno e histórico no cartão (16/11)
- `clients/core.clientSummary` traz `history` (últimas `HISTORY` = 5 visitas concluídas + 1 para o intervalo) e `ret` (retorno da visita mais recente, se tem `return_due_on` e não tem "Não precisa"). `actions.loadClientCard` monta o texto com `returns/rules.visitHistory` ("após N dias", "1ª visita", média "volta a cada ~N dias") e só mostra o retorno se a cliente não tem próximo horário.
- "Ver horários" fecha o cartão e abre `returns/ReturnPrompt` (sem o "Atendimento concluído"/Desfazer). O cartão agora rola (`max-h` + `overflow-y-auto`).

## Para chamar (16/11)
- Topo de `/clientes` (só sem busca): `clients/core.listDueReturns` = última visita concluída de cada cliente com `return_due_on` de hoje−30 a hoje+7, sem "Não precisa", sem horário futuro e sem anonimizada; mais atrasada primeiro (até 50). `returns/DueReturns.tsx` mostra 4 e "Ver todas".
- Balão abre a `ChatSheet` com `initialText` (convite pronto, a dona edita e envia: nada sai sozinho). "Horários" abre o `ReturnPrompt`.

## Exclusão (LGPD, 13/11)
- `clients/core.deleteClientRow`: sem agendamento apaga; com histórico **anonimiza** (`name = "Cliente removida"`, `phone_e164 = anon:<id>`, sem e-mail/observações, conversa apagada, `anonymized_at`). Atendimentos ficam para o financeiro.
- `searchClients` esconde anonimizadas (lista e seletores). A porta da Evolution recusa telefone que não seja `+dígitos`, então ninguém recebe mensagem para `anon:`.
- Migration `0033_client_anonymize.sql`.

## Desktop (18/11)

- `/clientes` com `PageShell wide`. A partir de 1024 px (`ClientsDesk`, `useIsDesk`): tocar no nome **escolhe** a cliente e a ficha fica aberta ao lado (`ClientPanel`, mesmo miolo da folha: `ClientCardContent` + `useClientCard` exportados de `ClientRow.tsx`); sem ninguém escolhida, o lado mostra o resumo (total, sumidas, novas, para chamar). Abaixo de 1024 px nada muda (folha como antes).
- Filtros `?f=sumidas|fieis|novas` (`clients/filters.ts`, puro e testado): sumidas = 60+ dias sem vir e sem horário marcado; mais fiéis = top 20 por visitas; novas = cadastro nos últimos 30 dias. Números por cliente em `core.clientStats` (um `group by` em `appointments`); a linha mostra "N visitas · última há X dias" só no desktop.
- Aniversariantes ficou de fora aqui; entrou na onda 1 (ver "Aniversário" abaixo, 07/12).
- 19/11 (carteira PR 3): a ficha mostra "Crédito no salão" com extrato e Devolver (`wallet/ClientWallet.tsx`; `loadClientCard` traz `wallet`). Ver [carteira.md](carteira.md).
- 19/11 (carteira PR 4): a ficha mostra "Pacotes" (sessões que restam, validade) e Vender pacote. Ver [carteira.md](carteira.md).

## Histórico completo (23/11)

- **Falta/cancelamento (03/12):** o card mostra o resultado no próprio item: "Você ficou com o sinal: R$ X", "R$ Y virou crédito" e "Perdeu a sessão do pacote"/"A sessão voltou". Vem da soma do extrato por atendimento (`history.ts`, `retainedCents`, `creditInCents`, `sessionBack`); sem linha solta no Tudo.
- Botão **Histórico** na ficha (ao lado de Conversar; celular, tablet e desktop) abre `clients/HistorySheet.tsx` por cima (folha aninhada no celular, painel à direita no desktop), com fundo opaco para leitura longa.
- **Resumo no topo** (`history.clientHistorySummary`): atendimentos concluídos, faltas e gasto em números grandes; "Comparece em N%" (`attendanceRate` = concluídos ÷ concluídos + faltas), última visita, cancelamentos, cliente desde, próximo horário, plano ativo (sessões que restam, via `clientPackageList`) e crédito (`walletBalance`).
- **Linha do tempo** (`history.clientHistoryPage`), mais novo primeiro, agrupada por mês, 20 por vez (cursor `instante|id`, botão "Ver mais antigos" + carregamento ao rolar). Junta três fontes sem duplicar regra: atendimentos (todos os status, com pago via `paidCentsSql`, plano/promoção/desconto/observação), vendas de pacote (`client_packages`) e dinheiro do extrato (`client_ledger`, sem as anulações e o movimento anulado).
- **Filtros:** Tudo (atendimentos + pacotes + dinheiro avulso, isto é, sem atendimento e sem pacote) · Atendimentos · Planos (vendas + atendimentos que usaram pacote) · Pagamentos (todo dinheiro, inclusive sinal e venda de pacote) · Faltas (`no_show`).
- Regras puras e textos em `clients/history-rules.ts` (status, cor, "Sinal R$ X · falta R$ Y", nome do movimento: Sinal/Pagamento/Pagou o pacote X/Virou crédito…). Ação `actions.loadClientHistory(id, filtro, cursor)`: resumo só na 1ª página; cliente de outro salão = `NOT_FOUND` (RLS).
- Sem migration. "Remarcou" não tem registro próprio no banco (só o status "Pediu para remarcar"); se quiser no histórico, precisa de log de eventos.
- Testes: `tests/unit/client-history.test.ts`, `tests/db/client-history.test.ts` (filtros, paginação sem pular, anulação, isolamento), `tests/e2e/historico.spec.ts`.

## Total de clientes (25/11)

- Topo de `/clientes` (celular e desktop): `clients/ClientCount.tsx` mostra o total em destaque ("128 clientes no total"); com busca ou filtro vira "12 de 128 clientes".
- `clients/core.countClients`: um `count(*)` sem as anonimizadas; o salão vem do RLS (`withTenant`). O tile "Clientes" do resumo no desktop usa o mesmo número.
- Testes: `tests/db/tenancy.test.ts` (isolamento + anonimizada), `tests/e2e/clientes.spec.ts`.

## Seleção e exclusão em lote (25/11)

- Botão **Selecionar** no topo (celular e desktop) liga o modo seleção (`clients/BulkSelect.tsx`: `BulkProvider`, `SelectButton`, `BulkHeader`, `BulkBar`). Cada linha vira um marcador (`ClientRow` com `role="checkbox"`, sem deslizar nem abrir ficha); "Selecionar todas (N)" vale para a lista de agora (busca/filtro); escolhidas que saem da lista pela busca não são excluídas.
- A barra de ações entra no lugar da barra de abas (`html[data-select] .tabbar` no globals.css); no desktop fica presa embaixo da coluna da lista. Ações em `ACTIONS` (hoje só Excluir).
- Confirmação em folha: `actions.previewDeleteClients` → `core.bulkDeletePreview` (quantas saem de vez, quantas têm histórico e viram "Cliente removida", quantas têm horário marcado; o horário fica na agenda, sem lembrete). Exclusão: `actions.deleteClients` → `core.deleteClientRows`, cada cliente num savepoint com a mesma regra de `deleteClientRow`; devolve `{removed, anonymized, failed}`. Até `BULK_DELETE_MAX` = 200 por chamada (`clients/schema.ts`); a tela manda em partes.
- **Sem limite de 200:** `searchClients` traz todas (lista, filtros e seletores do agendar). As seções por letra usam `content-visibility: auto` para não desenhar o que está fora da tela.
- Testes: `tests/db/clients-delete.test.ts` (lote + outro salão), `tests/e2e/clientes.spec.ts`.

## Cliente sem telefone e Instagram (30/11)

- Migration `0070_client_optional_phone.sql`: `phone_e164` aceita null (o único por estúdio continua; nulls não colidem) e coluna `instagram` (o @ sem arroba). `clients/schema.ts`: telefone vazio = sem telefone; `normalizeInstagram` aceita "@maria", "maria" ou o link do perfil.
- Telas: `ContactFields.tsx` (`PhoneField` "WhatsApp (opcional)" com dica, `InstagramField` com @ desenhado) na Nova cliente e no Editar. Lista mostra telefone, senão `@insta`, senão "Sem WhatsApp" (`contactHint`); ficha mostra `ContactLine` (telefone ou "Sem WhatsApp" · @ com link · e-mail). Busca acha pelo @. Para exibir telefone guardado use `lib/phone.phoneLabel` (null/`anon:` = "").
- Sem telefone nada tenta sair: lembrete e 2º aviso não reservam o horário (`phone_e164 is null` junto do SAIR em `reminders/core` e `nudge`), mensagem do agendamento/cancelamento/sinal = pulada, remarcação devolve `no_phone` (toast "Sem WhatsApp"), mensagem manual = `NO_PHONE`. `ChatSheet` com `phone=""` mostra a conversa antiga e troca o campo por um aviso. Agendar: seletor mostra "Sem WhatsApp", resumo troca a prévia por aviso e "Pedir à cliente" diz para combinar o Pix por fora; card/edição escondem "Avisar a cliente no WhatsApp".
- Importação (vCard/CSV/Google/agenda) continua exigindo telefone: é a chave de duplicidade.
- Testes: `tests/unit/clients-schema.test.ts`, `tests/db/client-no-phone.test.ts`, `tests/e2e/clientes.spec.ts`.
- 30/11: campo E-mail saiu das folhas Nova cliente e Editar (pedido do usuário). `updateClientRow` só mexe no e-mail se vier no input, então o que já está salvo (e o convite do Google Agenda) continua.
- 30/11 (agendar): `NewClientSheet` aceita uso controlado (`open`/`onOpenChange`, `nested`, `trigger={false}`, `onCreated(id)`). Na folha de agendar (`NewAppointmentSheet`): link **"Nova cliente"** no passo "Para quem?" (`BookingSteps.onNewClient`) e botão "Nova cliente" no estado sem clientes; ao salvar recarrega `loadBookingOptions`, a cliente já vem escolhida e o fluxo pula para o serviço. Teste: `tests/e2e/agendamento.spec.ts`.

## Clientes da profissional (segmento 1, Task 4)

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
- O bloco "Clientes dela" fica no perfil da profissional (`team/TeamProfile.tsx`), não na folha de edição.
- Na folha da Equipe, "atende no salão" conta os mesmos clientes da lista (`servedCounts`): atendimento não cancelado com ela ou cadastro dela, sem excluídos.
- A profissional traz os próprios contatos (nada pré-marcado); o cliente grava `brought_from` e o compartilhamento soma o total. Pedido, recusa e desligar: ver [equipe.md](equipe.md).

## Aniversário (07/12, onda 1)

- **Dado:** migration `0110_client_birthday.sql`: `clients.birth_day` e `birth_month` (smallint, anuláveis, sem ano). CHECK: os dois nulos ou os dois preenchidos, dia válido para o mês (29/02 aceito). Anonimizar a cliente (`deleteClientRow`) zera os dois.
- **Regras puras** em `clients/birthday-rules.ts` (sem banco, seguro para o bundle do navegador; `birthday.ts` reexporta): `parseBirthday("dd/mm")` (vazio = `undefined`, inválido = `null`), `toBirthday(dia, mês)` (valida números vindos de vCard/Google/celular) e `birthdayOn(b, "YYYY-MM-DD")`: quem faz 29/02 comemora em 28/02 nos anos não bissextos.
- **Consulta:** `clients/birthday.listBirthdays(tx, from, days)` devolve `{ id, name, phoneE164 | null, date }` por data e nome; **nunca** inclui anonimizada; cliente sem telefone vem com `phoneE164: null` (a tela mostra sem o botão de parabéns e o automático não envia). Vale a janela `from .. from+days-1`, com virada de ano.
- **Cadastro:** `clientInput.birthday` ("dd/mm", erro "Data inválida") vira `ClientInput.birthday`. `insertClient` grava; `updateClientRow` só mexe se o input trouxer aniversário (mesma regra do e-mail), então editar sem preencher não apaga.
- **Importação:** `contacts/parse` lê `BDAY` do vCard (`--MMDD`, `--MM-DD`, `YYYYMMDD`, `YYYY-MM-DD`); `contacts/google` pede `birthdays` e usa `date.day/month` (só ano é ignorado); `native/device-contacts-core` leva `birthday` do plugin. `Candidate.birthday` passa pela prévia e por `importSelected`; `contacts/core.importClients` grava só em cliente nova ou que ainda não tem aniversário (nunca sobrescreve).
- Testes: `tests/unit/client-birthday.test.ts`, `tests/db/client-birthday.test.ts`, `tests/unit/contacts.test.ts`, `tests/unit/device-contacts.test.ts`. Tela: ver abaixo.

### Aniversário na tela (07/12, Task 3)

- **Campo** "Aniversário (opcional)" (`ContactFields.BirthdayField`, máscara dd/mm) em Nova cliente e Editar. **Apagar o campo na edição tira o aniversário**: o formulário de edição sempre envia `birthday`; vazio vira `ClientInput.clearBirthday` (a ação `updateClient` decide; `updateClientRow` zera dia e mês). Importação e sem o campo no input continuam sem apagar.
- **Ficha:** linha "🎂 05/03" e botão "Mandar parabéns" (só com WhatsApp) que abre a `ChatSheet` com `congratsText` pronto: a dona revisa e envia, nada sai sozinho. `Client.birthday`/`Client.congrats` vêm de `clientes/page.tsx`.
- **Painel:** `BirthdayBox` (servidor, `birthday-data.loadBirthdays`: hoje + próximos 7 dias) → `BirthdayChip`: chip de vidro "🎂 Hoje: Ana, Bia" que **só existe se alguém faz aniversário hoje**; toque abre a folha com hoje e próximos dias, cada linha com "Parabéns" (sem WhatsApp: "Sem WhatsApp"). Aparece só no dia de hoje, celular e desktop (não passa por `loadDashboard`).
- **Textos:** `birthday-text.ts` (`congratsText`, `formatBirthday`, `firstName`). Atalho "Aniversários" na ficha de Clientes (listagem completa) ainda não foi feito: o chip já cobre os próximos 7 dias.
- Testes: `tests/unit/birthday-text.test.ts`, `tests/db/client-birthday.test.ts` (limpar), `tests/e2e/clientes.spec.ts` (chip, parabéns pronto, apagar).

### Presente de aniversário (07/12, onda 1, Task 4)

- **Ideia:** a dona liga uma oferta em Ajustes > Mensagens > Aniversário (% de 5 a 50, validade de 7 a 90 dias). Ao abrir o **Parabéns** (chip do Painel ou "Mandar parabéns" na ficha), a cliente ganha 1 presente no ano: o parabéns já cita o desconto ("Como presente, você tem 15% de desconto no próximo serviço até 04/01. É só agendar 💜") e o próximo agendamento dela sai com o desconto.
- **Dados** (migration `0111_birthday_gift.sql`; o plano dizia 0101, a pasta já passava de 0110): `tenants.birthday_offer_pct` (null = desligado), `birthday_offer_days` (padrão 30), `birthday_auto_send` (só a coluna; o job das 9h é a Task 5); tabela `birthday_gifts` (RLS por estabelecimento, `UNIQUE (tenant_id, client_id, year)`, `pct` e `valid_until` gravados na criação, `appointment_id` = horário que usa o presente agora); `appointments.birthday_gift_id`.
- **Código:** `clients/birthday-gift-rules.ts` (puro: `giftOffCents`, `giftValidUntil`, `parseOffer`, faixas), `clients/birthday-gift.ts` (`ensureGift`, `pickBirthdayGift`, `claimGift`, `syncGiftWithStatus`, `giftTextResolver`), `clients/birthday-actions.ts` (`grantBirthdayGift`, `loadBirthdayGift`, `saveBirthdayOffer`), `clients/BirthdayOfferCard.tsx` (Ajustes > Mensagens, entra pelo `extra` da Central), `birthday-text.congratsText(nome, salão, gift?)`.
- **Quando nasce o presente:** `ensureGift` roda ao **abrir** a conversa de parabéns (`ChatSheet.onOpenChange`, no chip e na ficha), uma vez por ano; abrir e não enviar também autoriza (a dona é quem decide mandar). Mudar a oferta depois não altera o que já foi dado; oferta desligada não cria presente novo, mas os já dados continuam valendo. O texto pronto vem de `giftTextResolver` (o do ano, se livre e dentro da validade; sem presente ainda, a oferta de hoje); a linha "Desconto de 15% autorizado por você" aparece por pessoa no chip.
- **Aplicação:** ver [agenda.md](agenda.md) (Presente no agendamento).
- Testes: `tests/unit/birthday-gift.test.ts`, `tests/db/birthday-gift.test.ts`.
- **Conferência no servidor (pós-review):** `grantBirthdayGift` só cria o presente se a cliente faz aniversário hoje (`giftBlock` + `birthdayOn`, 29/02 incluído) e não está anonimizada; senão devolve `NOT_FOUND` ou `NOT_BIRTHDAY`. Na folha de agendar, `useGift` volta a ligado ao trocar de cliente.

### Parabéns automático às 9h (07/12, onda 1, Task 5)

- **Job:** fila `birthdays` do worker (`0 12 * * *` = 9h BRT), `clients/birthday-run.runBirthdays(portFor, now)`. Só salões com `tenants.birthday_auto_send` ligado (padrão desligado; a chave fica no card Aniversário em Ajustes > Mensagens (`saveBirthdayAutoSend`)) e WhatsApp conectado. Fora de 9h-20h (Brasília) não envia nada.
- **Quem recebe:** aniversário hoje (`birthdayOn`, 29/02 vale em 28/02), com telefone, sem `opted_out_at`, não anonimizada. O texto é o `congratsText`; com oferta ligada, `ensureGift` cria o presente do ano e o texto o cita.
- **Idempotência:** migration `0112_birthday_sends.sql` (o plano dizia 0102): `birthday_sends` (id, tenant_id, client_id, year, sent_at, status `sending|sent|failed`, `UNIQUE birthday_sends_client_year`). A linha é reservada (INSERT ... ON CONFLICT DO NOTHING, commit) **antes** de enviar; rodar 2x ou dois workers = 1 envio. Queda entre reservar e enviar deixa `sending` sem reenvio (prefere não mandar a mandar em dobro). Falha **não** tenta de novo no dia (`failed`).
- **Registro:** envio via `sendDirect`; grava em `messages` (`kind: reminder`, `out`) para os tiques, como os lembretes.
- **Sino:** `failed` de hoje vira "Não consegui mandar parabéns para Ana" (`listFailedBirthdays` + `birthdayFailAvisos`, toque abre a conversa; some no dia seguinte).
- Teste: `tests/db/birthday-run.test.ts`. Redeploy do worker é automático no merge.

### Link "complete seu cadastro" (07/12, onda 1, Task 6)

- **Ideia:** com a chave "Pedir o aniversário no 1º agendamento" ligada (Ajustes > Mensagens > Aniversário, padrão desligada, `tenants.profile_link_on`), a mensagem de agendamento do **1º agendamento** de um cliente **sem aniversário** e com WhatsApp ganha a linha "Quer receber um mimo no seu aniversário? Complete aqui: {link}" (antes do 1/2/3 quando a mensagem vale como 1º aviso). A prévia da folha de mensagens mostra "(link do cadastro)".
- **Dados** (migration `0113_profile_links.sql`; o plano dizia 0103): `client_profile_links` (só o SHA-256 do token; 60 dias; `used_at`; FK composta tenant+cliente, RLS por estabelecimento) e `profile_link_attempts` (freio por IP: hash do IP + hora, **sem tenant**, de propósito: a página é pública). `tenants.profile_link_on` com `GRANT UPDATE`.
- **Código:** `clients/profile-link-rules.ts` (puro: `shouldAskProfile`, `profileLine`, `parseProfileInput`, validade e hora do freio), `clients/profile-link.ts` (`createProfileLink`, `profileUrlFor` = confere o "1º agendamento" e cria o link, nunca derruba o envio; `loadProfileView`; `saveProfile`), `clients/ProfileForm.tsx`, página `app/c/[token]/page.tsx`, rota `app/api/c/[token]/route.ts` (POST), ação `birthday-actions.saveProfileLink`.
- **Regras:** link usado reabre para corrigir até vencer; cliente anonimizada = link inexistente (404); só mexe em nome e aniversário (nunca telefone); 11ª tentativa do mesmo IP na hora = `LINK_RATE_LIMITED` (429); vencido = `EXPIRED` (410). Os dois códigos novos estão em `lib/errors.ts`. Dado do cliente só pelo tenant do link (`withTenant`); leitura do link por hash usa `getDb()` como a página de sinal (`/p/`).
- **Rota pública:** `/c/` liberada no `proxy.ts` (`/api` já fica fora do matcher). Ver [plataforma.md](plataforma.md) e [whatsapp.md](whatsapp.md).
- Testes: `tests/unit/profile-link.test.ts`, `tests/db/profile-link.test.ts`, `tests/e2e/perfil-cliente.spec.ts`.

### Lista de espera na ficha (08/12, onda 2)
- A linha "Lista de espera" da ficha (`clientWaitlist`) só mostra entrada `waiting`; ao agendar pelo aviso do sino (`waitlistEntryId`) a entrada vira `booked` e a linha some. Detalhe do fluxo em agenda.md ("Agendar pela lista de espera"). Índices `waitlist_entries_client` e `waitlist_entries_one_waiting` (migration 0125) agora também no `schema.ts`.
- Entrar na lista pela ficha (09/12): sem entrada valendo, a mesma linha mostra "Colocar na lista" e abre o `WaitlistSheet` com os serviços à venda (`listBookable`) para escolher; o da última visita concluída (`clientSummary.lastServiceId`) já vem marcado se ainda estiver à venda (`initialServiceIds` em `waitlist/rules.ts`). Cliente nova começa sem serviço. Sem banco novo. Pelo Agendar continua igual (serviço fixo, só em dia lotado).
