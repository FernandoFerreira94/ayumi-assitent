# Agendamento online (link público /s/<nome>)

Atualizado em 09/12/2026 (onda 2, PR 2.2, Tasks 6 a 10). Plano: `docs/superpowers/plans/2026-12-08-onda2-lacunas-minha-agenda.md`.

**Finalidade:** o cliente marca sozinho pelo link do estabelecimento, sem login e sem sinal online (serviço com sinal manda chamar no WhatsApp). Entregue primeiro para o Individual; sem trava por plano.

## Estado (Task 6: endereço, ajustes e leitura pública)
- Migration `0130_public_booking.sql`: `tenants.public_slug` (UNIQUE, CHECK `^[a-z0-9](-?[a-z0-9]){2,29}$`), `public_booking_on`, `public_needs_ok`; `services.public_visible` (padrão sim) e `services.deposit_required` (padrão não; ainda sem tela, só o link o lê). A Task 7 acrescentou as tabelas do código neste mesmo arquivo.
- `features/public-booking/slug.ts` (puro): `normalizeSlug`, `slugProblem`, `RESERVED_SLUGS`.
- `settings.ts`: `loadPublicSettings`, `savePublicSettings(tx, tenantId, input)`; ligar exige WhatsApp (`WHATSAPP_REQUIRED`); endereço em uso por outro estabelecimento → `SLUG_TAKEN` (UNIQUE do banco, num savepoint, porque a RLS esconde a linha do outro). `actions.ts` confere o WhatsApp ao vivo (`whatsappState`) antes de ligar.
- `public.ts`: `loadPublicPage(slug, now)` (link desligado → `null`) e `loadPublicSlots(slug, serviceId, from, now)`: `tenants.public_window_days` (7/14/30, padrão 14) a partir de hoje, usa `loadFreeSlots`, resposta só `{ date, times }`. Serviço escondido ou com sinal obrigatório → `null`.
- Tela: Ajustes > Agendamento online (`/ajustes/agendamento`). `OnlineCard.tsx`: cartão com ícone `calLink`, chave otimista (`togglePublicBookingAction`, reverte com a mensagem do catálogo), link e Compartilhar (`navigator.share`, senão copia) e cartão "Como funciona" (resumo; Editar abre a folha). `SettingsSheet.tsx`: folha com confirmação, período 7/14/30, pagamento (escondido com "Espera meu ok"; sem Mercado Pago, "Conectar Mercado Pago"), fila, serviços e endereço.

## Código pelo WhatsApp (Task 7)
- Tabelas na mesma `0130`: `public_booking_codes` (RLS por tenant; só hash do código, `tries`, `used_at`, `ticket_hash`/`ticket_expires_at`/`ticket_used_at`) e `public_booking_attempts` (sem tenant, como `profile_link_attempts`: 1 linha por hash de telefone ou IP e hora).
- `otp-rules.ts` (puro): `CODE_MINUTES=10`, `CODE_MAX_TRIES=5`, `MAX_CODES_PER_PHONE_HOUR=3`, `MAX_CODES_PER_IP_HOUR=10`, `TICKET_MINUTES=15`, `newCode`, `hashCode`, `hashTicket`, `checkCode`.
- Cota por telefone (3/hora) usa a forma canônica do número (com e sem o nono dígito dividem a mesma cota) e inclui o estabelecimento na chave.
- Retenção: cada `requestCode` apaga, dentro do `withTenant`, os códigos do estabelecimento vencidos há mais de 1 dia; as tentativas de ontem para trás também saem.
- `otp.ts`: `requestCode(slug, telefone, ip, now, deps?)` e `verifyCode(slug, telefone, codigo, now)` (devolve `ticket` de uso único e `knownName`). A Task 8 acha o código pelo `hashTicket(ticket)`, confere `ticket_expires_at`/`ticket_used_at` e marca `ticket_used_at`.
- `deps` (`portFor`, `whatsappOpen`) é o ponto de troca dos testes e do e2e: a porta falsa recebe o texto com o código. Em produção usa `messagingForInstance` e `whatsappState`.
- Link desligado, sem instância ou WhatsApp fechado → `WHATSAPP_OFF` (o link para de aceitar). Cliente com SAIR recebe a mesma resposta de sucesso e nenhuma mensagem. Pedir código novo invalida os anteriores do telefone.
- Testes: `tests/unit/public-otp-rules.test.ts`, `tests/db/public-otp.test.ts`.

