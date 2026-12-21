# Equipe (profissionais e papéis)

**Finalidade:** quem atende no salão e o que cada login pode fazer. Individual = salão com 1 profissional; Empresa = várias. Plano em `docs/superpowers/plans/2026-11-15-pagamentos-planos-empresa.md` (Bloco A).

## Tabela e papéis (migration 0073)
- `professionals` (`tenant_id`, `display_name`, `color`, `active`, `position`, campos de calendário copiados de `tenants`: `calendar_token_hash`, `calendar_hide_names`, `icloud_calendar_url`). RLS `tenant_isolation`, como as demais. Pode não ter login.
- `memberships.professional_id` aponta para a profissional (null para quem não atende, como admin).
- `memberships.role`: `owner` | `admin` | `professional` (antigo `staff` virou `professional`).
- Uma pessoa, um salão: índice único `memberships(user_id)` (D6). A migration não apaga vínculo: se alguém tiver 2, ela aborta com "pessoa ligada a mais de um salão: resolver antes" e o caso é resolvido à mão.
- Backfill: 1 profissional por salão com o nome da dona (`owner_name`, senão nome do usuário, senão nome do salão).

## Cuidados
- Campos de calendário continuam em `tenants` só até a limpeza; desde a A4 o link .ics, "ocultar nomes" e "assinado" são lidos e gravados em `professionals` (as colunas de `tenants` ficam paradas). O iCloud continua por salão (`icloud_calendars`).
- Novo cadastro sem convite (`team/invite-accept.createOwnStudio`) cria o estabelecimento sem nome (quem pergunta é o primeiro acesso), a profissional da dona (nome dela) e o vínculo de dona já ligado a ela, num comando só. A migration 0077 liga as donas que ficaram sem profissional (cadastros entre a 0073 e esta mudança) à padrão do salão; não toma a profissional de outro login e não apaga nada (teste `tests/db/owner-professional-link.test.ts`).

## Clientes por profissional (migration 0142)
- `contact_shares` guarda, por profissional: `none | requested | shared | declined | stopped`, quando foi pedido e quantos clientes ela trouxe. `clients.brought_from` = device | google | file.
- Regras em `features/contacts/share.ts` e `share-actions.ts`: a dona pede 1 vez por 7 dias (`TOO_SOON`), só com login ligado (`NO_LOGIN`); desligado em Meu perfil não recebe mais pedido (`SHARING_STOPPED`). Recusar um pedido avisa a dona por push.
- Telas: folha da profissional em Equipe (`team/ProClientsBlock`, só dona), sino e folha `/clientes?trazer=1`, passo "Trazer clientes" do primeiro acesso (profissional em salão com 2+ ativas) e cartão em Meu perfil (`contacts/ShareCard`).

## Próximas tasks que estendem
- Limite de pessoas pelo plano: feito em 16/12 (`features/billing/seats.ts#assertSeatAvailable`, ver "Vagas pelo plano").

## Gerente com acesso restrito (segmento 1, Task 2)
- Gerente (`admin`) = equipe (convidar, horários), agenda de todas, clientes e serviços. Sem dinheiro do salão nem Ajustes do salão. Matriz acima.
- Telas (`access.ts`, `HIDDEN_FOR_ADMIN`): não abre `/financeiro`, `/planos`, `/ajustes/whatsapp`, `/ajustes/mensagens`, `/ajustes/pagamentos`, `/recursos`. Abre `/agendamentos`, `/servicos`, `/vagas`, `/equipe`, `/ajustes/expediente`. A profissional também não abre `/recursos`.
- `canSeeMoney(role)` (só owner): `loadDashboard(tenantId, date, professionalId?, seeMoney)` devolve `week`/`month` null e `next.spentCents` null para a gerente (mesmo caminho da profissional; o Painel não monta `DeskKpis`); `/servicos` não manda a receita do mês (`ServicesCatalog showRevenue`), só a contagem.
- Trocar o papel de quem já entrou: `team/actions.setMemberRole(userId, "admin" | "professional" | "reception", professionalId?)`, só a dona (`team.terms`). Papel de dona nunca muda (`FORBIDDEN`); login de outro salão = `NOT_FOUND`. Gerente mantém a profissional que tinha (ou null). Voltar a profissional exige uma profissional ativa do salão que nenhum outro login use (a que já tinha ou `professionalId`), senão `VALIDATION`. Regra em `core.planMemberRole` (lê `professionals` no `withTenant`); a escrita em `memberships` (sem RLS) é `membership.writeMemberRole`, com `tenant_id` e `role <> 'owner'` no próprio UPDATE. Tela: Papel na folha da profissional (Task 6).
- Ganhos do dia no topo do Painel (`DayHero`): `canSeeDayMoney(role)` (dona e profissional, que vê os dela); para a gerente o servidor manda `receivedCents`/`forecastCents` null e a caixa de ganhos (com o olhinho) não aparece. Fato da mascote "recebido no mês": `loadMascotFacts(tenantId, now, seeMoney)` nem consulta o mês e devolve `monthReceivedCents: null` fora da dona. Ficha da cliente: `ClientCard.salonMoney` (só dona); fora dela a carteira nem é consultada e a seção Carteira não aparece. Pacotes: dona, gerente e profissional vendem (no agendar e na ficha) e enviam/reenviam o link; a profissional só para cliente do recorte dela. Fora da dona, pacote pago vai sem valor; o pendente vai com o preço da venda (sem valor pago nem restante) e sem "Cancelar venda" (`ClientPackages salonMoney`).
- Controles do salão que recusam fora da dona não aparecem (`access.canEditSalon` = `salon.settings`, `canSkipReturn` = `finance.salon`): Ajustes > Calendários sem a direção "Trazer do iPhone" (iCloud; `CalendarsBody`/`IphoneCalendarBody salonSettings|icloud`, nem consulta `icloud_calendars`; também no primeiro acesso); Ajustes > Notificações sem a Localização do salão (`NotificationsBody salonSettings`); `/perfil` só com a mascote (sem dados, endereço, exportar e excluir; excluir exige `salon.delete`); `/clientes` Importar sem "Do Google Contatos" (`ImportSheet google`); folha do retorno sem "Não precisa" (`loadReturnSuggestions` manda `canSkip`). Vale para gerente e profissional; a dona igual a antes. Nenhuma é uma linha inteira de Ajustes, então `HIDDEN_FOR_ADMIN` não mudou.
- Testes: `tests/unit/permissions.test.ts`, `tests/unit/team-access.test.ts`, `tests/unit/wallet-permissions.test.ts`, `tests/unit/day-hero.test.tsx`, `tests/unit/contacts-iphone.test.tsx`, `tests/db/return-skip-role.test.ts`, `tests/db/member-role.test.ts`, `tests/db/dashboard-professional.test.ts`, `tests/db/clients-professional.test.ts`.

