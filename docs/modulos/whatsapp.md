# WhatsApp, conversas e sino

_Atualizado em 26/12/2026. O agente de IA (Bolha) tem ficha própria: [bolha.md](bolha.md)._

**Finalidade:** ligar o número do estúdio (Evolution API, código de pareamento), mandar mensagens (agendamento, lembretes, avulsas), receber respostas, deixar a IA ler o texto livre da cliente e avisar a dona pelo sino e push.

Conferido com a main em #384 (07/12/2026). O bot de WhatsApp da própria Bubbly (Bolha, vendas e suporte) tem ficha própria: [bolha.md](bolha.md). Aqui fica só o WhatsApp dos salões.

## Onde está cada assunto

| Vai mexer em… | Abra |
|---|---|
| o que acontece quando a cliente responde: IA, remarcar, cancelar, oferta | [respostas da cliente](whatsapp/respostas-da-cliente.md) |
| tiques, mensagens pelo cartão, divulgação, bot, número da equipe | [envio](whatsapp/envio.md) |
| API oficial: conexão, modelos, webhook, janela de 24h | [whatsapp oficial (meta)](whatsapp/oficial-meta.md) |

## Regras que não podem quebrar

- Nunca logar texto de mensagem, telefone completo, token ou segredo.
- Resposta da cliente por texto livre nunca cancela nem move o horário sozinha: leia [respostas da cliente](whatsapp/respostas-da-cliente.md).
- Web e worker precisam de `EVOLUTION_URL` e `EVOLUTION_API_KEY`.

## Arquivos

