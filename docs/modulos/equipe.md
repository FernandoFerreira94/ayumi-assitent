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
- Novo cadastro sem convite (`team/invite-accept.createOwnStudio`) cria estúdio, a profissional da dona (nome dela) e o vínculo de dona já ligado a ela, num comando só. A migration 0077 liga as donas que ficaram sem profissional (cadastros entre a 0073 e esta mudança) à padrão do salão; não toma a profissional de outro login e não apaga nada (teste `tests/db/owner-professional-link.test.ts`).

## Próximas tasks que estendem
- Limite de assentos (B7, ponto de ligação `assertSeatAvailable` em `features/team/core.ts`).

## Gerente com acesso restrito (segmento 1, Task 2)
- Gerente (`admin`) = equipe (convidar, horários), agenda de todas, clientes e serviços. Sem dinheiro do salão nem Ajustes do salão. Matriz acima.
- Telas (`access.ts`, `HIDDEN_FOR_ADMIN`): não abre `/financeiro`, `/planos`, `/ajustes/whatsapp`, `/ajustes/mensagens`, `/ajustes/pagamentos`, `/ajustes/recursos`. Abre `/agendamentos`, `/servicos`, `/vagas`, `/ajustes/equipe`, `/ajustes/expediente`. A profissional também não abre `/ajustes/recursos`.
- `canSeeMoney(role)` (só owner): `loadDashboard(tenantId, date, professionalId?, seeMoney)` devolve `week`/`month` null e `next.spentCents` null para a gerente (mesmo caminho da profissional; o Painel não monta `DeskKpis`); `/servicos` não manda a receita do mês (`ServicesCatalog showRevenue`), só a contagem.
- Trocar o papel de quem já entrou: `team/actions.setMemberRole(userId, "admin" | "professional", professionalId?)`, só a dona (`team.terms`). Papel de dona nunca muda (`FORBIDDEN`); login de outro salão = `NOT_FOUND`. Gerente mantém a profissional que tinha (ou null). Voltar a profissional exige uma profissional ativa do salão que nenhum outro login use (a que já tinha ou `professionalId`), senão `VALIDATION`. Regra em `core.planMemberRole` (lê `professionals` no `withTenant`); a escrita em `memberships` (sem RLS) é `membership.writeMemberRole`, com `tenant_id` e `role <> 'owner'` no próprio UPDATE. Sem tela ainda (folha da profissional, Task 6).
- Cuidados: a DayHero do Painel (ganhos do dia) e os fatos da mascote (`monthReceivedCents`) ainda mostram dinheiro do salão à gerente; telas que a gerente abre e cujas ações agora recusam (`salon.settings`): iCloud em Ajustes > Calendários, Perfil do salão, importar contatos do Google, pular retorno (`finance.salon`).
- Testes: `tests/unit/permissions.test.ts`, `tests/unit/team-access.test.ts`, `tests/unit/wallet-permissions.test.ts`, `tests/db/member-role.test.ts`, `tests/db/dashboard-professional.test.ts`.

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
- Carteira, pacotes e promoções (`features/wallet/actions.ts`: ajustes de pagamento, estorno de crédito, criar/editar/apagar/pausar pacote e promoção, vender pacote) e pular retorno (`features/returns/actions.ts`) exigem `finance.salon` (só a dona desde o segmento 1), como o Financeiro. As leituras (`loadRunningPromotions`, `loadClientPackages`, `loadPackageTemplates`, `loadPromotions`) seguem abertas: o agendar da profissional usa. Teste: `tests/unit/wallet-permissions.test.ts`. As telas desses itens ainda aparecem para a profissional (o servidor recusa com `FORBIDDEN`).
- Testes: `tests/unit/permissions.test.ts` (matriz) e `tests/db/professional-isolation.test.ts`.

## Calendários por profissional (task A4, migration 0076)
- Google e link do iPhone (.ics) são de cada profissional. Quem gerencia é a profissional do login; owner/admin sem profissional ligada usam a padrão do salão (`features/team/professional.ts`: `calendarProfessionalId(me)`).
- Google: a conta Google do login ligado à profissional (`memberships.professional_id`). Profissional sem login, ou com login sem Google, não sincroniza e não dá erro. Dona sem vínculo (cadastro novo) vale pela profissional padrão.
- 0076: `professionals.calendar_fetched_at` ("assinado no iPhone"), copiada de `tenants.calendar_fetched_at` quando o link é o mesmo.
- iCloud continua do salão (ver `calendario-iphone.md`, "Por profissional").
- Desde a A6, criar/desligar link, ocultar nomes e desconectar Google exigem `calendar.own` com alvo = a profissional do calendário: a profissional gerencia o próprio; owner/admin, o da padrão do salão. O iCloud (do salão) segue com `salon.settings`.