## Agenda por profissional (migration 0074, task A2)
- `appointments`, `working_hours`, `slot_lists` ganham `professional_id` (NOT NULL); `blocks.professional_id` null = salão todo. Detalhes e cuidados em `agenda.md`.
- Sobreposição de horários por profissional; índices `(professional_id, starts_at)`.
- Profissional padrão = a primeira **ativa** (`active desc, position, created_at`) em `default_professional_id`, `first_professional_of` e `firstProfessionalId`: se a dona se desativa e fica só a Bia, agendamentos, expediente, bloqueios e Google vão para a Bia (teste `tests/db/default-professional-active.test.ts`).
- Trigger de default: insert sem profissional entra na primeira do salão (cria uma se não houver), então cadastro novo e testes antigos seguem sem passar profissional. Helper TS: `features/team/professional.ts` (`defaultProfessionalId`, `firstProfessionalId`).
- Backfill da 0074 cria profissional para salões criados depois da 0073 e liga as linhas existentes à primeira de cada salão.

## Permissões (task A3)
- `requireTenant()` devolve `{ userId, userName, userEmail, tenantId, role, professionalId }`, lidos de `memberships` por `features/team/membership.ts` (`membershipOf`).
- `features/team/permissions.ts`: `can(role, action, { ownProfessionalId, targetProfessionalId })` pura; `canAs(actor, action, alvo?)` para as actions; `ownAgendaId(actor)` devolve a profissional do login só para o papel `professional` (owner/admin seguem a profissional padrão, como antes).
- Ações: `agenda.edit` (alvo = dona da agenda; null = salão todo), `clients.manage`, `services.manage`, `finance.salon`, `finance.own`, `salon.settings`, `calendar.own`, `team.manage`, `team.terms` (vínculo, comissão, onde cai o dinheiro, papel de quem já entrou), `salon.features` (Ajustes > Recursos), `billing.manage`, `salon.delete`.
- Matriz (segmento 1): owner tudo; admin (Gerente) só `team.manage`, `agenda.edit` (qualquer alvo), `clients.manage`, `services.manage`, `finance.own` e `calendar.own` (sem `finance.salon`, `salon.settings`, `team.terms`, `salon.features`, `billing.manage`, `salon.delete`); professional (D5) só `agenda.edit`/`finance.own`/`calendar.own` do próprio alvo e `clients.manage`.
- Erro de recusa: `FORBIDDEN` no catálogo.
- `features/team/guard.ts` (`mayEditAppointments`, `mayEditBlock`, `mayEditSlotList`) lê a dona do registro no banco, dentro do `withTenant`, nunca do input. Id inexistente passa e o core responde `NOT_ALLOWED`.
- Onde há checagem: agenda (criar/remarcar/editar/editar detalhes/pagamento/status/vários status/`retrySync`), bloqueios, expediente e listas de vagas (`agenda.edit`); despesas, despesas fixas e categorias (`finance.salon`); serviços (`services.manage`); Ajustes do salão (perfil, endereço, cadastro inicial do salão), WhatsApp, calendários, Google, importar contatos do Google, mensagens, avisos de teste, localização, IA, exportar dados (`salon.settings`); excluir conta (`salon.delete`). Profissional que cria atendimento/bloqueio/expediente/lista grava na agenda dela.
- Sem checagem de propósito: clientes, conversa do WhatsApp, sino, push do próprio aparelho, leituras (agenda, vagas, calendário). Telas por papel: ver A6 abaixo.
- Carteira, pacotes e promoções (`features/wallet/actions.ts`: ajustes de pagamento, estorno de crédito, criar/editar/apagar/pausar pacote e promoção, restante do pacote, cancelar venda) e pular retorno (`features/returns/actions.ts`) exigem `finance.salon` (só a dona desde o segmento 1), como o Financeiro. As leituras (`loadRunningPromotions`, `loadClientPackages`, `loadPackageTemplates`, `loadPromotions`) seguem abertas: o agendar da profissional usa. Teste: `tests/unit/wallet-permissions.test.ts`. As telas desses itens ainda aparecem para a profissional (o servidor recusa com `FORBIDDEN`). Vender pacote e enviar o link não entram nessa regra (ver Gerente, acima).
- Testes: `tests/unit/permissions.test.ts` (matriz) e `tests/db/professional-isolation.test.ts`.