- Conexão: `features/whatsapp/core.ts` (`instanceName` = `studio-<id>`, `renewPairing` (código sempre novo), `renewOnce`, `currentState`), `webhook.ts` (garante webhook na instância), `actions.ts`, `WhatsAppCard.tsx`, `QrImage.tsx`, `pairing-guide.tsx` (3 passos ilustrados do código de pareamento, versão iPhone e Android; o sistema vem de `install/platform.detectPlatform` e a dona troca no seletor iPhone|Android, pois o WhatsApp do estúdio pode estar em outro celular; o passo 3 mostra o código real nas caixas). Admin Evolution: `messaging/evolution-admin.ts`. Timer do código: `pairing-timer.ts` (prazo e fases puros + `useNow`).
- Envio: `messaging/port.ts` (porta), `evolution.ts` (implementação, `messagingForInstance`), `send.ts` (avulsa), `booking-send.ts` (`sent`/`failed`/`skipped`; põe o link do convite .ics, ver `agenda.md`). Avisos por situação, todos pela mesma porta e gravados em `messages`: `cancel-send.ts` (cancelamento, texto editável), `reschedule-send.ts` (horário remarcado, nova tentativa em 5 min), `deposit-send.ts` (sinal recebido), `pay-instructions.ts` + `pay-state.ts` (como pagar o sinal, com Pix copia e cola; estados `nopay`/`code`/`resend`/`failed`, até 3 tentativas, #377), `pending.ts` + `pending-rules.ts` (respostas guardadas na noite que saem às 6h), `appointment-messages.ts` (envio manual pelo cartão). Textos e liga/desliga ficam na Central (ver `lembretes.md`).
- Entrada: `app/api/whatsapp/webhook/route.ts` (MESSAGES_UPSERT; segredo na URL via `webhook-url.ts`, derivado do `BETTER_AUTH_SECRET`) → `messaging/inbound.handleInbound` → `replies.parseUpsert` → decisão (02/12, ordem abaixo em "Silêncio por padrão"): número sozinho pela regra, senão IA `classify.ts` + `ai-policy.planAiReply` (aplica confirmar/reagendar/cancelar com certeza ≥ 0,9), com `replies.parseIntent` de reserva → `reminders/text.replyText`.
- Entrega e respostas não entendidas: `delivery.ts`/`delivery-state.ts` (tiques), `unclear.ts`/`unclear-rules.ts`/`unclear-actions.ts`/`unclear-admin.ts` (ver seção abaixo).
- Saldo de mensagens (só provedor `gupshup`, em que a Bubbly paga o envio): `whatsapp/usage-view.ts` (`loadUsageView`) e `UsageCard.tsx` em Ajustes > WhatsApp, acima do `OfficialCard`, que com o saldo zerado diz que nada sai. Textos de pausa por plano em `usage-text.ts`. `usesOfficialWhatsApp` vale para `gupshup` mesmo sem a chave da Meta (nunca QR code). A compra é a folha `BuyPackSheet.tsx`, aberta pelo `UsageSection.tsx`; na volta do Mercado Pago, `PackConfirming.tsx` confirma. Para `gupshup`, conectar pela Meta fica bloqueado (tela e ação), porque trocaria o provedor e o saldo deixaria de valer. Em todas as telas, `features/shell/UsageBanner.tsx` avisa aos 80% (só a dona) e quando para (todos); o layout `(app)` só consulta o saldo para `gupshup` e erro de leitura não derruba a tela. O "Comprar" da faixa leva a `/ajustes/whatsapp?comprar=1`.
- Conversa: `store.ts` (`recordMessage`, `listConversation`, `markRead`, `listUnread`), `actions.ts`, `ChatSheet.tsx`, `ConversationHost.tsx` (`?conversa=<id>` abre por cima de qualquer tela).
- Sino: `features/notifications/core.ts` (`buildAvisos`: mensagens, não respondeu, pendências), `NotificationsSheet.tsx`, `components/nav/NotificationBell.tsx`.

## Dados

- `messages` (direction, kind, body, intent, external_id, read_at, `delivery` + `delivery_at` desde 0089), `tenants.whatsapp_instance`, configs de IA em `tenants` (`ai_enabled`, `ai_rules`), `appointments.ai_handoff_at`.

## Ligações

- **Usa:** appointments (muda status), push (avisa a dona), reminders (textos/estado dos avisos), perfil (telefone comercial como sugestão ao conectar).
- **Usado por:** reminders e worker (porta de envio), appointments (mensagem de agendamento), clients (conversa), shell (estado na casca).

## Regras de negócio

- Cancelar/remarcar pela cliente = "quer remarcar" (`reschedule_requested`); horário segue reservado, a dona decide (salvo quando a cliente escolhe uma das opções do "Remarcar sozinho", ligado por padrão: ver [respostas da cliente](whatsapp/respostas-da-cliente.md)).
- Conectar: o campo do número vem com o telefone comercial do Meu perfil (`tenants.business_phone`), editável; Ajustes > WhatsApp lê e passa `profilePhone` ao `WhatsAppCard`.
- Aviso antes de conectar (`WhatsAppWarning.tsx`): ao ligar o interruptor, antes do número e do QR, abre folha (celular) ou diálogo (desktop) dizendo que as mensagens já saem ao conectar, com o resumo da Central por grupo (`reminders/center.groupsBrief` + `briefBadge`, lido em `settings/connection-bodies.tsx`). "Revisar mensagens" vai para /ajustes/mensagens e marca a visita em sessionStorage (não repete); "Já revisei, conectar" segue; X/arrastar/Esc fecha sem ligar.
- Textos educados, sem o nome da cliente por padrão e na 1ª pessoa (24/11). IA sempre ligada; lê as respostas ao lembrete e aplica só com certeza alta.
- Sino/push só para: confirmou, pediu cancelar, pediu remarcar, não respondeu (e WhatsApp desconectado).

## Em vidro (só com a chave)
- **Áudio do cliente** (prancha 12): `AudioBalao.tsx` toca o áudio recebido. O app **não guarda** o arquivo: `api/conversas/audio/[id]` confere o dono da mensagem e baixa da Evolution na hora, em MP4 por causa do iPhone (`messaging/audio.ts`, `store.playableAudio`). Só mensagem recebida, só número na Evolution; no oficial (Meta/Gupshup) continua "[áudio]". Áudio que o WhatsApp já apagou mostra "Tentar baixar de novo". Precisa de `media-src blob:` na CSP (`next.config.ts`).
- Desconectar pergunta em `ui/Pergunta`; as mensagens do mês (`UsageCard`) usam `ui/Tubo`.
- Conversa (`ChatSheet`): `.campo-preso` + `ui/CorpoConversa`, a conversa passa por trás. Aviso "sem telefone" e envio pelo app (`AppHandoff`) seguem fora da rolagem.

## Cuidados

- Webhook não é assinado pela Evolution: o token da URL é **por instância** (`HMAC(BETTER_AUTH_SECRET, "whatsapp-webhook:<instância>")`) e a rota só aceita se bater com o `instance` do corpo. O worker reaponta todas as instâncias ao iniciar. O token antigo (único para todas) foi removido em 17/11: sem token da própria instância, 401. Trocar o `BETTER_AUTH_SECRET` troca todos os tokens (reiniciar o worker reaponta).
- Nunca logue texto de mensagem nem telefone completo.
- Erros da porta: 401/403/404 = `MessagingOfflineError` (reconectar); 400 = `MessagingRejectedError` (número recusado, não repetir; avulsa mostra `WHATSAPP_INVALID_NUMBER`); rede/5xx = `MessagingTransientError` (tentar de novo). Para log use `sendFailReason(e)`.
- Web e worker precisam de `EVOLUTION_URL` e `EVOLUTION_API_KEY`.
- Imagem da Evolution (`infra/evolution`): além do ack de `<status>`, `patch-presence.cjs` impede o Baileys 7.0.0-rc.9 de marcar o número como online a cada `creds.update` (o celular parava de notificar). Versão nova do Baileys faz o build falhar: revisar os dois patches. Mergear mudança nessa pasta reinicia a Evolution.
- Código de pareamento (29/11, prancha P1): a Evolution 2.3.7 troca o código a cada QR (`qrTimeout` 45 s) e o back não devolve a expiração. A tela conta 40 s (45 s menos 5 s de margem) a partir de quando recebeu o código, pelo relógio (`Date.now`, recalcula no `visibilitychange`); nos últimos 10 s fica em `--wait`; vencido risca o código, apaga o QR, desativa Copiar e destaca "Gerar novo código". O número que corre fica em `role="timer"` com `aria-live="off"`; só as mudanças de fase vão para a região `role="status"`.
- "Gerar código de conexão" e "Gerar novo código" passam por `renewPairing`: com a instância em `connecting`, `/instance/connect` devolve o código guardado (nem troca de número), então faz logout, espera fechar, conecta de novo e repete o connect até vir um código diferente do anterior (ou `WHATSAPP_UNAVAILABLE`). Instância já `open` não é derrubada (a tela vai para Conectado). `renewOnce` junta cliques simultâneos do mesmo estúdio. Testes: `tests/unit/whatsapp-renew.test.ts`, `whatsapp-pairing-timer.test.ts`, `whatsapp-card.test.tsx`.
- Testes: `tests/db/whatsapp-inbound.test.ts`, `tests/e2e/mensagem.spec.ts`, `tests/unit/whatsapp-replies.test.ts`, `ai-policy.test.ts`, `evolution.test.ts`, `send-direct.test.ts`, `notifications.test.ts`.
- SAIR/VOLTAR no webhook: ver `lembretes.md` (opt-out). Cartão da cliente mostra "Não recebe lembretes automáticos".
- Limites (`messaging/quota.ts`): 150 mensagens manuais por dia por estúdio (`sendClientMessage` → `RATE_LIMITED`); texto da cliente para a IA cortado em 500 caracteres e regras da dona em 1.000. Teto de custo da IA (30/11): o modelo lê no máximo 3 mensagens da cliente por pergunta (`AI_MAX_READS_PER_QUESTION`, contadas desde o lembrete em `inbound.ts`); da 4ª em diante a dona lê. Constantes viram limite por plano na cobrança.
