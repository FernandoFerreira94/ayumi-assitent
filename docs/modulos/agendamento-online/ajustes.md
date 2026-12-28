# Agendamento online · Ajustes

Parte da ficha [Agendamento online](../agendamento-online.md).

## Colunas e ajustes da v2
- `tenants.public_window_days` (CHECK 7/14/30), `public_pay_full`, `public_waitlist_on` (padrão ligado); `appointments.public_hold_until`; `waitlist_entries.invited_at`; tabela `public_booking_devices` (RLS por tenant, só hash do token). `settings.ts`: `PublicSettingsInput` ganha `windowDays/payFull/waitlistOn` (`payFull` gravado false com `needsOk`), `PublicSettings` ganha também `payOnline` (`deposit_mode = mercadopago` + `payment_accounts.status = active`) e `waitlistCount`; `setPublicBookingOn` + `togglePublicBookingAction` ligam/desligam sem reenviar a folha. `tenantBySlug` devolve `windowDays/payFull/waitlistOn/needsOk`.

## Estado
- Migration `0130_public_booking.sql`: `tenants.public_slug` (UNIQUE, CHECK `^[a-z0-9](../-?[a-z0-9]){2,29}$`), `public_booking_on`, `public_needs_ok`; `services.public_visible` (padrão sim) e `services.deposit_required` (padrão não; ainda sem tela, só o link o lê). A Task 7 acrescentou as tabelas do código neste mesmo arquivo.
- `features/public-booking/slug.ts` (puro): `normalizeSlug`, `slugProblem`, `RESERVED_SLUGS`.
- `settings.ts`: `loadPublicSettings`, `savePublicSettings(tx, tenantId, input)`; ligar exige WhatsApp (`WHATSAPP_REQUIRED`); endereço em uso por outro estabelecimento → `SLUG_TAKEN` (UNIQUE do banco, num savepoint, porque a RLS esconde a linha do outro). `actions.ts` confere o WhatsApp ao vivo (`whatsappState`) antes de ligar.
- `public.ts`: `loadPublicPage(slug, now)` (link desligado → `null`) e `loadPublicSlots(slug, serviceId, from, now)`: `tenants.public_window_days` (7/14/30, padrão 14) a partir de hoje, usa `loadFreeSlots`, resposta só `{ date, times }`. Serviço escondido ou com sinal obrigatório → `null`.
- Tela: Ajustes > Agendamento online (`/ajustes/agendamento`), com dois visuais pela chave do vidro (`glassEnabled`).

## Sem a chave do vidro
`OnlineCard.tsx`: cartão com ícone `calLink`, chave otimista (`togglePublicBookingAction`, reverte com a mensagem do catálogo), link e Compartilhar (`navigator.share`, senão copia) e cartão "Como funciona" (resumo; Editar abre a folha). `SettingsSheet.tsx`: folha com confirmação, período 7/14/30, pagamento (escondido com "Espera meu ok"; sem Mercado Pago, "Conectar Mercado Pago"), fila, serviços e endereço.

## Com a chave do vidro
- `online/OnlineScreen.tsx` (+ `LinkCard`, `PayWays`, `LinkRules`, `sheets`), dados de `online-view.ts` (`loadOnlineView`: nunca a chave Pix inteira; `freeSlug` sugere o endereço pelo nome na primeira vez).
- Não há botão Salvar: cada ajuste chama a sua ação (`updatePublicSettingsAction(patch)` grava só o que veio; `turnOnPublicBookingAction(slug)` grava endereço e liga juntos). A tela é otimista e volta no erro. "Como você recebe" só mostra o meio em uso: chave Pix, conta do Mercado Pago, cartão e valor do sinal mudam só em Pagamentos › Configurar (`/pagamentos?aba=configurar&de=link`, que volta para cá).
- "Como você recebe": "Em uso" é o `salonPayWay` (o mesmo do link), não só o `deposit_mode`. É a mesma escolha de Pagamentos.
- Sinal geral: `tenants.public_deposit` ("Cobrar ao agendar: Nada ou Sinal de X%").
- Conectar o Mercado Pago daqui usa `/api/payments/mercadopago/connect?de=link`; a volta cai em `/ajustes/agendamento?mp=ok|erro|cancelado` (cookie `mp_from`).
- O Aprovar do sino (`ApproveSheet.tsx`) também tem os dois visuais, com as mesmas regras.
- Peças em vidro: `features/public-booking/LinkGlass.tsx` (as mesmas do link).
- Testes: `tests/db/public-settings-patch.test.ts`, `tests/unit/online-screen.test.tsx`, `tests/unit/approve-glass.test.tsx`, `tests/e2e/vidro-agendamento.spec.ts` (usuária `e2e-vidro-agendamento`). Ligar com sucesso não dá para testar no e2e (o estado ao vivo do WhatsApp não tem falso); fica nos testes de unidade e de banco.