## Confirmar e entrar na lista (Task 8)
- `book.ts`: `bookPublic(slug, { ticket, serviceId, date, time, name?, birthday? }, now, deps?)` e `joinWaitlistPublic(slug, { ticket, serviceId, weekdays, shifts, name? }, now, deps?)`.
- Uma transação só (`withTenant`): `lockTenant`, gasta o ticket (UPDATE atômico por `hashTicket(ticket)`, do estabelecimento, `ticket_expires_at > now`, `ticket_used_at IS NULL`; ticket repetido ou vencido → `TICKET_INVALID`), confere serviço (ativo, agendável, `public_visible`; com `deposit_required` → `NEEDS_WHATSAPP`; outro → `NOT_FOUND`), reconfere o horário em `loadFreeSlots` (janela `public_window_days`; fora dela → `SLOT_TAKEN`), acha ou cria a cliente e grava por `insertAppointment`. A exclusão `appointments_no_overlap` é a última trava (`SLOT_TAKEN`). Qualquer falha desfaz tudo: o ticket continua valendo (até vencer) para escolher outro horário.
- Cliente: `matchClients` (otp.ts, com e sem o nono dígito, prefere o número exato; quem pediu SAIR depois do código continua sendo a mesma ficha). Nome obrigatório só para cliente nova (`VALIDATION` em `name`). Aniversário `{ day, month }` opcional: só entra em cliente nova ou sem aniversário, nunca sobrescreve.
- Status: `public_needs_ok` → `pending_confirmation` + `appointments.awaiting_owner = true` (ver "Espera meu ok"); senão `confirmed`.
- Link desligado, conta em só consulta (`read_only_since`) ou encerrada (`closed_at`) → `NOT_FOUND` (`tenantBySlug` filtra os três: página, horários, código, agendar e lista de espera se comportam como link desligado); WhatsApp fora do ar → `WHATSAPP_OFF` (mesma conferência da Task 7, `deps.whatsappOpen`).
- Depois do commit, `notifyBooked`: confirmação à cliente por `sendBookingNow` (que já pula SAIR, sem telefone, WhatsApp fora e "espera meu ok"), `syncAppointmentSafe` (Google Agenda, como o agendamento feito no app) e push à dona ("Novo agendamento pelo link: Ana, quinta 14h"; com ok pendente, "Agendamento esperando seu ok"). Falha em qualquer um só é logada.
- Cliente que marcou sai da lista de espera daquele serviço (`markBookedForService`, igual a agendar pela lista).
- `notifications/core.ts`: `publicBookingText` e `publicBookingAvisos` (tom `success`, id `public-<agendamento>`). O sino (`NotificationBell`) lista os do link por `appointments.booked_via = 'public'` (coluna da `0130`; `bell.ts` `listRecentPublicBookings`: ainda por vir, criados nos últimos 7 dias, pendentes ou confirmados). Push e sino levam à mesma rota, `/agenda?d=<dia>` (`publicBookingUrl`).
- Pacote e crédito da cliente valem como num agendamento feito no app (`insertAppointment` sem mudança): a sessão do pacote ou o crédito é usada.
- `BookDeps.afterSlotCheck` é só gancho de teste (prova a exclusão `appointments_no_overlap` fim a fim); nunca vem da entrada pública.
- `lib/pg-error.ts`: `hasPgCode(e, code)` (anda pela cadeia `cause`), usado também em `settings.ts`.
- Testes: `tests/db/public-book.test.ts` (corrida com `Promise.all`, trava final, sino, ticket, janela, cliente), `tests/db/public-book-notify.test.ts` (`notifyBooked`).