## Avisos e push por profissional (task A5)
- Push de atendimento (resposta da cliente no WhatsApp e "não respondeu") vai ao login da profissional do atendimento mais dona/admin (`push/recipients.ts`, `team/membership.membersOf`). Conversa sem atendimento: só dona/admin.
- Avisos do dia: dona/admin recebem o resumo do salão; profissional o da própria agenda (e só se trabalha no dia). Detalhes em `avisos-push.md`.
- Chave `{profissional}` nos textos de WhatsApp (agendamento, 1º e 2º aviso), vazia no salão com uma só profissional ativa (`reminders/text.professionalLabel`). Chip na Central de mensagens.
- Cuidado: login com papel `professional` sem profissional ligada (o antigo `staff`) não recebe push de atendimento nem aviso do dia.

## Equipe, convite e telas por papel (task A6, migration 0075)
- Tela `/ajustes/equipe` (`team.manage`: dona e gerente): lista, adiciona, renomeia, desativa e reativa profissionais (`features/team/TeamList.tsx`, `actions.ts`, regras em `core.ts`). Desativar com atendimentos futuros exige destino: passar para outra profissional ou cancelar (o histórico fica); nunca desativa a última ativa (`LAST_PROFESSIONAL`). Atendimentos mexidos são ressincronizados no Google (`syncAppointmentSafe`).
- Convite: `team_invites` (RLS por salão, só o hash do token, vale 7 dias, uso único; `email` opcional: preenchido, só a conta daquele e-mail aceita). Dona convida profissional ou gerente; gerente só convida profissional. Link `/convite/<token>` (público, `proxy.ts` libera `/convite/`).
- **Entrada sempre explícita** (`features/team/invite-accept.ts`): o cadastro nunca põe a conta num salão. Sem login, a página mostra salão e papel e leva ao Google ou ao e-mail (`startInvite` grava o token no cookie httpOnly `bubbly_invite`, 1 h). O convite válido no cookie dispensa ALLOWED_EMAILS (hook `user.create.before` e `/sign-up/email`) e faz o `user.create.after` (`onUserCreated`) não criar estúdio, só isso. Depois do login, `/entrar` (e `requireTenant` de conta sem salão) leva a `/convite/<token>`, que pergunta "Entrar na equipe de <salão>?". **Entrar na equipe** = `confirmInvite` → `acceptInvite` → `accept_team_invite` (confere de novo: existe, não usado, não expirado, e-mail igual, conta sem salão; erros `INVITE_INVALID|EXPIRED|USED|EMAIL|HAS_SALON`). **Agora não** = `declineInvite`: conta sem salão ganha o estúdio próprio (se o e-mail pode usar o app; senão a conta é desfeita). Os dois tiram o cookie. Conta que já tem salão vê `INVITE_HAS_SALON` (uma pessoa, um salão).
- Cuidado: quem cria a conta por e-mail com convite e confirma o e-mail depois de 1 h (cookie vencido) fica sem salão e cai no `NOT_ALLOWED`; basta abrir o link do convite de novo.
- O vínculo criado pelo convite já nasce com `onboarding_done_at` preenchido: a entrada `/primeiro-acesso` (0053) é a configuração do salão, que já existe; quem entra por convite vai direto à agenda (o tour continua).
- Migration 0075 também cria funções SECURITY DEFINER (search_path fixo, sem PUBLIC, só app_user) para leituras sem salão ativo: `feed_owner_by_token_hash` (feed anônimo), `first_professional_of` (Google), `team_invite_preview`, `accept_team_invite`. `professionals` tem FORCE RLS. A marca "assinado" do feed (`markCalendarFetched`) grava por `withTenant` no salão da dona do link.
- Telas por papel (`features/team/access.ts`, `canOpenPath`): profissional não abre `/financeiro`, `/planos`, `/agendamentos`, `/servicos`, `/vagas`, `/ajustes/whatsapp`, `/ajustes/mensagens`, `/ajustes/pagamentos`, `/ajustes/equipe` (a página redireciona via `requireTenantFor`; TabBar, SideNav e AppMenu escondem o item; Ajustes esconde as linhas em `settings/summary.tsx`). `ServicesCatalog readOnly` continua para quem não edita serviços. Expediente lê e grava a agenda da própria profissional (`ownAgendaId`).
- Calendário da profissional: sem visão de ano (`canOpenYearView`; `?v=ano` redireciona ao mês de hoje e o mês não tem "voltar para o ano"); mês, mini mês e expediente leem só a agenda dela (`loadYearDays(tx, ano, ownAgendaId)`, também em `calendarYear`).
- Painel do desktop da profissional: `loadDashboard(tenantId, date, professionalId)` filtra atendimentos, bloqueios, expediente, próxima cliente, semana e ano por ela; `week`/`month` vêm null (as caixas de números não aparecem) e "Já gastou" some. Retornos ainda são do salão. Dona e gerente: igual a antes. Teste: `tests/db/dashboard-professional.test.ts`.
- Pendências da profissional: `listPendencias(tx, now, google, professionalId?)` com `ownAgendaId(me)` na tela `/pendencias` (o "Concluir todos" manda só os ids dela), no cartão do Painel (`loadDashboard`) e no número do menu (`shellStatus(tenantId, professionalId, ownAgenda)` vindo de `menu-data.ts`). Dona e admin chamam sem o argumento e veem o salão todo. O aviso push de pendências (`notifyPendencias`) continua do salão e não vai para profissionais. Teste: `tests/db/pendencias-professional.test.ts`.
- Testes: `tests/unit/invite.test.ts`, `tests/unit/team-access.test.ts`, `tests/db/team-invites.test.ts` (banco descartável `assist_mig0075_test`), `tests/e2e/equipe.spec.ts` (dona adiciona e convida; a profissional confirma o convite e vê só a própria agenda, sem "Todas" e sem Financeiro; a dona segue vendo o salão todo).

