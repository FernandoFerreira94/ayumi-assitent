# WhatsApp · WhatsApp oficial (Meta)

Parte da ficha [WhatsApp](../whatsapp.md).

## WhatsApp oficial: conexão, modelos e telas

- Conexão: `features/whatsapp/meta-connect.ts` (troca o código da janela da Meta pelo token, grava a conta, cria os modelos), `meta-actions.ts`, `official.ts` (`usesOfficialWhatsApp` e o que a tela mostra, só do banco). Modelos e `whatsapp_meta_templates`: `features/messaging/meta-templates.ts` e `templates.ts`; só modelo aprovado sai.
- Eventos: `meta-events.ts` e `meta-sync.ts` (estado dos modelos, número desconectado, mensagens enviadas pelo celular); o worker também confere. Variáveis e campos do webhook em `docs/CONFIGURACAO.md`.
- Telas: Ajustes > WhatsApp usa `OfficialCard` + `ConnectSheet`, `NoticesSheet` e `Sheet` (folha no celular, diálogo no desktop). Quem não usa o oficial continua com o `WhatsAppCard`. Só `/ajustes/whatsapp` libera o SDK da Meta na CSP (`next.config.ts`).
- Conversa com mais de 24h: `AppHandoff.tsx` troca o campo por "Abrir no WhatsApp" (`loadHandoff` em `window.ts`).
- Testes: `tests/db/meta-*.test.ts`, `official-view.test.ts`, `tests/unit/official-card.test.tsx`, `chat-handoff.test.tsx`, `tests/e2e/whatsapp-oficial.spec.ts`.

## Recebimento e administração por salão

- O webhook da Evolution traduz a instância em `tenantId` uma vez (`tenantIdByInstance`, em `messaging/provider.ts`; instância sem salão = 200 `ignored`). `InboundText`, `DeliveryUpdate`, `handleInbound` (`portFor(tenantId)`) e `fetchMedia(tenantId, id)` trabalham só com `tenantId`.
- `adminForTenant(wa)` (estado, número, desconectar) serve status do shell, sugestão de telefone, resumo do admin, limpeza pós-cancelamento e exclusão de conta. Pareamento (`whatsapp/actions`) e `repointWebhooks` do worker seguem em `adminFromEnv` (só Evolution). Meta (Tarefa 7): `metaAdmin` em `messaging/meta-admin.ts` (`GET /{phone-number-id}?fields=status,display_phone_number`, `CONNECTED` = `open`, 401/190 = `close`, resto = `connecting`; `disconnect` = `DELETE /{waba-id}/subscribed_apps`, 404 e token já recusado contam como feito, e depois apaga a linha de `whatsapp_meta_accounts`). Precisa de `META_GRAPH_VERSION`, mas não da flag (desconectar sempre pode). Salão Meta com `whatsapp_instance` antiga: o `disconnect` também faz logout e remove a instância na Evolution (erro ignorado), e `tenantIdByInstance` só roteia salão `evolution` (instância antiga de salão Meta = 200 `ignored` no webhook da Evolution).

## Acesso encerrado pela Meta
- `whatsapp_meta_accounts.disconnected_at` (migration `0148`): preenchido = a Meta encerrou o acesso. O provedor não envia (`messagingForTenant` devolve null) e `state()` responde `close` sem consultar a Meta.

## Janela de 24h (WhatsApp oficial)

- `messaging/window.ts`: `isWindowOpen(lastInboundAt, now)` (aberta só com menos de 24h; exatamente 24h fecha) e `lastInboundAt(tx, tenantId, phoneE164)` (maior `messages.created_at` com `direction='in'` da cliente com esse telefone no salão; mensagem `out` ou de outro salão não conta).
- Sem índice novo: a consulta usa `clients_tenant_id_phone_e164_key` e `messages_client_created` (explain em volume: 0,2 ms).

## Avisos do salão por `sendNotice` (WhatsApp oficial)