## Espera meu ok (aprovar e recusar)
- `appointments.awaiting_owner` (aditiva na `0130`, `NOT NULL DEFAULT false`; `app_user` já altera a tabela inteira). Ligada por `bookPublic` quando `public_needs_ok`.
- Enquanto verdadeira nada automático sai para a cliente: `deliverBooking` (confirmação e novas tentativas), lembrete 1º aviso (`reminders/core.ts`), reforço (`nudge.ts`), "sem resposta" (`no-reply.ts`) e a resposta "1" (`inbound.ts`, que nunca confirma esse agendamento) têm `awaiting_owner = false`. A dona recebe push e sino normalmente.
- Sino: `listRecentPublicBookings` devolve `awaitingOwner` (esses ficam até a dona decidir, mesmo com mais de 7 dias); `publicBookingAvisos` vira aviso de ação ("Pedido pelo link: Ana, quinta 14h", tom `warning`, `aviso.approval`) com os botões Aprovar e Recusar em `NotificationsSheet`, toast no topo e carregando/erro visíveis.
- `approval.ts` + `actions.ts` (`approvePublicBookingAction`, `refusePublicBookingAction`, com `withTenant`, conta só consulta → `ACCOUNT_READ_ONLY`):
  - Aprovar abre a folha `ApproveSheet.tsx` (tela 3 da prancha; o sino fecha o diálogo e abre a folha). Escolhas (`ApprovePay`): "Não pedir" (padrão), "Sinal" (campo com `maskMoney`, 16 px, sugerido por `approveInfoAction` = `round(preço x deposit_pct / 100)`) ou "Valor total". Com sinal/total, `PayMethodLine` mostra "Recebe por: Chave Pix" (`deposit_mode = pix_key`) ou "Mercado Pago"; em modo Pix sem chave cadastrada as duas opções ficam desabilitadas com "Configure a chave Pix ou o Mercado Pago em Pagamentos" (link `/pagamentos?aba=configurar`) e o servidor recusa com `PAY_NO_WAY`. `approveInfoAction(id)` devolve `{ client, service, whenLabel, priceCents, suggestedDepositCents, payMethod, pixConfigured }` (null se já decidido).
  - `approvePublicBooking(tx, id, pay)`: `none` → `confirmed`; `deposit` (inteiro de 1 até o preço) / `full` → continua `pending_confirmation` com `deposit_requested_cents` (sem `public_hold_until`: o hold só existe no pagar-agora do link); fora disso `VALIDATION`. Aprovar sem cobrança: `awaiting_owner = false` e `status = confirmed` (o mesmo estado de um horário que a dona confirma no app); manda a confirmação por `sendBookingNow` (pedido manual da dona: sai mesmo com o aviso de agendamento desligado na Central; SAIR e falta de telefone continuam valendo, então o toast avisa quando a cliente não recebeu); sincroniza o Google.
  - Recusar: cancela por `setStatus` (libera o horário) e zera a marca; usa o aviso de cancelamento já existente (`notifyClient`, só se "Aviso de cancelamento" está ligado; sai depois da janela do Desfazer e respeita SAIR); sincroniza o Google.
  - Tocar de novo em quem já foi decidido devolve `NOT_FOUND`.
- Testes: `tests/db/public-awaiting-owner.test.ts` (inclui sinal, total, validação, `PAY_NO_WAY` e `approveInfoAction`), e2e do sino em `tests/e2e/agendamento-online.spec.ts`.

