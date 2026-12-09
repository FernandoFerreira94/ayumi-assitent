# Agendamento online (link público /s/<nome>)

Atualizado em 09/12/2026 (onda 2, PR 2.2, Task 6). Plano: `docs/superpowers/plans/2026-12-08-onda2-lacunas-minha-agenda.md`.

**Finalidade:** o cliente marca sozinho pelo link do estabelecimento, sem login e sem sinal online (serviço com sinal manda chamar no WhatsApp). Só o plano Individual.

## Estado (Task 6: endereço, ajustes e leitura pública)
- Migration `0130_public_booking.sql`: `tenants.public_slug` (UNIQUE, CHECK `^[a-z0-9](-?[a-z0-9]){2,29}$`), `public_booking_on`, `public_needs_ok`; `services.public_visible` (padrão sim) e `services.deposit_required` (padrão não; ainda sem tela, só o link o lê). A Task 7 acrescenta as tabelas do código neste mesmo arquivo.
- `features/public-booking/slug.ts` (puro): `normalizeSlug`, `slugProblem`, `RESERVED_SLUGS`.
- `settings.ts`: `loadPublicSettings`, `savePublicSettings(tx, tenantId, input)`; ligar exige WhatsApp (`WHATSAPP_REQUIRED`); endereço em uso por outro estabelecimento → `SLUG_TAKEN` (UNIQUE do banco, num savepoint, porque a RLS esconde a linha do outro). `actions.ts` confere o WhatsApp ao vivo (`whatsappState`) antes de ligar.
- `public.ts`: `loadPublicPage(slug, now)` (link desligado → `null`) e `loadPublicSlots(slug, serviceId, from, now)`: 14 dias a partir de hoje, usa `loadFreeSlots`, resposta só `{ date, times }`. Serviço escondido ou com sinal obrigatório → `null`.
- Tela: Ajustes > Agendamento online (`/ajustes/agendamento`, `SettingsSheet.tsx`); a edição é numa folha.

## Cuidados
- A página pública nunca devolve nome de cliente nem id de agendamento (teste `tests/db/public-booking-read.test.ts`).
- Textos neutros ("o cliente", "estabelecimento"); nunca citar o nome do fundador.
- Testes: `tests/unit/public-slug.test.ts`, `tests/db/public-booking-read.test.ts`.
