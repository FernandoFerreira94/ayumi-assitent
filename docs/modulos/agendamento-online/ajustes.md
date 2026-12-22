# Agendamento online · Ajustes

Parte da ficha [Agendamento online](../agendamento-online.md).

## Colunas e ajustes da v2
- `tenants.public_window_days` (CHECK 7/14/30), `public_pay_full`, `public_waitlist_on` (padrão ligado); `appointments.public_hold_until`; `waitlist_entries.invited_at`; tabela `public_booking_devices` (RLS por tenant, só hash do token). `settings.ts`: `PublicSettingsInput` ganha `windowDays/payFull/waitlistOn` (`payFull` gravado false com `needsOk`), `PublicSettings` ganha também `payOnline` (`deposit_mode = mercadopago` + `payment_accounts.status = active`) e `waitlistCount`; `setPublicBookingOn` + `togglePublicBookingAction` ligam/desligam sem reenviar a folha. `tenantBySlug` devolve `windowDays/payFull/waitlistOn/needsOk`.

## Estado
- Migration `0130_public_booking.sql`: `tenants.public_slug` (UNIQUE, CHECK `^[a-z0-9](../-?[a-z0-9]){2,29}$`), `public_booking_on`, `public_needs_ok`; `services.public_visible` (padrão sim) e `services.deposit_required` (padrão não; ainda sem tela, só o link o lê). A Task 7 acrescentou as tabelas do código neste mesmo arquivo.
- `features/public-booking/slug.ts` (puro): `normalizeSlug`, `slugProblem`, `RESERVED_SLUGS`.
- `settings.ts`: `loadPublicSettings`, `savePublicSettings(tx, tenantId, input)`; ligar exige WhatsApp (`WHATSAPP_REQUIRED`); endereço em uso por outro estabelecimento → `SLUG_TAKEN` (UNIQUE do banco, num savepoint, porque a RLS esconde a linha do outro). `actions.ts` confere o WhatsApp ao vivo (`whatsappState`) antes de ligar.
- `public.ts`: `loadPublicPage(slug, now)` (link desligado → `null`) e `loadPublicSlots(slug, serviceId, from, now)`: `tenants.public_window_days` (7/14/30, padrão 14) a partir de hoje, usa `loadFreeSlots`, resposta só `{ date, times }`. Serviço escondido ou com sinal obrigatório → `null`.
- Tela: Ajustes > Agendamento online (`/ajustes/agendamento`). `OnlineCard.tsx`: cartão com ícone `calLink`, chave otimista (`togglePublicBookingAction`, reverte com a mensagem do catálogo), link e Compartilhar (`navigator.share`, senão copia) e cartão "Como funciona" (resumo; Editar abre a folha). `SettingsSheet.tsx`: folha com confirmação, período 7/14/30, pagamento (escondido com "Espera meu ok"; sem Mercado Pago, "Conectar Mercado Pago"), fila, serviços e endereço.