## Página pública `/s/<nome>` (Task 9)
- `src/app/s/[slug]/`: `page.tsx` (sem login; `noindex`; `generateMetadata` com o nome do estabelecimento; link inexistente ou desligado → `notFound()` com `not-found.tsx` próprio, sem link para o app), `BookingFlow.tsx` (client: os 4 passos numa tela, estado no cliente) e `actions.ts` (server actions públicas, validadas com zod, que chamam `loadPublicSlots`, `requestCode`, `verifyCode`, `bookPublic`, `joinWaitlistPublic`).
- `proxy.ts`: `/s/` é rota pública (como `/c/` e `/p/`).
- IP do pedido de código: lido como em `/api/c/[token]` (primeiro item de `x-forwarded-for`): o freio por IP usa o 1º item do X-Forwarded-For, como `/api/c`; conferir se a borda do Railway sobrescreve o cabeçalho. Nada vindo do pedido entra em `deps`/`afterSlotCheck` (pontos de troca só de teste).
- `loadPublicPage` devolve também `contactPhone` (`tenants.business_phone`), só para os links `wa.me` ("Chame no WhatsApp" no serviço com sinal e "Chamar no WhatsApp" quando o WhatsApp do estabelecimento está fora). Sem telefone cadastrado, só a mensagem.
- Fluxo: serviço → dia e horário (14 dias) → telefone e código → nome (só 1ª vez) e aniversário opcional → "Agendamento confirmado" ou "Aguardando o ok do estabelecimento". Sem horário em 14 dias → "Entrar na lista de espera" (mesmo telefone e código, depois dias e turnos). `SLOT_TAKEN` volta à lista atualizada com o ticket vivo (sem pedir telefone e código de novo). `WHATSAPP_OFF`/`WHATSAPP_UNAVAILABLE`/`NEEDS_WHATSAPP` → tela "indisponível", `CODE_RATE_LIMITED` → "Muitos pedidos. Tente de novo mais tarde.", `WAITLIST_DUPLICATE` com texto do cliente.
- WhatsApp falso do e2e: `features/public-booking/e2e-fake.ts`. `realDeps` (otp.ts) troca a porta e a conferência "WhatsApp aberto" pela porta falsa, que anota cada mensagem em `E2E_FAKE_WHATSAPP_FILE`, SÓ se essa variável existir E `DATABASE_URL` for Postgres local cujo nome termina em `_test` (`next start` força NODE_ENV=production, por isso a trava é o banco). `playwright.config.ts` passa o caminho; `tests/e2e/fake-whatsapp.ts` lê o código. Em produção o banco nunca é assim: o código jamais sai do WhatsApp real.
- Testes: `tests/e2e/agendamento-online.spec.ts` (celular e desktop), `tests/unit/public-e2e-fake.test.ts` (a trava).

## Cuidados
- A página pública nunca devolve nome de cliente nem id de agendamento (teste `tests/db/public-booking-read.test.ts`).
- Textos neutros ("o cliente", "estabelecimento"); nunca citar o nome do fundador.
- Testes: `tests/unit/public-slug.test.ts`, `tests/db/public-booking-read.test.ts`.

## Privacidade
- Parágrafo "Agendamento pelo link público" na seção 2 de `site/public/privacidade.html` (telefone, nome, aniversário opcional, código de 6 dígitos pelo WhatsApp do estabelecimento válido por 10 min, só hash do código e das chaves de limite, confirmação pelo WhatsApp, pedir para parar as mensagens; códigos antigos apagados após 1 dia). Texto aprovado aguardando o OK do Fernando; cópia em `.superpowers/sdd/2026-12-08-onda2-lacunas-minha-agenda/privacidade-texto.md`.
- Na `public_booking_codes` o telefone fica em claro (`phone_e164`, isolado por RLS do estabelecimento); só o código e as chaves de `public_booking_attempts` são hash.

## Pendências conhecidas
- `services.deposit_required` ainda não tem chave na tela de serviços: só o banco/teste liga. O sinal online é a entrega 2b (plano próprio).
- `/s/<nome>` inexistente ou desligado responde HTTP 200 com `noindex` (como `/c/`), não 404 de verdade.
- Migration `0132_public_booking_v2.sql` (v2, Task 1): `tenants.public_window_days` (CHECK 7/14/30), `public_pay_full`, `public_waitlist_on` (padrão ligado); `appointments.public_hold_until`; `waitlist_entries.invited_at`; tabela `public_booking_devices` (RLS por tenant, só hash do token). `settings.ts`: `PublicSettingsInput` ganha `windowDays/payFull/waitlistOn` (`payFull` gravado false com `needsOk`), `PublicSettings` ganha também `payOnline` (`deposit_mode = mercadopago` + `payment_accounts.status = active`) e `waitlistCount`; `setPublicBookingOn` + `togglePublicBookingAction` ligam/desligam sem reenviar a folha. `tenantBySlug` devolve `windowDays/payFull/waitlistOn/needsOk`. Colunas de `public_hold_until`, `invited_at` e a tabela de aparelhos só serão usadas pelas próximas tasks.
- Migration `0130` ainda não está em produção: aplicar antes de ligar o link a qualquer estabelecimento.
- "Escolher profissional" no link: onda 3.

