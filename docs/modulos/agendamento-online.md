# Agendamento online (link público /s/<nome>)

Atualizado em 09/12/2026 (onda 2, PR 2.2, Tasks 6 a 10). Plano: `docs/superpowers/plans/2026-12-08-onda2-lacunas-minha-agenda.md`.

**Finalidade:** o cliente marca sozinho pelo link do estabelecimento, sem login e sem sinal online (serviço com sinal manda chamar no WhatsApp). Só o plano Individual.

## Estado (Task 6: endereço, ajustes e leitura pública)
- Migration `0130_public_booking.sql`: `tenants.public_slug` (UNIQUE, CHECK `^[a-z0-9](-?[a-z0-9]){2,29}$`), `public_booking_on`, `public_needs_ok`; `services.public_visible` (padrão sim) e `services.deposit_required` (padrão não; ainda sem tela, só o link o lê). A Task 7 acrescentou as tabelas do código neste mesmo arquivo.
- `features/public-booking/slug.ts` (puro): `normalizeSlug`, `slugProblem`, `RESERVED_SLUGS`.
- `settings.ts`: `loadPublicSettings`, `savePublicSettings(tx, tenantId, input)`; ligar exige WhatsApp (`WHATSAPP_REQUIRED`); endereço em uso por outro estabelecimento → `SLUG_TAKEN` (UNIQUE do banco, num savepoint, porque a RLS esconde a linha do outro). `actions.ts` confere o WhatsApp ao vivo (`whatsappState`) antes de ligar.
- `public.ts`: `loadPublicPage(slug, now)` (link desligado → `null`) e `loadPublicSlots(slug, serviceId, from, now)`: 14 dias a partir de hoje, usa `loadFreeSlots`, resposta só `{ date, times }`. Serviço escondido ou com sinal obrigatório → `null`.
- Tela: Ajustes > Agendamento online (`/ajustes/agendamento`, `SettingsSheet.tsx`); a edição é numa folha.

## Código pelo WhatsApp (Task 7)
- Tabelas na mesma `0130`: `public_booking_codes` (RLS por tenant; só hash do código, `tries`, `used_at`, `ticket_hash`/`ticket_expires_at`/`ticket_used_at`) e `public_booking_attempts` (sem tenant, como `profile_link_attempts`: 1 linha por hash de telefone ou IP e hora).
- `otp-rules.ts` (puro): `CODE_MINUTES=10`, `CODE_MAX_TRIES=5`, `MAX_CODES_PER_PHONE_HOUR=3`, `MAX_CODES_PER_IP_HOUR=10`, `TICKET_MINUTES=15`, `newCode`, `hashCode`, `hashTicket`, `checkCode`.
- `otp.ts`: `requestCode(slug, telefone, ip, now, deps?)` e `verifyCode(slug, telefone, codigo, now)` (devolve `ticket` de uso único e `knownName`). A Task 8 acha o código pelo `hashTicket(ticket)`, confere `ticket_expires_at`/`ticket_used_at` e marca `ticket_used_at`.
- `deps` (`portFor`, `whatsappOpen`) é o ponto de troca dos testes e do e2e: a porta falsa recebe o texto com o código. Em produção usa `messagingForInstance` e `whatsappState`.
- Link desligado, sem instância ou WhatsApp fechado → `WHATSAPP_OFF` (o link para de aceitar). Cliente com SAIR recebe a mesma resposta de sucesso e nenhuma mensagem. Pedir código novo invalida os anteriores do telefone.
- Testes: `tests/unit/public-otp-rules.test.ts`, `tests/db/public-otp.test.ts`.

## Confirmar e entrar na lista (Task 8)
- `book.ts`: `bookPublic(slug, { ticket, serviceId, date, time, name?, birthday? }, now, deps?)` e `joinWaitlistPublic(slug, { ticket, serviceId, weekdays, shifts, name? }, now, deps?)`.
- Uma transação só (`withTenant`): `lockTenant`, gasta o ticket (UPDATE atômico por `hashTicket(ticket)`, do estabelecimento, `ticket_expires_at > now`, `ticket_used_at IS NULL`; ticket repetido ou vencido → `TICKET_INVALID`), confere serviço (ativo, agendável, `public_visible`; com `deposit_required` → `NEEDS_WHATSAPP`; outro → `NOT_FOUND`), reconfere o horário em `loadFreeSlots` (janela de 14 dias; fora dele → `SLOT_TAKEN`), acha ou cria a cliente e grava por `insertAppointment`. A exclusão `appointments_no_overlap` é a última trava (`SLOT_TAKEN`). Qualquer falha desfaz tudo: o ticket continua valendo (até vencer) para escolher outro horário.
- Cliente: `matchClients` (otp.ts, com e sem o nono dígito, prefere o número exato; quem pediu SAIR depois do código continua sendo a mesma ficha). Nome obrigatório só para cliente nova (`VALIDATION` em `name`). Aniversário `{ day, month }` opcional: só entra em cliente nova ou sem aniversário, nunca sobrescreve.
- Status: `public_needs_ok` → `pending_confirmation` (cai nas pendências); senão `confirmed`.
- Link desligado → `NOT_FOUND`; WhatsApp fora do ar → `WHATSAPP_OFF` (mesma conferência da Task 7, `deps.whatsappOpen`).
- Depois do commit, `notifyBooked`: confirmação à cliente por `sendBookingNow` (que já pula SAIR, sem telefone e WhatsApp fora) e push à dona ("Novo agendamento pelo link: Ana, quinta 14h"). Falha em qualquer um só é logada.
- `notifications/core.ts`: `publicBookingText` e `publicBookingAvisos` (tom `success`, id `public-<agendamento>`). O sino (`NotificationBell`) lista os do link por `appointments.booked_via = 'public'` (coluna da `0130`; `bell.ts` `listRecentPublicBookings`: ainda por vir, criados nos últimos 7 dias, pendentes ou confirmados). Push e sino levam à mesma rota, `/agenda?d=<dia>` (`publicBookingUrl`).
- Pacote e crédito da cliente valem como num agendamento feito no app (`insertAppointment` sem mudança): a sessão do pacote ou o crédito é usada.
- `BookDeps.afterSlotCheck` é só gancho de teste (prova a exclusão `appointments_no_overlap` fim a fim); nunca vem da entrada pública.
- `lib/pg-error.ts`: `hasPgCode(e, code)` (anda pela cadeia `cause`), usado também em `settings.ts`.
- Testes: `tests/db/public-book.test.ts` (corrida com `Promise.all`, trava final, sino, ticket, janela, cliente), `tests/db/public-book-notify.test.ts` (`notifyBooked`).