- Aviso iniciado pelo salão sai por `port.sendNotice(to, notice)` (ou `sendNoticeDirect`, em `send.ts`, com a mesma tradução de erros de `sendDirect`). `notice = { kind, vars, text }`, em `messaging/notice.ts`: `TemplateKey`, `TEMPLATE_VARS` (ordem das variáveis do modelo, spec §4.5), `buildNotice(kind, text, origem)` (pega só as variáveis do modelo e lança `notice_vars_missing` se faltar) e `assertNoticeVars`. Evolution manda `notice.text` por `sendText`: o texto da cliente não mudou. No oficial, a janela, o modelo, a foto e a 2ª tentativa do 131047 ficam em `messaging/official-port.ts` (`officialPort`), com as consultas do salão em `official-account.ts` (`officialRules`); o provedor só fornece o transporte. A Meta (`messaging/meta.ts`, ligada em `messagingForTenant` só com `WHATSAPP_META_ENABLED=1` e `META_GRAPH_VERSION`; token decifrado por `readToken`) é só o transporte. Quem decide entre texto (janela aberta) e modelo (fechada; 131047 no texto reenvia uma vez como modelo) é `officialPort`; a consulta da janela fica em `official-account.ts` (falha vira `MessagingTransientError`, o envio volta para a fila; o telefone é o `clients.phone_e164`, o mesmo de todo envio). Modelo com variável vazia = `Rejected("empty_param")` sem chamar a API. Testes: `tests/unit/meta.test.ts`.
- Chaves: `lembrete` (`reminders/core`, `nudge`, `sendConfirmRequestNow`), `agendamento_confirmado` (`booking-send`), `remarcacao` (`reschedule-send`), `cancelamento` (`cancel-send`), `cobranca` (sinal pendente em `deposit-due`, `charge-actions`, `scheduled-link`, código Pix de `booking-send`, `pay-instructions` e `scheduled-link`), `link_vencido` (`payments/unpaid-warning`), `pagamento_recebido` (`deposit-send`), `aniversario` (`birthday-run`), `pacote` (`wallet/package-nudge`). `convite_conversa` só tem a chave (entra no plano 2).
- Variáveis do horário vêm de `reminders/text.noticeVars` (`data` = "hoje/amanhã/dia 12/11" no lembrete, "amanhã, dia 11/11" nos demais). Em `cobranca`, `link` é o link do Mercado Pago, a chave Pix ou o código copia e cola.
- Seguem em `sendText` (resposta à mensagem da cliente ou conversa livre): `inbound`, `pending`, `deposit-proofs/core`, `messaging/actions`, o Bolha e **`services/actions.applyServicePrice`** (aviso de preço alterado, sem modelo na spec: com janela fechada na Meta o envio é recusado, `notified` não sobe e nada é gravado).
- Testes: `tests/fake-port.ts` (`fakePort` guarda `notices` e confere `TEMPLATE_VARS`); `tests/unit/notice.test.ts`.

## Webhook da Meta (WhatsApp oficial)

- Rota `api/whatsapp/meta/webhook/route.ts`. `GET`: `hub.mode=subscribe` e `hub.verify_token` = `META_WEBHOOK_VERIFY_TOKEN` devolve o `hub.challenge`; senão (ou sem a env) 403; funciona com a flag desligada. `POST`: lê os bytes brutos (`req.arrayBuffer()`), confere `X-Hub-Signature-256` (`verifyMetaSignature`, HMAC-SHA256 com `META_APP_SECRET`, `timingSafeEqual`) **antes** de qualquer `JSON.parse` ou consulta ao banco: sem segredo = 503, assinatura ruim/ausente = 401. Depois, `WHATSAPP_META_ENABLED` diferente de `1` = 200 sem processar. Falha real = 500 (a Meta reenvia; o id da mensagem evita gravar duas vezes). Nunca loga corpo, token ou segredo.
- `messaging/meta-webhook.ts`: `parseMetaWebhook(body, tenantIdFor)` lê `entry[].changes[].value`; `metadata.phone_number_id` vira `tenantId` por `tenantIdByPhoneNumberId` (`provider.ts`; só salão com `whatsapp_provider='meta'`; desconhecido = ignorado, 200). `from` já vem só com dígitos = `phoneDigits` da Evolution (o `phoneCandidates` acrescenta o `+`). Texto, `context.id` (= `quotedId`), botão de modelo / `button_reply` (`Confirmar`/`Remarcar`/`Cancelar` viram `1`/`2`/`3`), imagem e documento (PDF ou imagem) com `attachment.externalId` = `media_id`; áudio/vídeo/figurinha viram rótulo; `statuses[]` `sent|delivered|read|failed` viram `DeliveryUpdate` pelo wamid.
- Mídia: `fetchMedia(tenantId, id)` por provedor. Meta: `GET /{media-id}` (URL) e depois `GET url` com Bearer só para https em host da Meta (`.fbsbx.com`, `.facebook.com`, `.fbcdn.net`, `.whatsapp.net`, sem userinfo), `redirect: "error"`, e recusa acima de `MAX_PROOF_BYTES` (file_size, Content-Length e leitura em stream que aborta no limite); precisa da flag e de `META_GRAPH_VERSION`. `handleInbound` passa `attachment.externalId ?? externalId` ao comprovante.
- Variáveis novas (no `.env.example`): `WHATSAPP_META_ENABLED`, `META_GRAPH_VERSION`, `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`. Testes: `tests/unit/meta-webhook*.test.ts`, `meta-media.test.ts`, `tests/db/whatsapp-meta-provider.test.ts`.
