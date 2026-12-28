# Avisos do dia e push

Atualizado em 07/12/2026 (main em #384).

**Em linguagem simples:** são os avisos que chegam no celular da profissional mesmo com o app fechado: bom dia antes da primeira cliente, dia de folga, fim do expediente, resumo da semana, datas especiais e, quando tem, aniversariantes. Também avisa quando uma cliente confirma, pede para remarcar ou não responde, e quando mudam a agenda de quem atende. Só funciona no celular com o Bubbly instalado.

**Finalidade:** notificações no celular da profissional (Web Push, funciona com o app fechado): bom dia 2 h antes da 1ª cliente (sempre antes do meio-dia, no máximo às 11h; não há "boa tarde"), folga (com clima), fim do expediente, roteiro da semana, feriados/datas comemorativas; além dos avisos de WhatsApp (confirmou, quer remarcar, não respondeu) e de mudança na agenda.

## Arquivos
- Push: `features/push/webpush.ts` (`pushFromEnv`; emoji do mascote da pessoa no título, cache 5 min), `port.ts` (mesma `tag` substitui o aviso anterior), `core.ts` (`saveSubscription`, `sendToAll`, `notifyPendencias`), `claim.ts` (`saveDeviceSubscription`), `actions.subscribePush`/`unsubscribePush`, `PushToggle.tsx` (no computador não há o que ativar: mostra só a explicação, #358), `PushCard.tsx` (cartão de Ajustes > Notificação, igual no navegador e no app da loja), `NativePushToggle.tsx` (app da loja), `run.ts` (`runPushPendencias`), `enable.ts` (`enablePush`, `disablePushOnSignOut`).
- Avisos: `features/owner-notices/run.ts` (`runOwnerNotices`), `plan.ts` (regra pura: `dueNotices`, `isDayOff`, `dayEndMin`), `core.ts` (`runTenantNotices`, `daySummary`, `testNotice`), `phrases.ts` (bancos de frases, regras de cada frase e reserva fixa), `ai-filter.ts` (descarta da IA a estação errada e o que supõe gênero, equipe ou agenda cheia), `texts.ts` (monta o texto com os dados, `pickVariant`), `generate.ts`, `months.ts`, `month-run.ts`, `month-actions.ts`, `month-name.ts` (frases do mês, abaixo), `weather.ts` (Open-Meteo), `holidays.ts`, `device-location.ts` (GPS + BigDataCloud), `mascots.ts`.
- UI: `PushToggle` (`features/push`, `/ajustes/notificacoes`, sem texto longo nem botão de teste desde 13/11; a action `sendTestNotice` ficou sem tela), `LocationToggle.tsx` (Ajustes > Notificações), `NoticeHost.tsx` (`?aviso=<id>` abre o texto num diálogo).
- Mudança na agenda: `features/appointment-history/` (`changes.ts` e `push-rules.ts` puros, `bell.ts` para o sino, `push-run.ts` para o celular).
- Worker: fila `agenda-changes` a cada 1 min `owner-notices` a cada 5 min e `notice-month` todo dia às 10:00 BRT. O parabéns automático à cliente (`birthdays`, 09:00 BRT) é outra fila: ver [clientes.md](clientes.md).

## Por pessoa (equipe, A5)
- `push/recipients.ts` (regra pura): `appointmentRecipients(members, professionalId)` = login ligado à profissional do atendimento + owner/admin (Set, sem duplicar); sem login dela, só owner/admin (vale para o que vem do cliente e do sistema; mudança feita pela equipe segue a tabela abaixo). `noticeScope(member)`: owner/admin = salão; profissional = só a própria agenda (D5); sem agenda ligada = sem aviso do dia.
- `sendToAll(tx, port, payload, only?)`: `only` = ids de login. Push de resposta da cliente (`messaging/inbound.ts`) e "não respondeu" (`reminders/no-reply.ts`) usam o atendimento; conversa sem atendimento vai só para owner/admin. `team/membership.membersOf(tenantId)` lê os logins (papel dono do banco).
- Avisos do dia: horário e registro (`owner_notices`, uma linha por tipo/dia) seguem o salão; o conteúdo é por login: owner/admin recebem o resumo do salão, profissional o da própria agenda (e só se trabalha no dia). Roteiro da semana da profissional não abre o diálogo (texto compartilhado); datas comemorativas (mensagem para clientes) só para owner/admin.
- Limitação: sem migration não há aviso por profissional em `owner_notices` (unique por salão/tipo/dia), então a hora do aviso da profissional é a do salão. Pendências (`notifyPendencias`, contagem do salão todo) não vão aos aparelhos de profissionais (`members` vindo de `membersOf` em `push/run.ts`). Aparelho de login que não está na equipe (sem vínculo no salão) recebe o aviso do dia e as pendências do salão, como antes da equipe.

## Frases do mês (IA uma vez por mês)
Uma geração serve todos os estabelecimentos; nenhum aviso chama a IA e o pedido leva só o mês e as datas comemorativas.
- **Gerar:** fila `notice-month` → `month-run.runNoticeMonth`. Do dia 20 em diante prepara o mês seguinte; antes disso, o atual só se não houver frases. `generate.generateMonth` faz uma chamada (Haiku, versão em `NOTICE_PROMPT_VERSION`); teto de 3 gerações por mês (`MAX_GENERATIONS`), falha do job só tenta no dia seguinte. Sem `ANTHROPIC_API_KEY` no worker o job nem reserva.
- **Aprovar:** o dono recebe o aviso (`notifyOwner`) e um lembrete 2 dias antes de o mês virar; revisa em Admin > Frases do mês (ver [admin.md](admin.md)).
- **Sortear:** `run.phrasesFor` lê uma vez por rodada só o mês com `approved_at` (o de hoje e o de amanhã: o aviso de 31/12 usa janeiro); `pickVariant` evita repetir o que o estabelecimento recebeu há pouco.
- **Reserva:** sem mês aprovado, com grupo abaixo do mínimo (`phrases.BANKS`) ou com o banco fora, valem as frases fixas. `greetings` só existe para as datas de `months.greetDates`; nas outras, a mensagem à cliente é a fixa.
- **Prova:** `pnpm eval:frases` gera quatro meses no modelo real (grupos no mínimo, até 10% de descarte, nenhuma data trocada). Gasta API (só com o ok do Fernando; não roda no CI). Rodar ao mudar o prompt, `BANKS` ou `phraseProblem`.

## Mudança na agenda e quem recebe o quê
Sino e celular comparam só o antes e o depois do horário (`netChangeFor`): o que foi desfeito não conta. Cada pessoa compara com o que já sabe, a partir da última mudança que ela mesma fez (`sinceOwnChange`). "Própria" = só a agenda ligada ao login; dona ou gerente sem agenda própria não recebe o que é "própria".

| Evento | Profissional (celular · sino) | Dona e gerente | Recepção |
| --- | --- | --- | --- |
| Equipe marca, muda, passa, cancela, recusa ou reabre | própria, inclusive o que saiu dela · igual | própria · igual | nada |
| Equipe confirma, aprova, conclui ou marca falta | nada | nada | nada |
| Cliente marca pelo link | sim · própria | sim · todas | sem celular · todas |
| Cliente remarca na hora pelo link | sim · própria | sim · todas | sem celular · só a linha do link |
| Cliente troca serviço ou pede remarcar/cancelar pelo link | sim · sem linha de mudança | igual | sem celular |
| Cliente aceita oferta de horário ou vaga (WhatsApp) | sim · própria | sim · todas | sem celular · sem linha de mudança |
| Resposta ao lembrete, "não respondeu", oferta sem resposta | sim · própria ou cliente dela | sim · todas (conversa sem horário: celular só delas) | sem celular · linhas de mensagem |
| Sinal pago, reserva do link vencida, horário fixo | sim · sem linha de mudança | igual | sem celular |

- Recepção ligada a uma profissional ("Também atende clientes") recebe no celular o que vem do cliente e do sistema como profissional do horário; mudança da equipe, nunca. Se a leitura da equipe falhar, esses avisos (não os de mudança da equipe) vão a todos os aparelhos.
- "Reabre" na tabela é o cancelado que voltou (`reopened`). Concluído, falta e a volta deles (ou de um confirmado para aguardando), tipos `done`, `no_show` e `resumed`, são registrados mas não avisam. O worker lê o histórico: mudou a trigger ou os tipos, redeploy do worker.
- **Sino** (`loadAgendaChangeAvisos`): horários futuros mexidos nas últimas 72 h, até 10 linhas; o que o sistema fez por último não vira linha.
- **Remarcação pelo link no sino:** linha própria "Pelo link.", menos quando o horário já tem "Novo agendamento pelo link" para quem olha (marcado pelo link nos últimos 7 dias ou esperando o ok), que mostra o horário atual (`bellItems`).
- **Celular** (`runAgendaChangePush`, só mudança da equipe): espera 20 s pelo Desfazer; entre 21h e 6h espera as 6h, menos quando o horário (o antigo ou o novo) é antes das 9h dessa manhã. **Um push por pessoa por rodada** (várias viram "N mudanças na sua agenda"), com tag `agenda-mudou-<id do evento mais novo>` para a próxima rodada tocar em vez de trocar o aviso em silêncio. Profissional desativada não recebe no celular (o vínculo e o aparelho continuam); o sino não muda. Marca `notified_at` **antes** de enviar: melhor perder um push que repetir. Horário que passou, mudança com mais de 24 h ou seguida de outra que não é da equipe: sem push.

## Dados
- `appointment_events` (ver [cartao-e-status.md](agenda/cartao-e-status.md)), `push_subscriptions`, `owner_notices` (kind, day, variant: garante uma vez por dia), `platform_notice_months` (migration 0165: uma linha por mês, sem estabelecimento; só o servidor, sem GRANT para `app_user`), `tenants` (localização, `location_source`).

## Ligações
- **Usa:** hours (expediente/folga), appointments e blocks (resumo do dia), push.
- **Usado por:** worker, messaging/reminders/webhook (push), components/brand (mascote).

## Cuidados
- Mesmo aparelho, outra conta (30/11): sair da conta (`signOutAndReload`) desliga o aviso do aparelho antes (servidor + aparelho, máx. 2 s). Ao ligar, `saveDeviceSubscription` apaga a inscrição do mesmo endpoint em outro estúdio (como dono do banco; a RLS esconde a linha) e grava no atual. Sem isso o estúdio antigo seguia mandando push (com nome/texto de cliente) e a RLS recusava gravar a nova.
- Troca de senha (25/12): `lib/auth.ts#dropPushSubscriptions` apaga as inscrições dos aparelhos que saíram da conta. Logado, fica só a do aparelho que trocou (cabeçalho `x-push-endpoint`, `push/device.ts`); pelo link do e-mail saem todas. `push/PushResync` (layout do app) reenvia a inscrição do aparelho a cada abertura, então quem entra de novo volta a receber sozinho.
- Precisa de VAPID (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`) em web e worker.
- Toda regra de horário em `plan.ts` (pura e testada); fuso do estúdio.
- Falha de clima ou das frases do mês nunca bloqueia o aviso.
- Bom dia (07/12): `DaySummary.birthdays` (primeiros nomes de quem faz aniversário hoje, sem anonimizadas) vira a linha "Hoje é aniversário de Ana e Bia 🎂" no resumo da manhã; dia sem cliente marcado mas com aniversariante usa a frase de agenda livre + a linha (`isEmptyDay`). `daySummary(tx, rows, today)` consulta `listBirthdays`.
- Textos visíveis dizem "estabelecimento" (não "salão" nem "estúdio") desde 03/12; nomes de tabela e código não mudaram.
- Mudou aqui: Redeploy do **worker**.
- Testes: `tests/db/push.test.ts`, `tests/unit/owner-notices.test.ts`, `push-schema.test.ts`, `notice-*.test.ts`, `frases-eval.test.ts`, `month-phrases-panel.test.tsx`.

- Push também é usado pelo painel do dono (`admin/alerts.notifyAdmins`: cadastro novo, resumo das 9h, suporte) e pelo suporte (`sendToAll` só à dona e a quem abriu o chamado). Ver [admin.md](admin.md) e [suporte.md](suporte.md).
- App da loja: push nativo (FCM/APNs). `pushFromEnv` roteia pelo endpoint (`fcm:`/`apns:` vs URL Web Push); canal sem env lança erro comum (não apaga a inscrição). Ver [apps-loja.md](apps-loja.md).

## Avisos de WhatsApp para a dona (conferido em 07/12/2026)
- Resposta da cliente ao lembrete: `messaging/inbound` manda push (`sendToAll`) com título "{nome} confirmou o horário", "quer cancelar", "quer remarcar" (com o dia pedido, abre `/pendencias`), "precisa de você" (IA sem certeza, uma vez por pergunta) ou "mais de um horário em aberto"; o corpo é o texto da cliente cortado em 140 caracteres e toca para `/agenda?conversa=<id>`. Não há push quando a dona escreveu para a cliente nas últimas 12 h.
- Sino (`notifications/core.ts`): mudança na agenda e agendamento pelo link (seções acima), mensagens (só confirmou/cancelar/remarcar), "não respondeu" (60 min depois do 2º aviso), pendências, aniversário que não saiu, WhatsApp e Google desconectados.
- Bolha da Bubbly: quem pede uma pessoa gera push só aos admins (`admin/alerts.notifyAdmins`, tag `bolha-human`, sem telefone nem texto). Ver [bolha.md](bolha.md) (Parte B).
- Não existe configuração por tipo de aviso de WhatsApp: o push liga/desliga junto de Ajustes > Notificações.

## Lista de espera: horário aberto (08/12/2026, onda 2)
- Detecção no job, não em gancho: fila `waitlist-offers` do worker (a cada 5 min) chama `waitlist/run.ts` (`runWaitlist` → `notifyWaitlist` por estúdio): vence entradas velhas, `matchWaitlist` acha os horários livres (14 dias, via `loadFreeSlots`) que servem (`fits`, duração = soma dos serviços + maior intervalo, 1º horário por entrada por dia) e grava `waitlist_offers` (UNIQUE `entry_id, slot_start`, migration 0126) com `ON CONFLICT DO NOTHING`; só o que entrou é avisado, num único push (tag `waitlist`) para a profissional padrão, dona e gerente.
- Sino: `waitlistAvisos` (tom info, "Abriu quinta 14h" + quem quer) usa o `matchWaitlist` ao vivo; some quando o horário é ocupado. Ao abrir o card, **Agendar** e **Oferecer** (abre `features/waitlist/OfferSheet`: escolhe a pessoa da fila, chave do sinal com máscara de dinheiro, prévia do `offerDraftAction`, envia com `offerWaitlistSlotAction`; "Abrir no meu WhatsApp" na folha faz o antigo **Chamar**: `openConversation`, conversa com convite pronto). Oferta aberta (`offered`/`declined`/`ask_day`) da 1ª da fila vem de `loadOpeningOffers` (`waitlist/offers-state.ts`, por `offerKey`) e vira "Oferta enviada há X min" e botão **Ver oferta** (folha em leitura, com "Oferecer a outra pessoa"). O botão **Agendar** é o de antes (`openNewAppointment` já preenchido, com `waitlistEntryId`, que o agendar grava: ver agenda.md). O sino olha só 7 dias (`BELL_HORIZON_DAYS`), o worker 14. "Chamar" com a conversa dessa cliente já aberta troca o texto (`key` no `ChatSheet`).
- Mudou aqui: Redeploy do **worker** e da web. Testes: `tests/unit/waitlist-avisos.test.ts`, `tests/db/waitlist-match.test.ts`.

## Feriado de folga, 7 dias antes (28/12)
- `owner_notices` kind `holiday_off` (`day` = o feriado, uma pergunta por data, 10h às 20h, só dona e gerente), pelo worker `owner-notices`. Toque abre `?aviso=<id>` com `holidays/HolidayAsk`: manter a folga ou abrir (`answerHoliday` grava `answered_at`).
- Sino: `notifications/core.holidayAvisos` mostra a pergunta sem resposta enquanto o dia continua como folga, mesmo sem push.
