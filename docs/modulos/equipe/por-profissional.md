# Equipe · Por profissional

Parte da ficha [Equipe](../equipe.md).

## Clientes por profissional

Migration 0142.

- `contact_shares` guarda, por profissional: `none | requested | shared | declined | stopped`, quando foi pedido e quantos clientes ela trouxe. `clients.brought_from` = device | google | file.
- Regras em `features/contacts/share.ts` e `share-actions.ts`: a dona pede 1 vez por 7 dias (`TOO_SOON`), só com login ligado (`NO_LOGIN`); desligado em Meu perfil não recebe mais pedido (`SHARING_STOPPED`). Recusar um pedido avisa a dona por push.
- Telas: folha da profissional em Equipe (`team/ProClientsBlock`, só dona), sino e folha `/clientes?trazer=1`, passo "Trazer clientes" do primeiro acesso (profissional em salão com 2+ ativas) e cartão em Meu perfil (`contacts/ShareCard`).

## Agenda por profissional

Migration 0074.

- `appointments`, `working_hours`, `slot_lists` ganham `professional_id` (NOT NULL); `blocks.professional_id` null = salão todo. Detalhes e cuidados em `agenda.md`.
- Sobreposição de horários por profissional; índices `(professional_id, starts_at)`.
- Profissional padrão = a primeira **ativa** (`active desc, position, created_at`) em `default_professional_id`, `first_professional_of` e `firstProfessionalId`: se a dona se desativa e fica só a Bia, agendamentos, expediente, bloqueios e Google vão para a Bia (teste `tests/db/default-professional-active.test.ts`).
- Trigger de default: insert sem profissional entra na primeira do salão (cria uma se não houver), então cadastro novo e testes antigos seguem sem passar profissional. Helper TS: `features/team/professional.ts` (`defaultProfessionalId`, `firstProfessionalId`).
- Backfill da 0074 cria profissional para salões criados depois da 0073 e liga as linhas existentes à primeira de cada salão.

## Calendários por profissional

Migration 0076.

- Google e link do iPhone (.ics) são de cada profissional. Quem gerencia é a profissional do login; owner/admin sem profissional ligada usam a padrão do salão (`features/team/professional.ts`: `calendarProfessionalId(me)`).
- Google: a conta Google do login ligado à profissional (`memberships.professional_id`). Profissional sem login, ou com login sem Google, não sincroniza e não dá erro. Dona sem vínculo (cadastro novo) vale pela profissional padrão.
- 0076: `professionals.calendar_fetched_at` ("assinado no iPhone"), copiada de `tenants.calendar_fetched_at` quando o link é o mesmo.
- iCloud continua do salão (ver `calendario-iphone.md`, "Por profissional").
- Desde a A6, criar/desligar link, ocultar nomes e desconectar Google exigem `calendar.own` com alvo = a profissional do calendário: a profissional gerencia o próprio; owner/admin, o da padrão do salão. O iCloud (do salão) segue com `salon.settings`.

## Avisos e push por profissional
- Push de atendimento (resposta da cliente no WhatsApp e "não respondeu") vai ao login da profissional do atendimento mais dona/admin (`push/recipients.ts`, `team/membership.membersOf`). Conversa sem atendimento: só dona/admin. Link, lista de espera e oferta de horários seguem o mesmo; mudança feita pela equipe avisa só a agenda própria ([quem recebe o quê](../avisos-push.md)).
- Sinal pago (merge da main, 03/12): o push do comprovante lido pela IA (`deposit-proofs/core`) e o do Mercado Pago (`payments/notify`) seguem a mesma regra (`push/recipients-server.appointmentRecipientsOf`, chamado fora do `withTenant`). Teste: `tests/db/payment-push-team.test.ts`.
- Comprovante do sinal (#311): a profissional vê e resolve só os dos atendimentos dela; dona e gerente, todos (detalhes em `lembretes.md`).
- Avisos do dia: dona/admin recebem o resumo do salão; profissional o da própria agenda (e só se trabalha no dia). Detalhes em `avisos-push.md`.
- Chave `{profissional}` nos textos de WhatsApp (agendamento, 1º e 2º aviso), vazia no salão com uma só profissional ativa (`reminders/text.professionalLabel`). Chip na Central de mensagens.
- Cuidado: login com papel `professional` sem profissional ligada (o antigo `staff`) não recebe push de atendimento nem aviso do dia.

## Calendário do salão

Migration 0081.

- `tenant_features.owner_calendar_all` (padrão true; `Features.ownerCalendarAll`): o Google e o link do iPhone da dona recebem os atendimentos de todas. Detalhes em `google.md` e `calendario-iphone.md`.

## Gaveta dos Próximos por profissional
- No Painel do celular, com 2+ profissionais ativas, a gaveta separa por profissional (chips e blocos; detalhes em `agenda.md`). Papéis: profissional vê só a dela, sem chips (`agendaScope` sem opções); gerente vê todas, sem o "Já gastou" (`canSeeMoney` false → `spentCents` null em todos os grupos); dona vê tudo.