## Revisão da Empresa (PR 441)
- Login de profissional desativada, ou sem profissional ligada, não entra (`membershipOf` devolve null). Dona e gerente entram mesmo se deixaram de atender. Depois da limpeza dos 90 dias o vínculo fica sem `professional_id` (`billing/purge`), então só a dona e a gerente chegam à "Conta encerrada".
- Só a dona: conectar o Mercado Pago (rotas `connect`/`callback`), modo do sinal, cartão, desconectar, produtos e estoque (`salon.settings`), presente e oferta de aniversário (`salon.settings`), meta do mês, restante do pacote e cancelar venda (`finance.salon`).
- Profissional não age no que é de outra: cobrança do sinal e do restante, concluir com produtos, mensagens do atendimento (`features/team/appointment-access.mayActOnAppointment`), foto na conversa, editar e excluir cliente fora do recorte.
- Remarcar usa expediente e ocupação da profissional do atendimento (`loadRescheduleOptions`).
- Contatos do Google: a profissional só liga, atualiza, é avisada e responde sobre clientes do recorte dela (`features/clients/all-in-scope`).
- Pacotes com o #436 (regra provisória): vender e enviar o link = dona, gerente e profissional (cliente do recorte; pacote do salão todo ou que a inclua, com ou sem a chave). Restante e cancelar venda = dona, e a profissional com a chave nas vendas só dela. Criar oferta segue o #436.
- Agendar (`loadClientPackages`): fora da dona, o pacote pago vai sem preço ("Coberto pelo pacote"); o pendente leva o preço da venda.
- Teste: `tests/unit/empresa-review.test.ts`.

## Calendários por profissional (task A4, migration 0076)
- Google e link do iPhone (.ics) são de cada profissional. Quem gerencia é a profissional do login; owner/admin sem profissional ligada usam a padrão do salão (`features/team/professional.ts`: `calendarProfessionalId(me)`).
- Google: a conta Google do login ligado à profissional (`memberships.professional_id`). Profissional sem login, ou com login sem Google, não sincroniza e não dá erro. Dona sem vínculo (cadastro novo) vale pela profissional padrão.
- 0076: `professionals.calendar_fetched_at` ("assinado no iPhone"), copiada de `tenants.calendar_fetched_at` quando o link é o mesmo.
- iCloud continua do salão (ver `calendario-iphone.md`, "Por profissional").
- Desde a A6, criar/desligar link, ocultar nomes e desconectar Google exigem `calendar.own` com alvo = a profissional do calendário: a profissional gerencia o próprio; owner/admin, o da padrão do salão. O iCloud (do salão) segue com `salon.settings`.