## Página pública `/s/<nome>` (Task 9)
- `src/app/s/[slug]/`: `page.tsx` (sem login; `noindex`; `generateMetadata` com o nome do estabelecimento; link inexistente ou desligado → `notFound()` com `not-found.tsx` próprio, sem link para o app), `BookingFlow.tsx` (client: os 4 passos numa tela, estado no cliente) e `actions.ts` (server actions públicas, validadas com zod, que chamam `loadPublicSlots`, `requestCode`, `verifyCode`, `bookPublic`, `joinWaitlistPublic`).
- `proxy.ts`: `/s/` é rota pública (como `/c/` e `/p/`).
- IP do pedido de código: lido como em `/api/c/[token]` (primeiro item de `x-forwarded-for`). Nada vindo do pedido entra em `deps`/`afterSlotCheck` (pontos de troca só de teste).
- `loadPublicPage` devolve também `contactPhone` (`tenants.business_phone`), só para os links `wa.me` ("Chame no WhatsApp" no serviço com sinal e "Chamar no WhatsApp" quando o WhatsApp do estabelecimento está fora). Sem telefone cadastrado, só a mensagem.
- Fluxo: serviço → dia e horário (14 dias) → telefone e código → nome (só 1ª vez) e aniversário opcional → "Agendamento confirmado" ou "Aguardando o ok do estabelecimento". Sem horário em 14 dias → "Entrar na lista de espera" (mesmo telefone e código, depois dias e turnos). `SLOT_TAKEN` volta à lista atualizada com o ticket vivo (sem pedir telefone e código de novo). `WHATSAPP_OFF`/`WHATSAPP_UNAVAILABLE`/`NEEDS_WHATSAPP` → tela "indisponível", `CODE_RATE_LIMITED` → "Muitos pedidos. Tente de novo mais tarde.", `WAITLIST_DUPLICATE` com texto do cliente.
- WhatsApp falso do e2e: `features/public-booking/e2e-fake.ts`. `realDeps` (otp.ts) troca a porta e a conferência "WhatsApp aberto" pela porta falsa, que anota cada mensagem em `E2E_FAKE_WHATSAPP_FILE`, SÓ se essa variável existir E `DATABASE_URL` for Postgres local cujo nome termina em `_test` (`next start` força NODE_ENV=production, por isso a trava é o banco). `playwright.config.ts` passa o caminho; `tests/e2e/fake-whatsapp.ts` lê o código. Em produção o banco nunca é assim: o código jamais sai do WhatsApp real.
- Testes: `tests/e2e/agendamento-online.spec.ts` (celular e desktop), `tests/unit/public-e2e-fake.test.ts` (a trava).

## Cuidados
- A página pública nunca devolve nome de cliente nem id de agendamento (teste `tests/db/public-booking-read.test.ts`).
- Textos neutros ("o cliente", "estabelecimento"); nunca citar o nome do fundador.
- Testes: `tests/unit/public-slug.test.ts`, `tests/db/public-booking-read.test.ts`.

## Privacidade
- Parágrafo "Agendamento pelo link público" na seção 2 de `site/public/privacidade.html` (telefone, nome, aniversário opcional, código de 6 dígitos pelo WhatsApp do estabelecimento válido por 10 min, só hash do código e das chaves de limite, confirmação pelo WhatsApp, pedir para parar as mensagens).
- Na `public_booking_codes` o telefone fica em claro (`phone_e164`, isolado por RLS do estabelecimento); só o código e as chaves de `public_booking_attempts` são hash.

## Pendências conhecidas
- `services.deposit_required` ainda não tem chave na tela de serviços: só o banco/teste liga. O sinal online é a entrega 2b (plano próprio).
- `/s/<nome>` inexistente ou desligado responde HTTP 200 com `noindex` (como `/c/`), não 404 de verdade.
- Migration `0130` ainda não está em produção: aplicar antes de ligar o link a qualquer estabelecimento.
- "Escolher profissional" no link: onda 3.
