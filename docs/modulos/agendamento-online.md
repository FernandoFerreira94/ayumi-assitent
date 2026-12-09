# Agendamento online (link público /s/<nome>)

Atualizado em 09/12/2026 (onda 2, PR 2.2, Tasks 6 e 7). Plano: `docs/superpowers/plans/2026-12-08-onda2-lacunas-minha-agenda.md`.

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

## Cuidados
- A página pública nunca devolve nome de cliente nem id de agendamento (teste `tests/db/public-booking-read.test.ts`).
- Textos neutros ("o cliente", "estabelecimento"); nunca citar o nome do fundador.
- Testes: `tests/unit/public-slug.test.ts`, `tests/db/public-booking-read.test.ts`.