## Avisos e push por profissional (task A5)
- Push de atendimento (resposta da cliente no WhatsApp e "não respondeu") vai ao login da profissional do atendimento mais dona/admin (`push/recipients.ts`, `team/membership.membersOf`). Conversa sem atendimento: só dona/admin.
- Sinal pago (merge da main, 03/12): o push do comprovante lido pela IA (`deposit-proofs/core`) e o do Mercado Pago (`payments/notify`) seguem a mesma regra (`push/recipients-server.appointmentRecipientsOf`, chamado fora do `withTenant`). Teste: `tests/db/payment-push-team.test.ts`.
- Comprovante do sinal (#311): a profissional vê e resolve só os dos atendimentos dela; dona e gerente, todos (detalhes em `lembretes.md`).
- Avisos do dia: dona/admin recebem o resumo do salão; profissional o da própria agenda (e só se trabalha no dia). Detalhes em `avisos-push.md`.
- Chave `{profissional}` nos textos de WhatsApp (agendamento, 1º e 2º aviso), vazia no salão com uma só profissional ativa (`reminders/text.professionalLabel`). Chip na Central de mensagens.
- Cuidado: login com papel `professional` sem profissional ligada (o antigo `staff`) não recebe push de atendimento nem aviso do dia.

## Equipe, convite e telas por papel (task A6, migration 0075)
- Tela `/equipe` (`team.manage`: dona e gerente): lista, adiciona, renomeia, desativa e reativa profissionais (`features/team/TeamList.tsx`, `actions.ts`, regras em `core.ts`). Desativar com atendimentos futuros exige destino: passar para outra profissional ou cancelar (o histórico fica); nunca desativa a última ativa (`LAST_PROFESSIONAL`). Atendimentos mexidos são ressincronizados no Google (`syncAppointmentSafe`).
- Convite: `team_invites` (RLS por salão, só o hash do token, vale 7 dias, uso único; `email` opcional: preenchido, só a conta daquele e-mail aceita). Dona convida profissional ou gerente; gerente só convida profissional. Link `/convite/<token>` (público, `proxy.ts` libera `/convite/`).
- **Entrada sempre explícita** (`features/team/invite-accept.ts`): o cadastro nunca põe a conta num salão. Sem login, a página mostra salão e papel e leva ao Google ou ao e-mail (`startInvite` grava o token no cookie httpOnly `bubbly_invite`, 1 h). O convite válido no cookie dispensa ALLOWED_EMAILS (hook `user.create.before` e `/sign-up/email`) e faz o `user.create.after` (`onUserCreated`) não criar estúdio, só isso. Depois do login, `/entrar` (e `requireTenant` de conta sem salão) leva a `/convite/<token>`, que pergunta "Entrar na equipe de <salão>?". **Entrar na equipe** = `confirmInvite` → `acceptInvite` → `accept_team_invite` (confere de novo: existe, não usado, não expirado, e-mail igual, conta sem salão; erros `INVITE_INVALID|EXPIRED|USED|EMAIL|HAS_SALON`). **Agora não** = `declineInvite`: conta sem salão ganha o estúdio próprio (se o e-mail pode usar o app; senão a conta é desfeita). Os dois tiram o cookie. Conta que já tem salão vê `INVITE_HAS_SALON` (uma pessoa, um salão).
- Cuidado: quem cria a conta por e-mail com convite e confirma o e-mail depois de 1 h (cookie vencido) fica sem salão e cai no `NOT_ALLOWED`; basta abrir o link do convite de novo.
- O vínculo criado pelo convite já nasce com `onboarding_done_at` preenchido: a entrada `/primeiro-acesso` (0053) é a configuração do salão, que já existe; quem entra por convite vai direto à agenda (o tour continua).
- Migration 0075 também cria funções SECURITY DEFINER (search_path fixo, sem PUBLIC, só app_user) para leituras sem salão ativo: `feed_owner_by_token_hash` (feed anônimo), `first_professional_of` (Google), `team_invite_preview`, `accept_team_invite`. `professionals` tem FORCE RLS. A marca "assinado" do feed (`markCalendarFetched`) grava por `withTenant` no salão da dona do link.
- Telas por papel (`features/team/access.ts`, `canOpenPath`): profissional não abre `/financeiro`, `/planos` (sem a chave de ofertas), `/agendamentos`, `/servicos`, `/vagas`, `/ajustes/whatsapp`, `/ajustes/mensagens`, `/ajustes/pagamentos`, `/equipe`, `/recursos` e `/gestao` (`/gestao` vai para `/meus-numeros`; as outras redirecionam via `requireTenantFor` para `/agenda`; TabBar, SideNav e AppMenu escondem o item; Ajustes esconde as linhas em `settings/summary.tsx`). `ServicesCatalog readOnly` continua para quem não edita serviços. Expediente lê e grava a agenda da própria profissional (`ownAgendaId`).
- Calendário da profissional: sem visão de ano (`canOpenYearView`; `?v=ano` redireciona ao mês de hoje e o mês não tem "voltar para o ano"); mês, mini mês e expediente leem só a agenda dela (`loadYearDays(tx, ano, ownAgendaId)`, também em `calendarYear`).
- Painel do desktop da profissional: `loadDashboard(tenantId, date, professionalId)` filtra atendimentos, bloqueios, expediente, próxima cliente, semana e ano por ela; `week`/`month` vêm null (as caixas de números não aparecem) e "Já gastou" some. "Para chamar" só com os retornos cuja última visita foi com ela (`listDueReturns(..., professionalId)`); o sino "não respondeu" só com os atendimentos dela (`listNoReplies(tx, now, ownAgendaId(me))`). Teste: `tests/db/professional-calls.test.ts`. Dona e gerente: igual a antes. Teste: `tests/db/dashboard-professional.test.ts`.
- Pendências da profissional: `listPendencias(tx, now, google, professionalId?)` com `ownAgendaId(me)` na tela `/pendencias` (o "Concluir todos" manda só os ids dela), no cartão do Painel (`loadDashboard`) e no número do menu (`shellStatus(tenantId, professionalId, ownAgenda)` vindo de `menu-data.ts`). Dona e admin chamam sem o argumento e veem o salão todo. O aviso push de pendências (`notifyPendencias`) continua do salão e não vai para profissionais. Teste: `tests/db/pendencias-professional.test.ts`.
- Testes: `tests/unit/invite.test.ts`, `tests/unit/team-access.test.ts`, `tests/db/team-invites.test.ts` (banco descartável `assist_mig0075_test`), `tests/e2e/equipe.spec.ts` (dona adiciona e convida; a profissional confirma o convite e vê só a própria agenda, sem "Todas" e sem Financeiro; a dona segue vendo o salão todo).

## Recursos do salão e plano (segmento 1, Task 3, migration 0079)
- `tenant_features` (uma linha por salão, RLS `tenant_isolation` + FORCE): `commission_enabled`, `professional_sees_all_clients` (padrão false). Sem linha = padrões. `features/salon/features.ts`: `getFeatures(tx)` (além do RLS, filtra `tenant_id = app.tenant_id`: quem passa por cima do RLS não lê outro salão), `setFeatures(tx, patch)` (upsert parcial no salão ativo), `DEFAULT_FEATURES`.
- `tenants.plan` (`individual` | `empresa`, padrão individual, sem trava até a cobrança) e `tenants.addon_agenda_automatica` (ligado à mão no /admin). `app_user` só tem `UPDATE (plan)`.
- **Vagas pelo plano** (16/12): criar e reativar profissional passam por `billing/seats.ts#assertSeatAvailable`, na mesma transação e com a linha de `tenants` travada. Conta profissional **ativa**, não login: Individual 1; Empresa 3, 6 ou 10 pela faixa assinada (sem assinatura, 10); com descida agendada vale o menor (`seat-limit.ts`). Cheio devolve `BILLING_SEATS_FULL` com o limite em `field`. Quem já passou do limite não perde ninguém, só não adiciona. O plano **não muda mais sozinho** na 2ª ativa. Na tela, `SeatUpgradeSheet` (17/12) abre por cima de "Adicionar pessoa" e de "Reativar profissional": Individual mostra as faixas do Empresa (de graça com a cobrança desligada ou em cortesia, via `setFreePlanAction`, e o cadastro se repete com o mesmo nome; com cobrança, leva a `planSheetHref` da faixa); Empresa cheio oferece a próxima faixa; 10 vagas manda falar com o suporte. Gerente só vê o recado para a dona. A página `/equipe` passa `billingOn` (chave ligada e sem cortesia). Nos e2e o salão nasce no Empresa (opção `plano` do fixture).
- `/admin/uso` mostra a coluna Plano (só leitura, `usage-rules.planLabel`).
- Testes: `tests/db/tenant-features.test.ts`, `tests/db/migration-0079.test.ts` (banco descartável `assist_mig0079_test`).

## Vínculo e comissão (segmento 1, Task 5, migration 0080)
- Colunas em `professionals`: `bond` (`employee` | `partner` | `rent`, padrão employee), `commission_pct` e `salon_pct` (`numeric(5,2)`, 0 a 100), `salary_cents` e `rent_cents` (≥ 0), `rent_period` (`day` | `week` | `month`), `payout_to` (`salon` | `professional`, padrão salon), `terms_saved_at` (gravado por `saveTerms`; passo a passo do Empresa). Quem já existia ficou funcionária, sem comissão, dinheiro no salão.
- Regras puras em `team/terms.ts`: `validateTerms` (só os campos do vínculo escolhido ficam; parceria exige `salonPct`; aluguel exige valor > 0 e período; `payoutTo: "professional"` = `NEEDS_MERCADO_PAGO` até o segmento 5; erro de campo = `VALIDATION` com `field`), `shareOf` (parte da profissional com `Math.round`, o salão fica com o resto: funcionária = comissão %, parceira = 100 − % do salão, aluguel = 100%), `rentDue(terms, dias, [início, fim)?)` (valor x dias, semanas ISO ou meses distintos com atendimento; com o período, dia e mês contam só os dias dentro dele e cada semana ISO é do mês da sua quinta-feira, `isoThursday`, então a semana que cruza o mês é cobrada uma vez só).
- Para a folha da equipe: `team/commission-server.loadCommissions(tenantId, "YYYY-MM", professionalId?)` (lê a profissional da dona fora da transação, `ownerProfessionalOf`, e a deixa fora da lista; pedida pelo id, vem).
- `team/commission.commissionsForMonth(tx, "YYYY-MM", professionalId?, ownerProfessionalId?)` (limites do mês em Brasília via `finance/period.monthRange`; é o que a folha "Este mês" usa) e `commissionsInRange(tx, [from, to), professionalId?)` (instantes com limites no fuso do salão, nunca em UTC): uma consulta agrupada por profissional (ativas + quem teve atendimento no período). Recebido = `paidCentsOf` dos concluídos + soma dos `retained` das faltas (sinal retido entra na base). Cancelado não entra. Dias trabalhados (aluguel) = dias com atendimento **concluído** (falta não conta: decisão da revisão), `distinct date(starts_at at time zone 'America/Sao_Paulo')`, lidos com 7 dias de folga em cada ponta para a semana do aluguel achar a quinta dela. Saldo: dinheiro no salão = parte dela − aluguel; dinheiro na conta dela = −(parte do salão + aluguel). `direction` pelo sinal do saldo (`pay_professional` ≥ 0). Salário só informativo. O mês inteiro usa o vínculo atual (sem histórico).
- `team/actions.saveTerms(professionalId, terms)`: só a dona (`team.terms`); profissional de outro salão = `NOT_FOUND` (RLS). Tela: Vínculo na folha da profissional (Task 6). `tenant_features.commission_enabled` não trava o cálculo: a tela decide se mostra.
- Testes: `tests/unit/terms.test.ts`, `tests/db/commission.test.ts`, `tests/db/migration-0080.test.ts` (banco descartável `assist_mig0080_test`).

## Calendário do salão (segmento 1, Task 9, migration 0081)
- `tenant_features.owner_calendar_all` (padrão true; `Features.ownerCalendarAll`): o Google e o link do iPhone da dona recebem os atendimentos de todas. Detalhes em `google.md` e `calendario-iphone.md`.

## Matriz de papéis (segmento 1)
| | Dona | Gerente | Profissional |
|---|---|---|---|
| Agenda | todas | todas | só a dela |
| Clientes | todas | todas | as dela (atendeu ou cadastrou); todas com Recursos > "Profissional vê todos os clientes" |
| Serviços | edita, com receita | edita, sem receita (decisão a da prancha) | "Meus serviços": Aluguel edita os próprios; CLT/Parceria só vê |
| Equipe | tudo, com papel, vínculo e mês | nome, cor, horários, convite de profissional | não abre |
| Financeiro, Planos, Pagamentos, WhatsApp, Mensagens | sim | não | não |
| Recursos do salão | sim | não | não |

## Folha da profissional (segmento 1, Task 6)
- `/equipe`: `TeamList.tsx` (lista com resumo e perfil, ver "Lista com resumo e perfil") e `ProfessionalSheet.tsx` (folha de edição; painel à direita no desktop via `AdaptiveSheet`). Selos: Dona roxo, Profissional verde, Gerente âmbar, Pendente cinza (`RoleBadge`); bolinha com as iniciais na cor (`Dot`, cores de `services/catalog.SERVICE_COLORS`). Gerente ou recepção sem profissional ligada aparece na lista como "não atende", com o selo do papel (nome vem de `membersOf`, que agora traz `user.name`).
- Folha: Nome e Cor, Horários (resumo; "Editar" abre o `HoursForm` dela), e só para a dona e fora da própria dona: Papel (com login ligado; `setMemberRole`), Vínculo (cada um abre os próprios campos: funcionária = salário + comissão %, parceira = % do salão com "fica com X%", aluguel = valor com máscara + período), Onde cai o dinheiro (conta da profissional desabilitada até o Mercado Pago) e "Este mês (mês)" (número grande: roxo a pagar, verde a receber; linhas por vínculo; comissão desligada = convite para Recursos). Trocar o vínculo mostra o aviso "recalcula o mês inteiro" e o toast de salvar repete. Um Salvar grava só o que mudou: `renameProfessional(id, { name, color? })` (sem `color` a cor fica), `setMemberRole`, `saveTerms`.
- O servidor só manda `terms`, `userId` e `month` para a dona (`team.terms`); o mês vem de `loadCommissions` (também com a comissão desligada, por causa do recebido; a linha da própria dona é pedida pelo id). `CommissionRow.workedDays` (dias com atendimento concluído dentro do período) alimenta "Dias trabalhados".
- Horários de outra profissional: `hours/actions.saveWorkingHours` aceita `professional-id` só de quem tem `team.manage` (dona e gerente) e confere que a profissional é do salão (RLS; senão `NOT_FOUND`). A profissional continua só com o dela.
- Testes: `tests/unit/professional-sheet.test.tsx`, `tests/db/team-sheet-actions.test.ts`, `tests/db/commission.test.ts`.

## Recursos do salão: tela (segmento 1, Task 7)
- `/recursos` (só a dona: `requireTenantFor` + `salon.features`): `salon/FeaturesPanel.tsx` (plano no topo, interruptores Comissão automática, Profissional vê todos os clientes e Calendário do salão, com toast; erro volta o interruptor; IA no WhatsApp leva a `/ajustes/mensagens#ia`; lista "em breve" sem interruptor). Ação `salon/actions.saveFeatures(patch)` (zod estrito: só os três campos booleanos; `FORBIDDEN` fora da dona). Desde o 2A não há linha em Ajustes: entra pelo menu (grupo Gestão, selo Admin com equipe), pelo passo a passo e pelo atalho da Gestão.
- Ajustes > Calendários da dona com 2+ profissionais ativas: cartão "Calendário do salão" (`salon/SalonCalendarChoice.tsx`, Todo o salão / Só os meus = `ownerCalendarAll`). Salão de uma pessoa não vê o cartão. Trocar a escolha não ressincroniza o que já está no Google: vale para os próximos atendimentos e os alterados (texto embaixo do interruptor e do cartão, `SALON_CALENDAR_NOTE`).
- Testes: `tests/unit/features-panel.test.tsx`, `tests/unit/features-actions.test.ts`, `tests/unit/salon-calendar-choice.test.tsx`, `tests/unit/settings-sections.test.ts`.

## Passo a passo da equipe (segmento 1, Task 10, migration 0082)
- `tenant_features.features_seen_at` (abriu ou salvou Recursos, `markFeaturesSeen`), `team_setup_dismissed_at` ("Fazer depois", `team/actions.dismissTeamSetup`, só a dona). A coluna `works_with_team` ficou sem uso: toda conta nova começa no Individual. `salon/features.getSetupFlags`/`setSetupFlags`.
- Regra pura `team/setup-checklist.setupState(facts)`: 7 passos na ordem da prancha (adicionar, convites, horários, papel e vínculo, recursos, calendário, WhatsApp). Convite e vínculo contam as outras profissionais ativas (a dona não se convida nem se paga); horários, todas as ativas (linha em `working_hours`). `show` = dona, plano Empresa, não dispensado e não terminado.
- Leitura `team/setup-checklist-server.teamSetupState(actor)` (difere da assinatura do plano, `teamSetupState(tx)`: `memberships`, plano e Google são lidos fora da transação do salão, regra I1). Gerente e profissional nem consultam; salão individual para antes do Google/WhatsApp.
- Tela: `TeamSetupCard` ("Monte sua equipe", N de 7, próximo em destaque, cada passo abre a tela certa) via `TeamSetupSlot` no Painel (hoje, só dona) e no topo de `/equipe`. Primeiro acesso, passo Salão: "Você trabalha sozinha ou com equipe?" (opcional; sem resposta nada é gravado; `saveOnboardingSalon` campo `team` = `solo` | `team`).
- Testes: `tests/unit/setup-checklist.test.ts`, `tests/unit/team-setup-card.test.tsx`, `tests/unit/entry-salon-team.test.tsx`, `tests/db/setup-checklist.test.ts`, `tests/db/migration-0082.test.ts` (banco descartável `assist_mig0082_test`).

## Gaveta dos Próximos por profissional (04/12)
- No Painel do celular, com 2+ profissionais ativas, a gaveta separa por profissional (chips e blocos; detalhes em `agenda.md`). Papéis: profissional vê só a dela, sem chips (`agendaScope` sem opções); gerente vê todas, sem o "Já gastou" (`canSeeMoney` false → `spentCents` null em todos os grupos); dona vê tudo.

## e2e do segmento 1
- `tests/e2e/equipe.spec.ts`: a dona convida uma gerente (ela vê a agenda de todas e não abre `/financeiro` nem `/recursos`; na Equipe, sem vínculo nem valores); a profissional vê só as clientes dela e, com o recurso ligado pela dona, todas; a dona liga a comissão, define a Bia como parceira com 30% e vê "Este mês".

## Equipe e Recursos fora de Ajustes (segmento 2A)
- Rotas: `app/(app)/equipe` e `app/(app)/recursos` (mesmas páginas de antes). `/ajustes/equipe` e `/ajustes/recursos` só redirecionam, preservando a query (passo a passo, push e favoritos antigos). Ajustes ficou só para configurar; acompanhar a equipe é a Gestão ([gestao.md](gestao.md)).
- Menu por intenção (`nav-items.navFor`): Equipe e Recursos no grupo Gestão; com 2+ ativas a dona vê o selo Admin em Recursos (e Financeiro, Planos). A gerente vê Equipe; a profissional, nenhum dos dois.
- `/equipe?p=<id>` abre o perfil do profissional (a `TeamList` lê o `?p=` ao montar); é o destino de "Vínculo e comissão" na folha da Gestão.
- e2e: `tests/e2e/equipe.spec.ts` chega à Equipe pelo menu do avatar e confere `/ajustes/equipe?x=1` → `/equipe?x=1`; a gerente em `/recursos` cai em `/agenda`. Ajudantes em `tests/e2e/salao.ts`.

## Textos neutros (03/12, merge da main)
- Seguem a main (#302/#305): masculino genérico e sem "a profissional/ela". Vínculos na tela: **Vínculo CLT** (`employee`, linha "CLT · 10%"), **Parceria** (`partner`, "Parceria · estabelecimento 30%"; o subtítulo mantém "Salão-Parceiro", nome da Lei 13.352) e **Aluguel de espaço** (`rent`). Filtro da agenda "Todos / por profissional", convite "Você recebeu um convite!", entrada "Você trabalha só ou com equipe?". Identificadores e enums não mudaram.

## Período do fechamento e "Como recebe" (segmento 2B, Task 3, migration 0100)
- `tenant_features.payroll_period` (`weekly` | `biweekly` | `semimonthly` | `monthly`, padrão mensal) e `payroll_anchor` (segunda de partida da quinzena de 2 semanas). `Features.payrollPeriod/payrollAnchor` em `salon/features.ts`; `setPayrollConfig` zera a âncora fora do `biweekly` e, sem âncora, grava a segunda da semana atual.
- Action `setPayrollPeriod(kind, anchor?)` em `salon/actions.ts` (`payroll.manage`, só a dona; grava mesmo com a comissão desligada). Tela: linha "Fechamento da equipe" em Recursos (`salon/PayrollPeriodRow.tsx`, folha com as 4 opções), só com a comissão ligada.
- `professionals.payout_method/payout_details`: regra pura em `team/payout.ts` (`validatePayout`: Pix 1–140, transferência e outro exigem detalhe até 200, dinheiro grava null). `savePayout` (`payroll.manage`) e `listPayouts`/`writePayout` em `team/core.ts`. A folha da profissional ganha a seção "Como recebe" e o perfil na Equipe a linha "Como recebe", só para a dona: o servidor não manda o dado à gerente.
- LGPD: "Baixar meus dados" ganhou a planilha `equipe` (nome, como recebe, dados de pagamento); o dado some com a profissional/conta pela cascata do salão (desativar uma profissional só a esconde, o dado fica).
- Testes: `tests/unit/payout.test.ts`, `tests/db/payroll-config.test.ts`.

## Fechamento e "Como recebe" (segmento 2B)
- A folha da profissional na Equipe tem "Como recebe" (Pix, dinheiro, transferência, outro; só a dona vê). O período do fechamento fica em Recursos > "Fechamento da equipe". Quem fecha e paga: [fechamento.md](fechamento.md).
- e2e do fluxo completo: `tests/e2e/fechamento.spec.ts`.

## Main atualizada na Empresa (10/12, PR `claude/empresa-merge-main`)
- A `claude/empresa` recebeu a main inteira (até a 0135). Base do merge: `1af0195e` (#361), o último ponto da main que a Empresa já tinha; o `merge-base` do git (`64e88e77`) enganava e faria o git tratar como "apagado pela Empresa" tudo da main entre #365 e #371 (reserva aguardando pagamento, lista de espera etc.).
- Reserva (`claimReservedSlot`/`overlapping`/`findReservedConflict`, `appointments/core.ts`) recebe `professionalId`: só a reserva da mesma profissional segura o horário (a trava `appointments_no_overlap` da 0074 também é por profissional). `bookingSlots` devolve `reserved` e aceita `professionalId`.
- `messages.kind`: as migrations 0120 (`promo`) e 0134 (`waitlist`) trocam o mesmo CHECK; as duas passaram a aceitar os dois valores, porque 0134 já está em produção e a 0120 roda depois dela.
- Ações de escrita da main (`writableOrReadOnly`) ganharam as checagens de papel (`canAs`) onde a Empresa já tinha; o objeto devolvido traz `role` e `professionalId` (mesmo de `requireTenant`).
- Ajustes: `settingsGroups(f, role)` agora recebe também `online` (Agendamento online) e `plan` (assinatura).
- Papel nas ações vindas da main: `billing/*`, `savePublicSettings`, `togglePublicBooking` e `savePackageNudge` = só a dona (`billing.manage` / `salon.settings`); aprovar/recusar pedido do link e lista de espera = dona e gerente (`agenda.edit`). Ações públicas (`/s/[slug]`) não têm login (o salão vem do slug) e as de admin do Bubbly seguem com `requireAdmin`. Receita (`saveRecipeAction`) já checava `canEditRecipe`; fichas ficam liberadas a quem gerencia clientes.
- Desconectar o Google de uma profissional apaga os blocos dela; os vínculos cliente-contato (`clients.google_*`, do salão, sem coluna de profissional) só são esquecidos quando não resta nenhuma conta Google no salão.

## Folha da profissional: "Como trabalha" (pagamentos da equipe)
- Só a dona vê: vínculo (Funcionária, Parceira, Aluguel do espaço), "Pagar a cada" (`setProfessionalPeriod`; escolher o padrão do salão grava null; só com a comissão ligada), "Cliente paga em" e "Como recebe". No aluguel: aviso de privacidade e "Este mês" sem o "Recebido" (o faturamento é dela). Os valores nem saem do servidor: `team/commission.monthSummaryOf` manda `receivedCents`, `professionalCents` e `salonCents` como null no aluguel (a tabela da Equipe mostra "—").
- "Cliente paga em" usa `team/payout.ownPixKey`, a mesma regra de `payments/receiver.receiverOf`: aluguel com Pix em "Como recebe" = Pix dela; o resto = conta do salão.
- `saveMyPix(chave)`: quem aluga grava a própria chave em Meus números (`payroll.own`, profissional do login, só vínculo `rent`, chave reconhecida por `wallet/pix-brcode.normalizePixKey`). Nos outros vínculos "Como recebe" é só da dona (`savePayout`).


## Recepção (13/12, migration 0139)
- Papel `reception` em `memberships.role` e `team_invites.role`; profissional ligada é opcional ("Também atende clientes"). Cor teal `#0f8b8d`.
- Pode: agenda de todas (criar, remarcar, cancelar), clientes e registrar pagamento (`payment.register`). Não vê Financeiro, Gestão, Equipe, Produtos, Planos, Pagamentos, Recursos nem valores do salão (`team/permissions.ts`, `team/access.ts`).
- Equipe: botão "Adicionar pessoa" (Profissional, Recepção, Gerente; gerente só a dona). `inviteMember` aceita `professionalId` opcional para recepção/gerente; `setMemberRole` aceita `reception` (só a dona).
- "Meu caixa" (`/meu-caixa`, só recepção): `finance/my-cash.myCashToday` lê o extrato (`client_ledger.created_by`, só pagamentos valendo, do dia). `appointments.paid_by` guarda quem marcou como pago. Corrigir forma ou valor não passa o dinheiro para quem corrigiu (`appointments/core.setPayment`).
- Ainda não: "Meus números" para recepção que também atende; venda de produto avulsa no balcão.
- Testes: `tests/db/reception-role.test.ts`, `member-role.test.ts`, `my-cash.test.ts`, `tests/unit/permissions.test.ts`, `team-access.test.ts`, `nav-items.test.ts`.

## Chave de ofertas no contrato (13/12, migration 0138)

- `professionals.can_own_offers` ("Pode criar os próprios pacotes e promoções"): grupo "Planos" da `ProfessionalSheet`, gravada por `saveTerms` (só a dona). null = segue o vínculo (parceira e aluguel podem, CLT não).
- `/planos` saiu de `HIDDEN_FOR_PROFESSIONAL`: página e menu usam `canOpenPlans(role, chave)` (`menu-data.ownsOffers`). Regras em `carteira.md`, "Escopo por profissional".
- Desligar a chave ou desativar a profissional pausa ofertas (`features/wallet/offer-actor.ts`).

## Cadastro completo, convite automático e primeiro acesso (13/12, migration 0143)

- Folha "Novo profissional" (`team/NewProfessionalForm.tsx`) → `actions.addProfessionalFull`: perfil (`professionals.full_name`, `birth_date`, `instagram`, `phone_e164`, `email`, `profession`, `photo`), vínculo (sem marcar `terms_saved_at`), horários (CLT copia o expediente do salão) e convite. Regras puras em `team/profile.ts`. Telefone repetido entre ativos = `PHONE_IN_TEAM`; número do salão = `PHONE_IS_SALON`.
- Convite pelo WhatsApp do salão (`team/invite-send.ts`), fora da transação. A entrega volta pelo webhook (`team_invites.external_id` e `delivery`; `messaging/delivery.applyDelivery`). `InviteResult.tsx`: enviado com tiques, ou "Não chegou" (corrigir número, Abrir WhatsApp, Copiar link). `resendInvite` gera token novo e apaga o anterior.
- Foto: `PhotoPicker` reduz no aparelho; `setProfessionalPhoto` (quem gerencia a equipe ou o próprio); leitura em `/api/equipe/foto/[id]`.
- Primeiro acesso em `/boas-vindas` (`team/setup/ProfessionalSetupFlow.tsx`, `team/setup-actions.ts`): o layout do app manda para lá o papel `professional` com `setup_done_at` nulo (`core.needsSetup`), menos em conta só para consulta. Passos: dados, Pix (grava "Como recebe"; a dona recebe push quando muda), horário e serviços (CLT só leitura), pronto (push "entrou na equipe"). A 0143 marcou quem já tinha login.
- Pendências: serviços por profissional ainda não existem (o passo mostra os do salão, só leitura); o profissional não tem tela para trocar o Pix depois.
- Testes: `tests/db/migration-0143.test.ts`, `team-add-full.test.ts`, `professional-setup.test.ts`, `tests/unit/team-profile.test.ts`, `new-professional-form.test.tsx`, `invite-result.test.tsx`, `invite-mismatch.test.tsx`, `professional-setup-flow.test.tsx`; e2e em `tests/e2e/equipe.spec.ts`.

## Lista com resumo e perfil (13/12)
- Spec e plano: `docs/superpowers/specs/2026-12-13-equipe-lista-perfil-design.md` (variação B da prancha). Sem migration.
- Lista (`team/TeamRow.tsx`): vínculo (só a dona), "agora" (Atendendo · cliente até HH / N hoje · livre às HH / Folga hoje / Ainda sem acesso ao app / Desativado), valor do mês (a pagar / a receber; a dona, sem saldo ou sem comissão = recebido), "N atend." e ocupação. Gerente vê só atendimentos e ocupação.
- Perfil (`team/TeamProfile.tsx` + `TeamChart.tsx`): a partir de `lg` fica aberto ao lado da lista (em 768 px, com o menu lateral, não cabe); abaixo disso sobe numa folha. Números, gráfico de 6 meses contra a média dos ativos (SVG nativo), "Ver na Gestão" e o cadastro em seções. "Agendar" (só em duas colunas) usa `openNewAppointment({ professionalId })`.
- "Editar", "Convidar" e "Desativar" abrem a `ProfessionalSheet` na seção (`focus: EditSection`, ids `sec-*`); Salvar e Cancelar voltam ao perfil. Convite de gerente pendente é uma linha da lista com "Cancelar"; "Convidar gerente" fica embaixo dela (o cartão "Gerentes" saiu).
- Regras puras em `team/overview.ts` (`nowStatus`, `positions`, `teamAverage`, `delta`, `rowMoney`); leitura em `team/overview-server.loadTeamOverview` (sem centavos; reaproveita `management` `proStats`/`blocksIn`/`openMinutes`).
- Posição = colocação no mês por concluídos entre ativos (empate divide; com 1 ativo não há). Folga = sem expediente hoje depois de pausa e bloqueios e sem atendimento. Falta não entra no "agora" nem na contagem de hoje.
- Testes: `tests/unit/team-overview.test.ts`, `tests/unit/team-list-overview.test.tsx`, `tests/db/team-overview.test.ts`, `tests/e2e/equipe.spec.ts`.

## Tour de Recursos (16/12)
- `/recursos` tem tour de 2 balões (`PageTourGate id="recursos"`): alvos `data-tour="rec-lista"` (lista de interruptores) e `rec-comissao` (linha da comissão) em `FeaturesPanel.tsx`. E2e: `tour-paginas.spec.ts`.

## Convite por código: aviso de entrada e convite travado (21/12, migration 0154)
- Ao aceitar o convite (`confirmInvite`), `team/invite-joined.notifyInviteJoined` manda push "{nome} entrou na equipe" a quem tem `team.manage` (dona e gerente, menos quem entrou); nunca lança. O sino mostra o mesmo aviso por 72 h (`joinedAvisos` em `notifications/core.ts`, dados de `listRecentJoins`), só para quem pode `team.manage`.
- Convite com 5 códigos errados (`locked_at`) continua em `listPendingInvites` (traz `lockedAt`) e a Equipe mostra o selo "Convite travado" (`RoleBadge role="locked"`); as ações são as de sempre (Reenviar gera outro convite, Cancelar).
- Testes: `tests/unit/notifications.test.ts`, `tests/db/invite-joined.test.ts`.