## Recursos do salão e plano (segmento 1, Task 3, migration 0079)
- `tenant_features` (uma linha por salão, RLS `tenant_isolation` + FORCE): `commission_enabled`, `professional_sees_all_clients` (padrão false). Sem linha = padrões. `features/salon/features.ts`: `getFeatures(tx)`, `setFeatures(tx, patch)` (upsert parcial no salão ativo), `DEFAULT_FEATURES`.
- `tenants.plan` (`individual` | `empresa`, padrão individual, sem trava até a cobrança) e `tenants.addon_agenda_automatica` (ligado à mão no /admin). `app_user` só tem `UPDATE (plan)`.
- O salão vira Empresa sozinho: `team/core.createProfessional` e `activateProfessional` sobem o plano quando há 2+ profissionais ativas (`upgradePlanIfTeam`). Só sobe: desativar não volta. Backfill da 0079 fez o mesmo para quem já tinha 2+ ativas.
- `/admin/uso` mostra a coluna Plano (só leitura, `usage-rules.planLabel`).
- Testes: `tests/db/tenant-features.test.ts`, `tests/db/migration-0079.test.ts` (banco descartável `assist_mig0079_test`).

## Vínculo e comissão (segmento 1, Task 5, migration 0080)
- Colunas em `professionals`: `bond` (`employee` | `partner` | `rent`, padrão employee), `commission_pct` e `salon_pct` (`numeric(5,2)`, 0 a 100), `salary_cents` e `rent_cents` (≥ 0), `rent_period` (`day` | `week` | `month`), `payout_to` (`salon` | `professional`, padrão salon), `terms_saved_at` (gravado por `saveTerms`; passo a passo do Empresa). Quem já existia ficou funcionária, sem comissão, dinheiro no salão.
- Regras puras em `team/terms.ts`: `validateTerms` (só os campos do vínculo escolhido ficam; parceria exige `salonPct`; aluguel exige valor > 0 e período; `payoutTo: "professional"` = `NEEDS_MERCADO_PAGO` até o segmento 5; erro de campo = `VALIDATION` com `field`), `shareOf` (parte da profissional com `Math.round`, o salão fica com o resto: funcionária = comissão %, parceira = 100 − % do salão, aluguel = 100%), `rentDue` (valor x dias, semanas ISO ou meses distintos com atendimento).
- `team/commission.commissionsInRange(tx, [from, to), professionalId?)`: uma consulta agrupada por profissional (ativas + quem teve atendimento no período). Recebido = `paidCentsOf` dos concluídos + soma dos `retained` das faltas (sinal retido entra na base). Cancelado não entra. Dias trabalhados = `distinct date(starts_at at time zone 'America/Sao_Paulo')`. Saldo: dinheiro no salão = parte dela − aluguel; dinheiro na conta dela = −(parte do salão + aluguel). `direction` pelo sinal do saldo (`pay_professional` ≥ 0). Salário só informativo. O mês inteiro usa o vínculo atual (sem histórico).
- `team/actions.saveTerms(professionalId, terms)`: só a dona (`team.terms`); profissional de outro salão = `NOT_FOUND` (RLS). Sem tela ainda (folha da profissional, Task 6). `tenant_features.commission_enabled` não trava o cálculo: a tela decide se mostra.
- Testes: `tests/unit/terms.test.ts`, `tests/db/commission.test.ts`, `tests/db/migration-0080.test.ts` (banco descartável `assist_mig0080_test`).

## Calendário do salão (segmento 1, Task 9, migration 0081)
- `tenant_features.owner_calendar_all` (padrão true; `Features.ownerCalendarAll`): o Google e o link do iPhone da dona recebem os atendimentos de todas. Detalhes em `google.md` e `calendario-iphone.md`.