## Lembrar o celular e início do cliente (v2, Task 2)
- `identity.ts`: `DEVICE_DAYS=180`, `deviceCookieName(slug)` = `bb_s_<slug>`, `createDevice`, `deviceIdentity` (por estabelecimento, não vencido, marca `last_used_at`), `forgetDevice`. Só o hash do token fica em `public_booking_devices`.
- `verifyCode(..., { remember })` devolve também `deviceToken` (null sem `remember`). `verifyCodeAction(slug, phone, code, remember)` grava o cookie (httpOnly, secure em produção, sameSite lax, path `/s/<slug>`, 180 dias) e NÃO devolve o token ao navegador. `forgetDeviceAction(slug)` apaga linha e cookie.
- `bookPublic`/`joinWaitlistPublic` aceitam `ticket?` ou `device?` (`phoneFor` em `book.ts`): ticket é gasto; device não. Sem nenhum ou inválido → `TICKET_INVALID`. `bookAction`/`joinWaitlistAction` leem o cookie quando não vem `ticket`.
- `home.ts`: `loadClientHome(slug, token, now)` (token cru do cookie) → `{ firstName, next, visits (2 done), total }` ou null (aparelho inválido ou sem ficha). `next` = status vivo (pendente, confirmado, remarcação pedida) futuro. Sem id de agendamento. Sem UI ainda (BookingFlow passa `remember=false`).
- Testes: `tests/db/public-device.test.ts`, `tests/db/public-home.test.ts`.

## Pagar adiantado pelo link (v2, Task 4)
- `pay-rules.ts` (puro): `payOptions(svc, { needsOk, payFull, payOnline })` → `local`/`deposit`/`full` (needsOk → só `local`, a dona decide a cobrança ao aprovar; sinal sem Mercado Pago → `[]` = "Chame no WhatsApp"), `payAmount`, `HOLD_MINUTES = 30`. `payOnlineFor(tx, tenantId)` (em `settings.ts`) = `deposit_mode='mercadopago'` + conta `active`.
- `bookPublic(..., input.pay?)` (padrão `local`) devolve `{ status, payUrl }`. Pagando: `pending_confirmation`, `deposit_requested_cents` = `payAmount` sobre `appointments.price_cents`, `public_hold_until = now + 30 min` e `openCharge(tx, id, now, { maxExpiry: hold })` na mesma transação (sem cobrança → `PAY_LINK_OFF`, tudo volta). Opção fora de `payOptions`: `NEEDS_WHATSAPP` (lista vazia) ou `VALIDATION`.
- `PublicService` ganha `payOptions` e `depositCents`; `loadPublicSlots` só aceita serviço com sinal quando `payOptions` não é vazio. Lista de espera continua recusando serviço com sinal.
- `sendBookingNow` pula (`NOT_ALLOWED`) agendamento com `public_hold_until`; o push à dona sai como "Novo agendamento pelo link (aguardando pagamento)".
- Pagamento zera a reserva: `applyProviderPayment` (sinal confirmado) grava `public_hold_until = null` na mesma transação; confirmação e "Recebi seu sinal" seguem como sempre (`sendBookingNow`/`deliverBooking` só deixam de pular depois disso).
- `public-booking/holds.ts`: `releaseExpiredHolds(now, push)` roda na fila de pagamentos do worker (a cada 5 min, depois do `runPaymentsSync`, também com `MP_ENABLED` desligado). Por estabelecimento: hold vencido, `pending_confirmation` e pago < `deposit_requested_cents` → `setStatus(cancelled)` sem avisar a cliente, cobrança aberta `cancelled`, `public_hold_until = null` e push à dona ("<Primeiro nome> não pagou", tag `reserva-link-vencida`). Hold pago ou já decidido só perde a marca. Pix pago depois da liberação cai em `late_credit` (crédito da cliente, horário continua cancelado).
- Rotinas automáticas ignoram horário com `public_hold_until` (como `awaiting_owner = false`): lembrete (`reminders/core.ts`), reforço (`nudge.ts`), "sem resposta" (`no-reply.ts`, claim e lista do sino) e o "1" da cliente (`inbound.ts`, os dois pontos).
- Worker: mudou `src/worker/index.ts` e `payments/charges.ts`; web e worker precisam de Redeploy.
- Pendência: UI do pagamento na página (Task 8).
