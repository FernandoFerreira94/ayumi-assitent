# Avisos do dia e push

Atualizado em 07/12/2026 (main em #384).

**Em linguagem simples:** são os avisos que chegam no celular da profissional mesmo com o app fechado: bom dia antes da primeira cliente, dia de folga, fim do expediente, resumo da semana, datas especiais e, quando tem, aniversariantes. Também avisa quando uma cliente confirma, pede para remarcar ou não responde. Só funciona no celular com o Bubbly instalado.

**Finalidade:** notificações no celular da profissional (Web Push, funciona com o app fechado): bom dia 2 h antes da 1ª cliente, folga (com clima), fim do expediente, roteiro da semana, feriados/datas comemorativas; além dos avisos de WhatsApp (confirmou, quer remarcar, não respondeu).

## Arquivos
- Push: `features/push/webpush.ts` (`pushFromEnv`; emoji do mascote da pessoa no título, cache 5 min), `port.ts` (mesma `tag` substitui o aviso anterior), `core.ts` (`saveSubscription`, `sendToAll`, `notifyPendencias`), `claim.ts` (`saveDeviceSubscription`), `actions.subscribePush`/`unsubscribePush`, `PushToggle.tsx` (no computador não há o que ativar: mostra só a explicação, #358), `PushCard.tsx` (cartão de Ajustes > Notificação, igual no navegador e no app da loja), `NativePushToggle.tsx` (app da loja), `run.ts` (`runPushPendencias`), `enable.ts` (`enablePush`, `disablePushOnSignOut`).
- Avisos: `features/owner-notices/run.ts` (`runOwnerNotices`), `plan.ts` (regra pura: `dueNotices`, `isDayOff`, `dayEndMin`), `core.ts` (`runTenantNotices`, `daySummary`, `testNotice`), `texts.ts` (banco de frases, `pickVariant`), `ai.ts` (texto maior pela IA; sem chave cai no texto pronto), `weather.ts` (Open-Meteo), `holidays.ts`, `device-location.ts` (GPS + BigDataCloud), `mascots.ts`.
- UI: `PushToggle` (`features/push`, `/ajustes/notificacoes`, sem texto longo nem botão de teste desde 13/11; a action `sendTestNotice` ficou sem tela), `LocationToggle.tsx` (Ajustes > Notificações), `NoticeHost.tsx` (`?aviso=<id>` abre o texto num diálogo).
- Worker: fila `owner-notices` a cada 5 min. O parabéns automático à cliente (`birthdays`, 09:00 BRT) é outra fila: ver [clientes.md](clientes.md).

## Dados
- `push_subscriptions`, `owner_notices` (kind, day, variant: garante uma vez por dia), `tenants` (localização, `location_source`).

## Ligações
- **Usa:** hours (expediente/folga), appointments e blocks (resumo do dia), push.
- **Usado por:** worker, messaging/reminders/webhook (push), components/brand (mascote).

## Cuidados
- Mesmo aparelho, outra conta (30/11): sair da conta (`signOutAndReload`) desliga o aviso do aparelho antes (servidor + aparelho, máx. 2 s). Ao ligar, `saveDeviceSubscription` apaga a inscrição do mesmo endpoint em outro estúdio (como dono do banco; a RLS esconde a linha) e grava no atual. Sem isso o estúdio antigo seguia mandando push (com nome/texto de cliente) e a RLS recusava gravar a nova.
- Precisa de VAPID (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`) em web e worker.
- Toda regra de horário em `plan.ts` (pura e testada); fuso do estúdio.
- Falha de clima/IA nunca bloqueia o aviso.
- Bom dia (07/12): `DaySummary.birthdays` (primeiros nomes de quem faz aniversário hoje, sem anonimizadas) vira a linha "Hoje é aniversário de Ana e Bia 🎂" no resumo da manhã; dia sem cliente marcado mas com aniversariante usa a frase de agenda livre + a linha (`isEmptyDay`). `daySummary(tx, rows, today)` consulta `listBirthdays`.
- Textos visíveis dizem "estabelecimento" (não "salão" nem "estúdio") desde 03/12; nomes de tabela e código não mudaram.
- Mudou aqui: Redeploy do **worker**.
- Testes: `tests/db/push.test.ts`, `tests/unit/owner-notices.test.ts`, `push-schema.test.ts`.

- Push também é usado pelo painel do dono (`admin/alerts.notifyAdmins`: cadastro novo, resumo das 9h, suporte) e pelo suporte (`sendToAll` ao salão). Ver [admin.md](admin.md) e [suporte.md](suporte.md).
- App da loja: push nativo (FCM/APNs). `pushFromEnv` roteia pelo endpoint (`fcm:`/`apns:` vs URL Web Push); canal sem env lança erro comum (não apaga a inscrição). Ver [apps-loja.md](apps-loja.md).

## Avisos de WhatsApp para a dona (conferido em 07/12/2026)
- Resposta da cliente ao lembrete: `messaging/inbound` manda push (`sendToAll`) com título "{nome} confirmou o horário", "quer cancelar", "quer remarcar" (com o dia pedido, abre `/pendencias`), "precisa de você" (IA sem certeza, uma vez por pergunta) ou "mais de um horário em aberto"; o corpo é o texto da cliente cortado em 140 caracteres e toca para `/agenda?conversa=<id>`. Não há push quando a dona escreveu para a cliente nas últimas 12 h.
- Sino (`notifications/core.ts`): mensagens (só confirmou/cancelar/remarcar), "não respondeu" (60 min depois do 2º aviso), pendências, aniversário que não saiu, WhatsApp e Google desconectados.
- Bolha da Bubbly: quem pede uma pessoa gera push só aos admins (`admin/alerts.notifyAdmins`, tag `bolha-human`, sem telefone nem texto). Ver [bolha.md](bolha.md) (Parte B).
- Não existe configuração por tipo de aviso de WhatsApp: o push liga/desliga junto de Ajustes > Notificações.

## Lista de espera: horário aberto (08/12/2026, onda 2)
- Detecção no job, não em gancho: fila `waitlist-offers` do worker (a cada 5 min) chama `waitlist/run.ts` (`runWaitlist` → `notifyWaitlist` por estúdio): vence entradas velhas, `matchWaitlist` acha os horários livres (14 dias, via `loadFreeSlots`) que servem (`fits`, duração = soma dos serviços + maior intervalo, 1º horário por entrada por dia) e grava `waitlist_offers` (UNIQUE `entry_id, slot_start`, migration 0126) com `ON CONFLICT DO NOTHING`; só o que entrou é avisado, num único push (tag `waitlist`).
- Sino: `waitlistAvisos` (tom info, "Abriu quinta 14h" + quem quer) usa o `matchWaitlist` ao vivo; some quando o horário é ocupado. Botões **Agendar** e **Oferecer** (abre `features/waitlist/OfferSheet`: escolhe a pessoa da fila, chave do sinal com máscara de dinheiro, prévia do `offerDraftAction`, envia com `offerWaitlistSlotAction`; "Abrir no meu WhatsApp" na folha faz o antigo **Chamar**: `openConversation`, conversa com convite pronto). Oferta aberta (`offered`/`declined`/`ask_day`) da 1ª da fila vem de `loadOpeningOffers` (`waitlist/offers-state.ts`, por `offerKey`) e vira "Oferta enviada há X min" e botão **Ver oferta** (folha em leitura, com "Oferecer a outra pessoa"). O botão **Agendar** é o de antes (`openNewAppointment` já preenchido, com `waitlistEntryId`, que o agendar grava: ver agenda.md). O sino olha só 7 dias (`BELL_HORIZON_DAYS`), o worker 14. "Chamar" com a conversa dessa cliente já aberta troca o texto (`key` no `ChatSheet`).
- Mudou aqui: Redeploy do **worker** e da web. Testes: `tests/unit/waitlist-avisos.test.ts`, `tests/db/waitlist-match.test.ts`.
