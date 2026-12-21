# WhatsApp, conversas e sino

_Atualizado em 07/12/2026. O agente de IA (Bolha) tem ficha própria: [bolha.md](bolha.md)._

**Finalidade:** ligar o número do estúdio (Evolution API, código de pareamento), mandar mensagens (agendamento, lembretes, avulsas), receber respostas, deixar a IA ler o texto livre da cliente e avisar a dona pelo sino e push.

Conferido com a main em #384 (07/12/2026). O bot de WhatsApp da própria Bubbly (Bolha, vendas e suporte) tem ficha própria: [bolha.md](bolha.md). Aqui fica só o WhatsApp dos salões.

## Arquivos

- Conexão: `features/whatsapp/core.ts` (`instanceName` = `studio-<id>`, `renewPairing` (código sempre novo), `renewOnce`, `currentState`), `webhook.ts` (garante webhook na instância), `actions.ts`, `WhatsAppCard.tsx`, `QrImage.tsx`, `pairing-guide.tsx` (3 passos ilustrados do código de pareamento, versão iPhone e Android; o sistema vem de `install/platform.detectPlatform` e a dona troca no seletor iPhone|Android, pois o WhatsApp do estúdio pode estar em outro celular; o passo 3 mostra o código real nas caixas). Admin Evolution: `messaging/evolution-admin.ts`. Timer do código: `pairing-timer.ts` (prazo e fases puros + `useNow`).
- Envio: `messaging/port.ts` (porta), `evolution.ts` (implementação, `messagingForInstance`), `send.ts` (avulsa), `booking-send.ts` (`sent`/`failed`/`skipped`; põe o link do convite .ics, ver `agenda.md`). Avisos por situação, todos pela mesma porta e gravados em `messages`: `cancel-send.ts` (cancelamento, texto editável), `reschedule-send.ts` (horário remarcado, nova tentativa em 5 min), `deposit-send.ts` (sinal recebido), `pay-instructions.ts` + `pay-state.ts` (como pagar o sinal, com Pix copia e cola; estados `nopay`/`code`/`resend`/`failed`, até 3 tentativas, #377), `pending.ts` + `pending-rules.ts` (respostas guardadas na noite que saem às 6h), `appointment-messages.ts` (envio manual pelo cartão). Textos e liga/desliga ficam na Central (ver `lembretes.md`).
- Entrada: `app/api/whatsapp/webhook/route.ts` (MESSAGES_UPSERT; segredo na URL via `webhook-url.ts`, derivado do `BETTER_AUTH_SECRET`) → `messaging/inbound.handleInbound` → `replies.parseUpsert` → decisão (02/12, ordem abaixo em "Silêncio por padrão"): número sozinho pela regra, senão IA `classify.ts` + `ai-policy.planAiReply` (aplica confirmar/reagendar/cancelar com certeza ≥ 0,9), com `replies.parseIntent` de reserva → `reminders/text.replyText`.
- Entrega e respostas não entendidas: `delivery.ts`/`delivery-state.ts` (tiques), `unclear.ts`/`unclear-rules.ts`/`unclear-actions.ts`/`unclear-admin.ts` (ver seção abaixo).
- Conversa: `store.ts` (`recordMessage`, `listConversation`, `markRead`, `listUnread`), `actions.ts`, `ChatSheet.tsx`, `ConversationHost.tsx` (`?conversa=<id>` abre por cima de qualquer tela).
- Sino: `features/notifications/core.ts` (`buildAvisos`: mensagens, não respondeu, pendências), `NotificationsSheet.tsx`, `components/nav/NotificationBell.tsx`.

## Dados

- `messages` (direction, kind, body, intent, external_id, read_at, `delivery` + `delivery_at` desde 0089), `tenants.whatsapp_instance`, configs de IA em `tenants` (`ai_enabled`, `ai_rules`), `appointments.ai_handoff_at`.

## Tiques (enviada, entregue, lida), 03/12

- Toda mensagem enviada por nós (`recordMessage` com `external_id`, menos `phone`) nasce `delivery = pending`. O webhook também assina `MESSAGES_UPDATE` (`evolution-admin.setWebhook`; o worker reaponta as instâncias ao iniciar) e `messaging/delivery.ts` aplica: `SERVER_ACK` = sent (1 tique, WhatsApp recebeu), `DELIVERY_ACK` = delivered (chegou no celular), `READ`/`PLAYED` = read (azul), `ERROR` = failed. Só avança (`delivery-state.advances`). Aviso de envio ainda não gravado: 2ª tentativa após 1,5 s (só sent/pending).
- Telas: folha "Mensagens ao cliente" e a linha do cartão (`ClientMessagesSheet.summary`), linha do link na linha do tempo do sinal (`OnlineDepositStatus`, último envio com `/p/` do horário; sem envio = "O link ainda não saiu"). Desenho em `messaging/ui/DeliveryTicks.tsx`; cor `--read`. Lida depende da confirmação de leitura do cliente (texto na folha). `null` = mensagem antiga: "Enviada".
- Evolution 2.3.7 só manda o update se guardar as mensagens (`DATABASE_SAVE_DATA_NEW_MESSAGE`); sem isso a tela fica em "Enviando".

## Ligações

- **Usa:** appointments (muda status), push (avisa a dona), reminders (textos/estado dos avisos), perfil (telefone comercial como sugestão ao conectar).
- **Usado por:** reminders e worker (porta de envio), appointments (mensagem de agendamento), clients (conversa), shell (estado na casca).

## Regras de negócio

- Cancelar/remarcar pela cliente = "quer remarcar" (`reschedule_requested`); horário segue reservado, a dona decide.
- Conectar: o campo do número vem com o telefone comercial do Meu perfil (`tenants.business_phone`), editável; Ajustes > WhatsApp lê e passa `profilePhone` ao `WhatsAppCard`.
- Aviso antes de conectar (`WhatsAppWarning.tsx`): ao ligar o interruptor, antes do número e do QR, abre folha (celular) ou diálogo (desktop) dizendo que as mensagens já saem ao conectar, com o resumo da Central por grupo (`reminders/center.groupsBrief` + `briefBadge`, lido em `settings/connection-bodies.tsx`). "Revisar mensagens" vai para /ajustes/mensagens e marca a visita em sessionStorage (não repete); "Já revisei, conectar" segue; X/arrastar/Esc fecha sem ligar.
- Textos educados, sem o nome da cliente por padrão e na 1ª pessoa (24/11). IA sempre ligada; lê as respostas ao lembrete e aplica só com certeza alta.
- Sino/push só para: confirmou, pediu cancelar, pediu remarcar, não respondeu (e WhatsApp desconectado).

## Cuidados

- Webhook não é assinado pela Evolution: o token da URL é **por instância** (`HMAC(BETTER_AUTH_SECRET, "whatsapp-webhook:<instância>")`) e a rota só aceita se bater com o `instance` do corpo. O worker reaponta todas as instâncias ao iniciar. O token antigo (único para todas) foi removido em 17/11: sem token da própria instância, 401. Trocar o `BETTER_AUTH_SECRET` troca todos os tokens (reiniciar o worker reaponta).
- Nunca logue texto de mensagem nem telefone completo.
- Erros da porta: 401/403/404 = `MessagingOfflineError` (reconectar); 400 = `MessagingRejectedError` (número recusado, não repetir; avulsa mostra `WHATSAPP_INVALID_NUMBER`); rede/5xx = `MessagingTransientError` (tentar de novo). Para log use `sendFailReason(e)`.
- Web e worker precisam de `EVOLUTION_URL` e `EVOLUTION_API_KEY`.
- Código de pareamento (29/11, prancha P1): a Evolution 2.3.7 troca o código a cada QR (`qrTimeout` 45 s) e o back não devolve a expiração. A tela conta 40 s (45 s menos 5 s de margem) a partir de quando recebeu o código, pelo relógio (`Date.now`, recalcula no `visibilitychange`); nos últimos 10 s fica em `--wait`; vencido risca o código, apaga o QR, desativa Copiar e destaca "Gerar novo código". O número que corre fica em `role="timer"` com `aria-live="off"`; só as mudanças de fase vão para a região `role="status"`.
- "Gerar código de conexão" e "Gerar novo código" passam por `renewPairing`: com a instância em `connecting`, `/instance/connect` devolve o código guardado (nem troca de número), então faz logout, espera fechar, conecta de novo e repete o connect até vir um código diferente do anterior (ou `WHATSAPP_UNAVAILABLE`). Instância já `open` não é derrubada (a tela vai para Conectado). `renewOnce` junta cliques simultâneos do mesmo estúdio. Testes: `tests/unit/whatsapp-renew.test.ts`, `whatsapp-pairing-timer.test.ts`, `whatsapp-card.test.tsx`.
- Testes: `tests/db/whatsapp-inbound.test.ts`, `tests/e2e/mensagem.spec.ts`, `tests/unit/whatsapp-replies.test.ts`, `ai-policy.test.ts`, `evolution.test.ts`, `send-direct.test.ts`, `notifications.test.ts`.
- SAIR/VOLTAR no webhook: ver `lembretes.md` (opt-out). Cartão da cliente mostra "Não recebe lembretes automáticos".
- Limites (`messaging/quota.ts`): 150 mensagens manuais por dia por estúdio (`sendClientMessage` → `RATE_LIMITED`); texto da cliente para a IA cortado em 500 caracteres e regras da dona em 1.000. Teto de custo da IA (30/11): o modelo lê no máximo 3 mensagens da cliente por pergunta (`AI_MAX_READS_PER_QUESTION`, contadas desde o lembrete em `inbound.ts`); da 4ª em diante a dona lê. Constantes viram limite por plano na cobrança.

## Silêncio por padrão (23/11, casos reais)

Regra do produto: **o sistema só informa a cliente; a única conversa dele é pedir a confirmação do horário.** A dona fala direto com as clientes, então qualquer outra mensagem é conversa dela.

- **Pergunta em aberto:** lembrete (1º ou 2º) ou aviso de remarcação (gravados como `kind = reminder`). A mensagem da cliente só é tratada como resposta se chegou até **12 h** depois da pergunta (`ANSWER_WINDOW_HOURS`), antes do horário, e tem cara de resposta (até 200 caracteres e 3 linhas, `looksLikeAnswer`). Lista, recado longo ou mensagem fora da janela = conversa: nada automático, só aparece na conversa.
- **Citação:** resposta citando uma mensagem vale pela mensagem citada (`quotedAppointment`). Citar a confirmação, a conversa da dona ou lembrete de horário já remarcado = conversa.
- **Dois lembretes em aberto sem citação:** não escolhe; push "tem mais de um horário em aberto".
- **Ordem da decisão (A4, 02/12):** (1) número sozinho ("2", "opção 2") → regra de número (respeitando `legacyOptions`), sem IA; (2) IA ligada, dentro da janela e dos limites → `planAiReply` (o modelo lê primeiro, inclusive "ok"/"confirmo"); com certeza ≥ 0,9 ele vence a regra; (3) IA desligada, modelo falhou (`classify` = null), não leu (dona escreveu nas últimas 12 h, teto de 3 leituras) ou não teve certeza para aplicar (abaixo de 0,9, atraso, outro assunto) → `parseIntent` de hoje ("ok" com IA em 0,85 confirma pela regra; a resposta automática sai como hoje, sem o teto de 3 em 24 h, que vale só para o que a IA decide; se a IA viu dia de preferência, remarcar não pergunta a data e marca `ai_handoff_at`); (4) nem IA nem regra → aviso à dona (`ai_handoff_at`) com o palpite da IA, nada para a cliente.
- **Única resposta automática:** o agradecimento de confirmar e o "recebi seu pedido" de cancelar/remarcar (regra ou IA com certeza ≥ 0,9). A de remarcar pergunta o dia/horário de preferência. Não existe mais "não entendi, passei para a profissional" nem "não consigo ouvir áudios".
- **Cancelar/remarcar por texto livre** (regra ou IA) vira pedido: `reschedule_requested` via `STATUS_FOR` (nunca cancela nem move o horário), com a resposta de cancelar/remarcar. A trava "só pelo número" saiu em 02/12.
- **Remarcar já com o dia** (IA com `preference: true`, ex.: "pode ser sábado à tarde?"): vira pedido, **nenhuma** resposta à cliente e `ai_handoff_at` marcado (a dona combina).
- **Dia de preferência depois do pedido:** com o horário em `reschedule_requested` e a pergunta de data enviada há até 12 h (`ANSWER_WINDOW_HOURS`; conta da resposta automática mais nova do horário, que à noite sai às 6h, ou do `reply_at`), a mensagem seguinte (curta ou mídia) vai para a dona: sem IA, sem resposta, `ai_handoff_at` (uma vez por pergunta). Sem coluna nova: vale também depois de um pedido de cancelar. Até 2 h, o número sozinho ainda corrige ("ops, é 1"). Não entra em `unclear_replies`. Apaga a pergunta guardada à noite (`pending_reply = @reschedule`), que não sai mais às 6h. O eco da nossa resposta gravado como `phone` (mesmo texto, até 2 min) não conta como a dona escrevendo; eco que chega antes de gravarmos a resposta das 6h ainda pode calar o aviso (raro). Aceito (02/12): texto livre logo depois do pedido ("confirmo", "obrigada") também vira aviso à dona (uma vez por pergunta), e com a dona tendo escrito nas últimas 12 h a mensagem fica só na conversa, sem aviso.
- **Não entendeu, mas parece resposta** (curta, logo após a pergunta, ou áudio/foto): nada para a cliente; push "precisa de você" uma vez por pergunta (`ai_handoff_at`).
- **Depois de respondido:** por 2 h só o número troca a resposta ("ops, é 3"); o resto é conversa (exceto o dia de preferência depois de pedir para remarcar, acima).
- Dona escreveu depois da pergunta (`ownerWroteSince`, #193): tudo vira conversa. Dona escreveu nas últimas 12 h: IA nem é chamada (vale a regra de palavras) e o dia de preferência não gera aviso.
- O status só muda se o horário e o status continuam iguais aos de quando a mensagem foi lida.
- "Não dá / não posso / não vai dar" soltos só contam se a mensagem for só a recusa.
- Chamada ao modelo (`classify.ts`): Haiku 5.5 com raciocínio desligado; loga `classify_reply` (intenção + confiança) ou `classify_reply_unparsed`, nunca o texto. Problema com link/endereço/pagamento = `other`. Mudou aqui: Redeploy do **web** (o webhook roda no web).
- Limites: no máximo 3 respostas automáticas por cliente em 24 h; texto acima de 1.000 caracteres nem vai ao modelo.
- Regras fixas (`replies.parseIntent`): o sim só vale se a mensagem for o sim e nada mais (cortesia pode vir junto); pergunta sobre cancelar não é pedido. O número só vale sozinho ("2", "opção 2").
- Os avisos **têm** menu numerado (decisão de 03/12 sobrepôs a A3 de 02/12; `reminders/text.reminderBody` anexa `OPTIONS` a quem ainda não confirmou): número sozinho é lido pela regra, de graça; texto livre é lido pela IA. Hoje 1 = Confirmado, 2 = Reagendar, 3 = Cancelar; 2 e 3 viram `reschedule_requested` (nunca cancela sozinho). Avisos enviados antes de 30/11 seguem a ordem antiga (`legacyOptions`). A versão "Haiku lê todas as respostas, sem menu 1/2/3" (#299) só existiu no histórico do Empresa e não vale hoje em nenhuma branch.

## Respostas não entendidas (23/11)

- Tabela `unclear_replies` (migration `0058`, RLS por salão; `app_user` só lê, grava e apaga). Guarda só **possível resposta** que não virou ação: alvo dentro da janela de 12 h (ou 2+ lembretes abertos), sem mídia, `looksLikeAnswer`, e a dona sem escrever à cliente. Campos: cliente por id (nunca telefone), agendamento, texto (≤500), palpite e certeza da IA, `decision` (`alerted`/`silent`/`guess`/`ambiguous`), `label`.
- Gravação: `messaging/unclear.recordUnclear` no fim do `handleInbound`; usa savepoint e nunca lança (log `unclear_record_failed`, sem texto).
- Apaga: 90 dias (`retention/run.ts`, `unclear`), cliente excluída/anonimizada (`clients/core.deleteClientRow`), conta (cascade do salão).
- Tela do dono: `/admin/respostas` (ver `admin.md`). Rótulos viram exemplos de regra e casos de teste; nada treina modelo. Política de privacidade (seções 3, 5 e 7) cita isso.

## Evolution com correção do ack de `<status>` (03/12)
A Evolution 2.3.7 (Baileys 7.0.0-rc.9) não confirma as stanzas `<status>` do WhatsApp: o servidor derruba a conexão
("stream errored out", `ack class=status`) e segura as mensagens recebidas, que não chegam ao webhook. Correção em
`infra/evolution/` (imagem derivada da 2.3.7 que confirma a stanza). Para usar: serviço "Evolution API" no Railway com
origem no repositório, raiz `infra/evolution`. Remover quando sair versão oficial com a correção (issue
evolution-foundation/evolution-api#2778).

## Remarcar: dia de preferência e horários sugeridos (0078)

- "2" (ou texto que a IA lê como remarcar) vira `reschedule_requested` e pergunta "Tem algum dia ou horário de preferência?".
- A resposta seguinte (até 12 h) é lida primeiro pela regra (`messaging/date-pref.ts`: hoje/amanhã, dia da semana, dd/mm, "dia N", 14h/14:30, manhã/tarde/noite). Só se a regra não achar e a IA estiver ligada, o Haiku extrai (`extractDatePref` em `classify.ts`, saída validada por `parseDateAnswer`).
- O pedido fica em `appointments.reschedule_pref_{date,time,period,at}` (limpo pelo `SCHEDULE_RESET` ao remarcar). A cliente recebe uma vez "Anotado: … Vou verificar a agenda e confirmo o novo horário por aqui." e a responsável recebe push "{nome} quer remarcar para …" abrindo /pendencias.
- O card "Quer remarcar" (`RescheduleOptions`) chama `loadRescheduleOptions`: até 4 horários livres de 3 dias antes a 7 depois do pedido (`reschedule-options.ts`), mantendo o horário já agendado quando ela não disse a hora; nota = dias × 60 + minutos, +240 fora do período; no máx. 2 por dia. Tocar num horário pergunta "Remarcar e avisar / sem avisar".

## Mensagens ao cliente pelo cartão (03/12, migration 0088)
- Linha "Mensagens ao cliente" no `AppointmentCard` (horário futuro, pendente ou confirmado, cliente com telefone) abre `messaging/ClientMessagesSheet.tsx` (folha no celular, painel no desktop). Itens: Agendamento, Pedido de confirmação/Cobrar sinal e, sem sinal pedido, Pedir sinal (21/12).
- Mostra **Agendamento** (`appointments.booking_sent_at`, gravado por `booking-send` sempre que a mensagem sai; `booking_retry_at` = "falhou, nova tentativa") e **Pedir confirmação** (1º aviso: `reminder_sent_at`, ou quando sai sozinho por `manual-when.firstReminderAt`), com prévia do texto da Central. Sinal pedido e não pago num horário não confirmado: o item vira **Cobrar sinal** (`confirm.deposit`), a prévia mostra "(link do pagamento)" e o envio é o aviso de sinal pendente com link novo (`reminders/deposit-due`; falha desfaz a troca do link). Ver `lembretes.md`.
- Envio: `actions.sendAppointmentMessageAction` → `booking-send.sendBookingNow` (sai mesmo com a mensagem desligada na Central) ou `appointment-messages.sendConfirmRequestNow` (reserva o `reminder_sent_at` antes de enviar como o `claimDue`; falha devolve o anterior; grava `kind = reminder`, então vale como 1º aviso e a resposta 1/2/3 é lida). Confirmado = só lembrete, sem 1/2/3.
- Travas: WhatsApp desconectado (`shell/status.whatsappState`, botão Reconectar), SAIR (`CLIENT_OPTED_OUT`), horário fechado/passado (`APPOINTMENT_CLOSED`), limite diário de manuais (`RATE_LIMITED`, conta só as manuais). Reenviar pede 2º toque. O botão de cada mensagem mostra o retorno (`messaging/ui/SendButton.tsx`): spinner "Enviando…", check verde "Mensagem enviada" ou "Não foi enviada" por ~2,5 s, com toast (no reenvio diz "de novo") e anúncio `aria-live`; os dois botões ficam travados enquanto um envio roda.
- Testes: `tests/db/appointment-messages.test.ts`, `tests/unit/manual-when.test.ts`, `tests/unit/send-button.test.tsx`.

## Bot da Bubbly (Bolha), 07/12

Número de WhatsApp **da própria Bubbly**, separado dos salões, para quem chega interessado (vendas e suporte). Não lê nem escreve dado de salão. Ficha completa em [bolha.md](bolha.md). Aqui só o que encosta no WhatsApp:

- Rota própria `api/whatsapp/bolha/route.ts` (só aceita `BOLHA_INSTANCE`; sem a env responde 404); o webhook dos salões (`api/whatsapp/webhook`) não muda. Reusa `parseUpsert`, `messagingForInstance` e `isValidWebhookToken` desta pasta.
- Dados: `bolha_contacts` e `bolha_messages` (migration `0111_bolha.sql`).
- **Pendente (07/12):** instância/chip na Evolution (`BOLHA_INSTANCE`), valores dos planos no código (`PLANS_BOLHA.pending` segue `true`), gravar e subir os 3 vídeos.

## Link de cadastro na mensagem de agendamento (07/12, onda 1, Task 6)
- `booking-send.deliverBooking` pede `profile-link.profileUrlFor` (chave `tenants.profile_link_on`, cliente sem aniversário, 1º agendamento) e `composeBooking` acrescenta `profileLine(url)` antes do 1/2/3. Falha ao criar o link = mensagem sai sem a linha. A prévia usa "(link do cadastro)" e não cria link. Detalhes em [clientes.md](clientes.md).

## Recebimento e administração por salão

- O webhook da Evolution traduz a instância em `tenantId` uma vez (`tenantIdByInstance`, em `messaging/provider.ts`; instância sem salão = 200 `ignored`). `InboundText`, `DeliveryUpdate`, `handleInbound` (`portFor(tenantId)`) e `fetchMedia(tenantId, id)` trabalham só com `tenantId`.
- `adminForTenant(wa)` (estado, número, desconectar) serve status do shell, sugestão de telefone, resumo do admin, limpeza pós-cancelamento e exclusão de conta. Pareamento (`whatsapp/actions`) e `repointWebhooks` do worker seguem em `adminFromEnv` (só Evolution). Meta (Tarefa 7): `metaAdmin` em `messaging/meta-admin.ts` (`GET /{phone-number-id}?fields=status,display_phone_number`, `CONNECTED` = `open`, 401/190 = `close`, resto = `connecting`; `disconnect` = `DELETE /{waba-id}/subscribed_apps`, 404 e token já recusado contam como feito, e depois apaga a linha de `whatsapp_meta_accounts`). Precisa de `META_GRAPH_VERSION`, mas não da flag (desconectar sempre pode). Salão Meta com `whatsapp_instance` antiga: o `disconnect` também faz logout e remove a instância na Evolution (erro ignorado), e `tenantIdByInstance` só roteia salão `evolution` (instância antiga de salão Meta = 200 `ignored` no webhook da Evolution).

## Acesso encerrado pela Meta, 16/12
- `whatsapp_meta_accounts.disconnected_at` (migration `0148`): preenchido = a Meta encerrou o acesso. O provedor não envia (`messagingForTenant` devolve null) e `state()` responde `close` sem consultar a Meta.

## Janela de 24h (WhatsApp oficial), 09/12

- `messaging/window.ts`: `isWindowOpen(lastInboundAt, now)` (aberta só com menos de 24h; exatamente 24h fecha) e `lastInboundAt(tx, tenantId, phoneE164)` (maior `messages.created_at` com `direction='in'` da cliente com esse telefone no salão; mensagem `out` ou de outro salão não conta).
- Sem índice novo: a consulta usa `clients_tenant_id_phone_e164_key` e `messages_client_created` (explain em volume: 0,2 ms).

## Avisos do salão por `sendNotice` (WhatsApp oficial), 09/12

- Aviso iniciado pelo salão sai por `port.sendNotice(to, notice)` (ou `sendNoticeDirect`, em `send.ts`, com a mesma tradução de erros de `sendDirect`). `notice = { kind, vars, text }`, em `messaging/notice.ts`: `TemplateKey`, `TEMPLATE_VARS` (ordem das variáveis do modelo, spec §4.5), `buildNotice(kind, text, origem)` (pega só as variáveis do modelo e lança `notice_vars_missing` se faltar) e `assertNoticeVars`. Evolution manda `notice.text` por `sendText`: o texto da cliente não mudou. A Meta (`messaging/meta.ts`, ligada em `messagingForTenant` só com `WHATSAPP_META_ENABLED=1` e `META_GRAPH_VERSION`; token decifrado por `readToken`; consulta da janela que falha vira `MessagingTransientError`, o envio volta para a fila; o telefone da janela é o `clients.phone_e164`, o mesmo de todo envio) decide entre texto (janela aberta) e modelo (fechada; 131047 no texto reenvia uma vez como modelo). Modelo com variável vazia = `Rejected("empty_param")` sem chamar a API. Testes: `tests/unit/meta.test.ts`.
- Chaves: `lembrete` (`reminders/core`, `nudge`, `sendConfirmRequestNow`), `agendamento_confirmado` (`booking-send`), `remarcacao` (`reschedule-send`), `cancelamento` (`cancel-send`), `cobranca` (sinal pendente em `deposit-due`, `charge-actions`, `scheduled-link`, código Pix de `booking-send`, `pay-instructions` e `scheduled-link`), `link_vencido` (`payments/unpaid-warning`), `pagamento_recebido` (`deposit-send`), `aniversario` (`birthday-run`), `pacote` (`wallet/package-nudge`). `convite_conversa` só tem a chave (entra no plano 2).
- Variáveis do horário vêm de `reminders/text.noticeVars` (`data` = "hoje/amanhã/dia 12/11" no lembrete, "amanhã, dia 11/11" nos demais). Em `cobranca`, `link` é o link do Mercado Pago, a chave Pix ou o código copia e cola.
- Seguem em `sendText` (resposta à mensagem da cliente ou conversa livre): `inbound`, `pending`, `deposit-proofs/core`, `messaging/actions`, o Bolha e **`services/actions.applyServicePrice`** (aviso de preço alterado, sem modelo na spec: com janela fechada na Meta o envio é recusado, `notified` não sobe e nada é gravado).
- Testes: `tests/fake-port.ts` (`fakePort` guarda `notices` e confere `TEMPLATE_VARS`); `tests/unit/notice.test.ts`.

## Webhook da Meta (WhatsApp oficial), 09/12

- Rota `api/whatsapp/meta/webhook/route.ts`. `GET`: `hub.mode=subscribe` e `hub.verify_token` = `META_WEBHOOK_VERIFY_TOKEN` devolve o `hub.challenge`; senão (ou sem a env) 403; funciona com a flag desligada. `POST`: lê os bytes brutos (`req.arrayBuffer()`), confere `X-Hub-Signature-256` (`verifyMetaSignature`, HMAC-SHA256 com `META_APP_SECRET`, `timingSafeEqual`) **antes** de qualquer `JSON.parse` ou consulta ao banco: sem segredo = 503, assinatura ruim/ausente = 401. Depois, `WHATSAPP_META_ENABLED` diferente de `1` = 200 sem processar. Falha real = 500 (a Meta reenvia; o id da mensagem evita gravar duas vezes). Nunca loga corpo, token ou segredo.
- `messaging/meta-webhook.ts`: `parseMetaWebhook(body, tenantIdFor)` lê `entry[].changes[].value`; `metadata.phone_number_id` vira `tenantId` por `tenantIdByPhoneNumberId` (`provider.ts`; só salão com `whatsapp_provider='meta'`; desconhecido = ignorado, 200). `from` já vem só com dígitos = `phoneDigits` da Evolution (o `phoneCandidates` acrescenta o `+`). Texto, `context.id` (= `quotedId`), botão de modelo / `button_reply` (`Confirmar`/`Remarcar`/`Cancelar` viram `1`/`2`/`3`), imagem e documento (PDF ou imagem) com `attachment.externalId` = `media_id`; áudio/vídeo/figurinha viram rótulo; `statuses[]` `sent|delivered|read|failed` viram `DeliveryUpdate` pelo wamid.
- Mídia: `fetchMedia(tenantId, id)` por provedor. Meta: `GET /{media-id}` (URL) e depois `GET url` com Bearer só para https em host da Meta (`.fbsbx.com`, `.facebook.com`, `.fbcdn.net`, `.whatsapp.net`, sem userinfo), `redirect: "error"`, e recusa acima de `MAX_PROOF_BYTES` (file_size, Content-Length e leitura em stream que aborta no limite); precisa da flag e de `META_GRAPH_VERSION`. `handleInbound` passa `attachment.externalId ?? externalId` ao comprovante.
- Variáveis novas (no `.env.example`): `WHATSAPP_META_ENABLED`, `META_GRAPH_VERSION`, `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`. Testes: `tests/unit/meta-webhook*.test.ts`, `meta-media.test.ts`, `tests/db/whatsapp-meta-provider.test.ts`.

## Resposta à oferta da lista de espera (10/12)

- `waitlist/answer.ts` (`openOfferFor`, `offerBeatsReminder`, `answerOffer`), chamado pelo `handleInbound` logo depois do comprovante e antes do alvo do lembrete. Oferta aberta = `waitlist_offers.stage in (offered, declined, ask_day)`, pergunta há até 12 h, entrada ainda `waiting` e, em `offered`, horário a mais de 2 h. Citada por `question_external_id` vale fora da ordem; sem citação vale a pergunta mais nova (a oferta só vence o lembrete se saiu depois do último lembrete/2º aviso em aberto). Dona escreveu depois da pergunta (`ownerWroteSince`) = conversa.
- Silêncio por padrão preservado: recado longo/lista (`looksLikeAnswer`) não muda nada nem avisa; mídia ou texto que ninguém entende = `handoff` (aviso à dona, nada à cliente, a oferta fecha). IA só em `offered`, texto livre, certeza ≥ 0,9. `parseWaitPref` só em `declined`/`ask_day` (cumprimento como "boa tarde" não vira preferência). Máx. 3 respostas automáticas por oferta (contadas desde a última mensagem `waitlist`); a 4ª vira `handoff`.
- Aceite: trava a agenda, reconfere (`loadFreeSlots`), `insertAppointment` com `waitlistEntryId` (sai da fila) e `depositRequestCents`; ocupado (inclusive 23P01) = `taken` + TAKEN. Depois do commit: `sendBookingMessage`, Google e push. Teste: `tests/db/waitlist-answer.test.ts`.

## Divulgação (plano Empresa), base, 07/12

- Código em `features/broadcasts/` (`rules.ts` puro, `store.ts`, `send.ts`, `actions.ts`); tabelas `broadcasts` e `broadcast_recipients` e colunas `clients.promo_consent_at/source` na migration `0120` (número alto: a main já tem 0112 e 0113). Prancha: `bubbly/prancha-divulgacao-empresa.html`; plano: `docs/superpowers/plans/2026-12-07-divulgacao-empresa.md`.
- Só recebe quem autorizou (data + origem `owner`/`link`, nasce vazia). SAIR (`inbound.ts`) apaga a autorização junto com `opted_out_at`; VOLTAR religa só os avisos da agenda. Toda mensagem termina com o rodapé SAIR (`OPT_OUT_FOOTER`, acrescentado pelo sistema).
- Franquia: 400 por profissional ativa por mês; usadas = mensagens enviadas pelo sistema no mês (`kind <> phone`). A criação recusa o que não cabe; o envio confere de novo. Só contagem, nunca custo.
- Envio: `sendDueBroadcasts`, chamado em `reminders/run.ts` a cada rodada de 5 min, 20 por vez, seg a sáb das 9h às 18h; grava `kind = promo`. Porta de envio trocável (`MessagingPort`).
- Fora desta base: telas, link público, compra de pacote.
- Testes: `tests/unit/broadcasts-rules.test.ts`, `tests/db/broadcasts.test.ts`.

## Número da equipe (13/12)

- Mensagem que chega no WhatsApp do salão de um profissional ativo (`professionals.phone_e164`, com ou sem o nono dígito) não vira cliente, não é gravada nem vai para a IA (`messaging/inbound.ts`, resultado `{ handled: false, reason: 'staff' }`). Teste: `tests/db/inbound-staff-phone.test.ts`. Ver `equipe.md`.

## Pedido solto de remarcar/cancelar (14/12, sem migration)
- Em equipe: a profissional logada só vê e mantém pedidos da própria agenda (`listLooseRequests(..., professionalId)`, `mayActOnAppointment`).
- Caso real: a cliente pediu para remarcar antes de existir lembrete em aberto (`reminder_sent_at` nulo); a mensagem só ficava na conversa e o 1º aviso saía normal. Agora `inbound.handleInbound` (sem alvo, sem citação) usa `messaging/loose-request.looseRequestIntent` (`parseIntent`, sem IA; só cancelar/remarcar, texto curto, sem mídia, nunca número sozinho).
- Só age com **um único** horário futuro (pendente/confirmado, sem aviso, sem link ainda por aprovar) e se a dona não escreveu para a cliente nas últimas 12 h (`OWNER_QUIET_HOURS`). Efeito: `reschedule_requested` + `reply_at`, `messages.intent/appointment_id`, push "X quer remarcar/cancelar". Nada é respondido à cliente (vale também de madrugada). `claimDue`/`claimNudges` já pulam esse status, então o 1º/2º aviso não saem.
- Alerta: `features/loose-requests` (`listLooseRequests`, `keepLooseRequest`, `LooseRequestHost` montado no layout do app ao lado do `ProofHost`). Lista = `reschedule_requested` futuro, sem aviso, cuja última mensagem da cliente é pedido (cancel/reschedule). Botões: Resolver em Pendências, Ver conversa, Manter o horário (2º toque; volta a `pending_confirmation`, aviso sai normal), Decidir depois (até fechar o app). Recarrega ao abrir, ao voltar do 2º plano (2 min) e a cada troca de página; some quando a profissional remarca, cancela ou mantém.
- Testes: `tests/unit/loose-request*.test.ts`, `tests/db/loose-request-inbound.test.ts`, `tests/db/loose-requests.test.ts`. Mudou aqui: Redeploy web (worker não muda).

## Pedido de cancelar marcado, troca 2↔3 e editar sem aviso (21/12, sem migration)
- Cancelar e remarcar seguem no mesmo status (`reschedule_requested`); o que separa é `appointments.cancel_asked_at` (coluna que já existia). `inbound.ts` grava `cancel_asked_at = now` quando o pedido é cancelar (resposta 3, palavra, IA ou pedido solto) e `null` no remarcar e ao confirmar. `SCHEDULE_RESET` continua zerando a coluna quando o horário muda.
- A correção dentro de 2 h compara a intenção, não só o status: `pending-rules.currentIntent({ status, cancelAskedAt })` (confirm / cancel / reschedule). Antes, trocar 2↔3 caía no mesmo status e era ignorado (a mensagem ficava sem `intent`, sem push "corrigiu a resposta" e sem o texto novo). A resposta da noite (`@cancel`, sai às 6h) continua aceitando o status.
- Rótulo: `appointments/status-label.ts` devolve "Quer cancelar" quando há `cancelAskedAt`; usado no card, na agenda do dia ("Cancelar" na etiqueta), no cartão do sinal (`DepositAgenda`) e em Pendências. O card (`AppointmentCard` + `RescheduleOptions cancelAsked`) mostra "Pediu para cancelar.", ação principal "Cancelar" (`main-action` devolve `"cancel"`, abre a confirmação de cancelar que já existia) e mantém os horários sugeridos. `notifications.pendenciaAvisos` aceita `toCancel`; o painel diz "pediu para cancelar".
- Editar sem avisar (`editAppointmentAction`): se o horário novo já está na janela do 1º aviso, `messaging/reschedule-send.editNotice` / `effectiveEditNotice` trocam "não avisar" por "avisar agora" e o aviso de remarcação sai valendo como o 1º aviso (mensagem única, com 1/2/3), em vez de o lembrete sair solto logo depois. Fora da janela, "não avisar" não manda nada. O arraste com "não avisar" não passou por essa regra.
- Testes: `tests/db/whatsapp-inbound.test.ts` ("pedido de cancelar fica marcado..."), `tests/db/loose-request-inbound.test.ts`, `tests/db/reschedule-notice.test.ts` ("editar sem aviso perto do horário"), `tests/unit/pending-rules.test.ts`, `appointment-status-label`, `main-action`, `reschedule-options-ui`, `reschedule-rules`, `notifications`. Mudou aqui: Redeploy web (worker não muda).

## WhatsApp oficial: conexão, modelos e telas, 16/12

- Conexão: `features/whatsapp/meta-connect.ts` (troca o código da janela da Meta pelo token, grava a conta, cria os modelos), `meta-actions.ts`, `official.ts` (`usesOfficialWhatsApp` e o que a tela mostra, só do banco). Modelos e `whatsapp_meta_templates`: `features/messaging/meta-templates.ts` e `templates.ts`; só modelo aprovado sai.
- Eventos: `meta-events.ts` e `meta-sync.ts` (estado dos modelos, número desconectado, mensagens enviadas pelo celular); o worker também confere. Variáveis e campos do webhook em `docs/CONFIGURACAO.md`.
- Telas: Ajustes > WhatsApp usa `OfficialCard` + `ConnectSheet`, `NoticesSheet` e `Sheet` (folha no celular, diálogo no desktop). Quem não usa o oficial continua com o `WhatsAppCard`. Só `/ajustes/whatsapp` libera o SDK da Meta na CSP (`next.config.ts`).
- Conversa com mais de 24h: `AppHandoff.tsx` troca o campo por "Abrir no WhatsApp" (`loadHandoff` em `window.ts`).
- Testes: `tests/db/meta-*.test.ts`, `official-view.test.ts`, `tests/unit/official-card.test.tsx`, `chat-handoff.test.tsx`, `tests/e2e/whatsapp-oficial.spec.ts`.

## Remarcar com opções para a cliente (21/12, migration 0155)

- **Tabela nova `reschedule_offers`** (RLS por `tenant_id`): oferta de até 4 horários para um agendamento. Status `open` → `accepted` (a cliente escolheu e remarcou sozinho), `chosen` (escolheu, aguarda a profissional: horário ocupado/passado ou modo "me avisar"), `expired` (12 h sem resposta) ou `replaced` (o horário mudou por outro caminho ou saiu outra oferta). `tenants.reschedule_offer_auto` (padrão true) escolhe "Remarcar sozinho" ou "Me avisar para eu decidir" (Ajustes › Mensagens › Aviso de remarcação). A migration também dá `GRANT UPDATE` na coluna nova (tenants tem grant por coluna). **Rodar a 0155 em produção antes do merge.**
- **Código**: `src/features/reschedule-offers/` — `rules.ts` (texto numerado, `pickOption`, validação), `send.ts` (`sendRescheduleOffer`, e `sendQueuedRescheduleOffers` para a oferta guardada das 21h às 6h: fica `open` sem `question_external_id` e sai às 6h), `answer.ts` (resposta da cliente), `expire.ts` (12 h), `state.ts` (`replaceOpenOffers`, chamado em Remarcar/Editar/arrastar quando o horário muda).
- **Resposta**: passo novo em `inbound.ts` logo depois da oferta da lista de espera. A pergunta mais nova vence (compara `question_at` com o lembrete em aberto; citar a oferta vale sempre). Só o número de uma opção vale; outro texto é conversa e a oferta segue aberta. `status: open → chosen` é update condicional: webhook repetido não move duas vezes. Livre + automático: `moveAppointment(..., "now")` e aviso "foi remarcado"; senão push à equipe.
- **Worker** (`reminders/run.ts`, por estúdio): `sendQueuedRescheduleOffers` e `expireRescheduleOffers`.
- **Agenda**: o card "Quer remarcar" mostra as mensagens da cliente (com o trecho do dia em destaque; `messages.appointmentId` ligado no `inbound`), deixa marcar até 4 horários (+ "Escolher outro dia e horário"), "Perguntar à cliente (N horários)" ou "Remarcar direto" (com 1). Oferta aberta mostra "Opções enviadas às hh:mm"; escolhida mostra "Remarcar para este".
- **"Nenhum desses dá para mim" (21/12, migration 0156)**: a mensagem da oferta termina com uma opção a mais (número = quantidade de horários + 1). Esse número, ou "nenhum"/"nenhum desses"/"nenhum dá" sozinho, fecha a oferta como `declined` (update condicional), responde à cliente pedindo o dia e horário que ela prefere (`DECLINED_REPLY`, gravada em `messages` ligada ao agendamento) e manda push à equipe. O agendamento segue em "quer remarcar": o dia que a cliente mandar depois vira `reschedule_pref_date` pelo caminho de sempre. Frase com mais coisa ("nenhum serve, pode ser sexta?") continua sendo conversa. O card mostra "Fulana disse que nenhum desses horários serve".
