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
- Novo cadastro (`lib/auth.ts`) ainda não cria profissional; a trigger da 0074 cria a primeira ao agendar ou salvar expediente.

## Próximas tasks que estendem
- A6: telas/ações de equipe (convidar, trocar papel) e telas por papel.

## Agenda por profissional (migration 0074, task A2)
- `appointments`, `working_hours`, `slot_lists` ganham `professional_id` (NOT NULL); `blocks.professional_id` null = salão todo. Detalhes e cuidados em `agenda.md`.
- Sobreposição de horários por profissional; índices `(professional_id, starts_at)`.
- Trigger de default: insert sem profissional entra na primeira do salão (cria uma se não houver), então cadastro novo e testes antigos seguem sem passar profissional. Helper TS: `features/team/professional.ts` (`defaultProfessionalId`, `firstProfessionalId`).
- Backfill da 0074 cria profissional para salões criados depois da 0073 e liga as linhas existentes à primeira de cada salão.

## Permissões (task A3)
- `requireTenant()` devolve `{ userId, userName, userEmail, tenantId, role, professionalId }`, lidos de `memberships` por `features/team/membership.ts` (`membershipOf`).
- `features/team/permissions.ts`: `can(role, action, { ownProfessionalId, targetProfessionalId })` pura; `canAs(actor, action, alvo?)` para as actions; `ownAgendaId(actor)` devolve a profissional do login só para o papel `professional` (owner/admin seguem a profissional padrão, como antes).
- Ações: `agenda.edit` (alvo = dona da agenda; null = salão todo), `clients.manage`, `services.manage`, `finance.salon`, `finance.own`, `salon.settings`, `billing.manage`, `salon.delete`.
- Matriz: owner tudo; admin tudo menos `billing.manage` e `salon.delete`; professional (D5) só `agenda.edit`/`finance.own` do próprio alvo e `clients.manage`.
- Erro de recusa: `FORBIDDEN` no catálogo.
- `features/team/guard.ts` (`mayEditAppointments`, `mayEditBlock`, `mayEditSlotList`) lê a dona do registro no banco, dentro do `withTenant`, nunca do input. Id inexistente passa e o core responde `NOT_ALLOWED`.
- Onde há checagem: agenda (criar/remarcar/editar/editar detalhes/pagamento/status/vários status/`retrySync`), bloqueios, expediente e listas de vagas (`agenda.edit`); despesas, despesas fixas e categorias (`finance.salon`); serviços (`services.manage`); Ajustes do salão (perfil, endereço, cadastro inicial do salão), WhatsApp, calendários, Google, importar contatos do Google, mensagens, avisos de teste, localização, IA, exportar dados (`salon.settings`); excluir conta (`salon.delete`). Profissional que cria atendimento/bloqueio/expediente/lista grava na agenda dela.
- Sem checagem de propósito: clientes, conversa do WhatsApp, sino, push do próprio aparelho, leituras (agenda, vagas, calendário). Ainda sem checagem (vieram da main depois do Bloco A; decidir no segmento de papéis): carteira, pacotes e promoções (`features/wallet/actions.ts`) e pular retorno (`features/returns/actions.ts`).
- Testes: `tests/unit/permissions.test.ts` (matriz) e `tests/db/professional-isolation.test.ts`.

## Calendários por profissional (task A4, migration 0076)
- Google e link do iPhone (.ics) são de cada profissional. Quem gerencia é a profissional do login; owner/admin sem profissional ligada usam a padrão do salão (`features/team/professional.ts`: `calendarProfessionalId(me)`).
- Google: a conta Google do login ligado à profissional (`memberships.professional_id`). Profissional sem login, ou com login sem Google, não sincroniza e não dá erro. Dona sem vínculo (cadastro novo) vale pela profissional padrão.
- 0076: `professionals.calendar_fetched_at` ("assinado no iPhone"), copiada de `tenants.calendar_fetched_at` quando o link é o mesmo.
- iCloud continua do salão (ver `calendario-iphone.md`, "Por profissional").
- Os gates de A3 continuam: criar/desligar link, ocultar nomes, iCloud e desconectar Google exigem `salon.settings` (owner/admin).

## Avisos e push por profissional (task A5)
- Push de atendimento (resposta da cliente no WhatsApp e "não respondeu") vai ao login da profissional do atendimento mais dona/admin (`push/recipients.ts`, `team/membership.membersOf`). Conversa sem atendimento: só dona/admin.
- Avisos do dia: dona/admin recebem o resumo do salão; profissional o da própria agenda (e só se trabalha no dia). Detalhes em `avisos-push.md`.
- Chave `{profissional}` nos textos de WhatsApp (agendamento, 1º e 2º aviso), vazia no salão com uma só profissional ativa (`reminders/text.professionalLabel`). Chip na Central de mensagens.
- Cuidado: login com papel `professional` sem profissional ligada (o antigo `staff`) não recebe push de atendimento nem aviso do dia.
