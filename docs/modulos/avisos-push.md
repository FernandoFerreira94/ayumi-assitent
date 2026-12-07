# Avisos do dia e push

**Finalidade:** notificações no celular da profissional (Web Push, funciona com o app fechado): bom dia 2 h antes da 1ª cliente, folga (com clima), fim do expediente, roteiro da semana, feriados/datas comemorativas; além dos avisos de WhatsApp (confirmou, quer remarcar, não respondeu).

## Arquivos
- Push: `features/push/webpush.ts` (`pushFromEnv`; emoji do mascote da pessoa no título, cache 5 min), `port.ts` (mesma `tag` substitui o aviso anterior), `core.ts` (`saveSubscription`, `sendToAll`, `notifyPendencias`), `claim.ts` (`saveDeviceSubscription`), `actions.subscribePush`/`unsubscribePush`, `PushToggle.tsx`, `enable.ts` (`enablePush`, `disablePushOnSignOut`).
- Avisos: `features/owner-notices/run.ts` (`runOwnerNotices`), `plan.ts` (regra pura: `dueNotices`, `isDayOff`, `dayEndMin`), `core.ts` (`runTenantNotices`, `daySummary`, `testNotice`), `texts.ts` (banco de frases, `pickVariant`), `ai.ts` (texto maior pela IA; sem chave cai no texto pronto), `weather.ts` (Open-Meteo), `holidays.ts`, `device-location.ts` (GPS + BigDataCloud), `mascots.ts`.
- UI: `PushToggle` (`features/push`, `/ajustes/notificacoes`, sem texto longo nem botão de teste desde 13/11; a action `sendTestNotice` ficou sem tela), `LocationToggle.tsx` (Ajustes > Notificações), `NoticeHost.tsx` (`?aviso=<id>` abre o texto num diálogo).
- Worker: fila de avisos a cada 5 min.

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
- Mudou aqui: Redeploy do **worker**.
- Testes: `tests/db/push.test.ts`, `tests/unit/owner-notices.test.ts`, `push-schema.test.ts`.

- Push também é usado pelo painel do dono (`admin/alerts.notifyAdmins`: cadastro novo, resumo das 9h, suporte) e pelo suporte (`sendToAll` ao salão). Ver [admin.md](admin.md) e [suporte.md](suporte.md).
- App da loja: push nativo (FCM/APNs). `pushFromEnv` roteia pelo endpoint (`fcm:`/`apns:` vs URL Web Push); canal sem env lança erro comum (não apaga a inscrição). Ver [apps-loja.md](apps-loja.md).
