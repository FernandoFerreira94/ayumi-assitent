# WhatsApp · Envio

Parte da ficha [WhatsApp](../whatsapp.md).

## Tiques (enviada, entregue, lida)

- Toda mensagem enviada por nós (`recordMessage` com `external_id`, menos `phone`) nasce `delivery = pending`. O webhook também assina `MESSAGES_UPDATE` (`evolution-admin.setWebhook`; o worker reaponta as instâncias ao iniciar) e `messaging/delivery.ts` aplica: `SERVER_ACK` = sent (1 tique, WhatsApp recebeu), `DELIVERY_ACK` = delivered (chegou no celular), `READ`/`PLAYED` = read (azul), `ERROR` = failed. Só avança (`delivery-state.advances`). Aviso de envio ainda não gravado: 2ª tentativa após 1,5 s (só sent/pending).
- Telas: folha "Mensagens ao cliente" e a linha do cartão (`ClientMessagesSheet.summary`), linha do link na linha do tempo do sinal (`OnlineDepositStatus`, último envio com `/p/` do horário; sem envio = "O link ainda não saiu"). Desenho em `messaging/ui/DeliveryTicks.tsx`; cor `--read`. Lida depende da confirmação de leitura do cliente (texto na folha). `null` = mensagem antiga: "Enviada".
- Evolution 2.3.7 só manda o update se guardar as mensagens (`DATABASE_SAVE_DATA_NEW_MESSAGE`); sem isso a tela fica em "Enviando".

## Evolution com correção do ack de `<status>`
A Evolution 2.3.7 (Baileys 7.0.0-rc.9) não confirma as stanzas `<status>` do WhatsApp: o servidor derruba a conexão
("stream errored out", `ack class=status`) e segura as mensagens recebidas, que não chegam ao webhook. Correção em
`infra/evolution/` (imagem derivada da 2.3.7 que confirma a stanza). Para usar: serviço "Evolution API" no Railway com
origem no repositório, raiz `infra/evolution`. Remover quando sair versão oficial com a correção (issue
evolution-foundation/evolution-api#2778).

## Mensagens ao cliente pelo cartão

Migration 0088.

- Linha "Mensagens ao cliente" no `AppointmentCard` (horário futuro, pendente ou confirmado, cliente com telefone) abre `messaging/ClientMessagesSheet.tsx` (folha no celular, painel no desktop). Itens: Agendamento, Pedido de confirmação/Cobrar sinal e, sem sinal pedido, Pedir sinal (21/12).
- Mostra **Agendamento** (`appointments.booking_sent_at`, gravado por `booking-send` sempre que a mensagem sai; `booking_retry_at` = "falhou, nova tentativa") e **Pedir confirmação** (1º aviso: `reminder_sent_at`, ou quando sai sozinho por `manual-when.firstReminderAt`), com prévia do texto da Central. Sinal pedido e não pago num horário não confirmado: o item vira **Cobrar sinal** (`confirm.deposit`), a prévia mostra "(link do pagamento)" e o envio é o aviso de sinal pendente com link novo (`reminders/deposit-due`; falha desfaz a troca do link). Ver `lembretes.md`.
- Envio: `actions.sendAppointmentMessageAction` → `booking-send.sendBookingNow` (sai mesmo com a mensagem desligada na Central) ou `appointment-messages.sendConfirmRequestNow` (reserva o `reminder_sent_at` antes de enviar como o `claimDue`; falha devolve o anterior; grava `kind = reminder`, então vale como 1º aviso e a resposta é lida). Confirmado = só lembrete, sem pedir confirmação.
- Travas: WhatsApp desconectado (`shell/status.whatsappState`, botão Reconectar), SAIR (`CLIENT_OPTED_OUT`), horário fechado/passado (`APPOINTMENT_CLOSED`), limite diário de manuais (`RATE_LIMITED`, conta só as manuais). Reenviar pede 2º toque. O botão de cada mensagem mostra o retorno (`messaging/ui/SendButton.tsx`): spinner "Enviando…", check verde "Mensagem enviada" ou "Não foi enviada" por ~2,5 s, com toast (no reenvio diz "de novo") e anúncio `aria-live`; os dois botões ficam travados enquanto um envio roda. Embaixo do botão fica o resultado do último envio (ou o motivo da falha) até fechar a folha ou enviar de novo. O WhatsApp confirma a entrega cerca de 1 s depois do envio, por isso a folha aberta relê o status em 1,5, 3, 6 e 12 s enquanto houver mensagem "Enviando" ou "ainda não entregue" (24/12: sem isso o reenvio parecia não ter saído).
- Testes: `tests/db/appointment-messages.test.ts`, `tests/unit/manual-when.test.ts`, `tests/unit/send-button.test.tsx`, `tests/unit/client-messages-resend.test.tsx`.

## Bot da Bubbly (Bolha)

Número de WhatsApp **da própria Bubbly**, separado dos salões, para quem chega interessado (vendas e suporte). Não lê nem escreve dado de salão. Ficha completa em [bolha.md](../bolha.md). Aqui só o que encosta no WhatsApp:

- Rota própria `api/whatsapp/bolha/route.ts` (só aceita a instância fixa `bubbly-suporte`); o webhook dos salões (`api/whatsapp/webhook`) não muda. Reusa `parseUpsert`, `messagingForInstance` e `isValidWebhookToken` desta pasta.
- Dados: `bolha_contacts` e `bolha_messages` (migration `0111_bolha.sql`).
- **Pendente (07/12):** conectar o chip em Admin > Suporte, valores dos planos no código (`PLANS_BOLHA.pending` segue `true`), gravar e subir os 3 vídeos.

## Link de cadastro na mensagem de agendamento
- `booking-send.deliverBooking` pede `profile-link.profileUrlFor` (chave `tenants.profile_link_on`, cliente sem aniversário, 1º agendamento) e `composeBooking` acrescenta `profileLine(url)` antes do pedido de confirmação. Falha ao criar o link = mensagem sai sem a linha. A prévia usa "(link do cadastro)" e não cria link. Detalhes em [clientes.md](../clientes.md).

## Saldo único (WhatsApp pago pela Bubbly)

- Só o provedor `gupshup` gasta saldo (`provider.paidByBubbly`); `evolution` e `meta` não têm limite. No `gupshup`, só há porta com `WHATSAPP_GUPSHUP_ENABLED=1` e o salão conectado (`connected_at` preenchido e `disconnected_at` nulo; mesma regra em `isWhatsAppConnected` e `waConnectedSql`); o envio é `messaging/gupshup.ts`, com a janela e os modelos do oficial (`official-port.ts`). Carteira da Bubbly vazia = falha temporária, o saldo do salão volta.
- `messagingForTenant` envolve a porta em `metered.meteredPort`: reserva antes, acerta depois. **Todo envio de salão passa por ela**; abrir `messagingForInstance` direto fura o limite (só o convite da equipe e o número da Bubbly fazem isso).
- Aviso pesa 1 e marketing 10 (`billing/wa-balance.ts`). Gasta primeiro a franquia do mês civil de Brasília (`billing/wa-allowance.ts`), depois os pacotes, o que vence antes primeiro.
- Registro em `wa_usage` (migration `0160`): `reserved`, `sent` ou `released`. Devolve quando há certeza de que não saiu, ou no aviso de falha do webhook antes de "entregue" (`delivery.ts`). Na dúvida (timeout, 5xx) continua contando.
- Sem saldo ou pausado: `MessagingQuotaError`, que estende "offline". Cancelamento e remarcação voltam para a fila até o horário passar; o agendamento tenta por 1 h; a tela mostra `MESSAGES_EXHAUSTED` ou `MESSAGES_PAUSED`.
- Aviso à dona por push (`billing/wa-alerts.ts`, worker a cada 5 min): aos 80% e quando para, só nos aparelhos dela (`push/owners.ts`, o mesmo do teste grátis), levando a `/ajustes/whatsapp`. O texto não convida a comprar, porque o mesmo push chega ao app da loja. A tabela `wa_usage_alerts` (migration `0163`) marca mês, nível e limite antes do envio: comprar um pacote muda o limite e volta a avisar. A marca é apagada se o envio lançar ou todos os aparelhos falharem; sem aparelho, fica. Pausado (atraso, sem plano) não tem push. Mexeu aqui: Redeploy do **worker**.
- Testes: `tests/unit/metered.test.ts`, `tests/db/wa-usage.test.ts`, `wa-allowance.test.ts`, `wa-alerts.test.ts`.

## Divulgação (plano Empresa), base

- Código em `features/broadcasts/` (`rules.ts` puro, `store.ts`, `send.ts`, `actions.ts`); tabelas `broadcasts` e `broadcast_recipients` e colunas `clients.promo_consent_at/source` na migration `0120` (número alto: a main já tem 0112 e 0113). Prancha: `bubbly/prancha-divulgacao-empresa.html`; plano: `docs/superpowers/arquivo/plans/2026-12-07-divulgacao-empresa.md`.
- Só recebe quem autorizou (data + origem `owner`/`link`, nasce vazia). SAIR (`inbound.ts`) apaga a autorização junto com `opted_out_at`; VOLTAR religa só os avisos da agenda. Toda mensagem termina com o rodapé SAIR (`OPT_OUT_FOOTER`, acrescentado pelo sistema).
- Franquia (`store.broadcastQuota`): no `gupshup`, o saldo único, com peso 10 por cliente e envio por `sendPromo`; nos outros, 400 por profissional ativa por mês, usadas = mensagens enviadas pelo sistema no mês (`kind <> phone`). A criação recusa o que não cabe; o envio confere de novo e o resto fica na fila. Só contagem, nunca custo.
- Envio: `sendDueBroadcasts`, chamado em `reminders/run.ts` a cada rodada de 5 min, 20 por vez, seg a sáb das 9h às 18h; grava `kind = promo`. Porta de envio trocável (`MessagingPort`).
- Fora desta base: telas, link público, compra de pacote.
- Testes: `tests/unit/broadcasts-rules.test.ts`, `tests/db/broadcasts.test.ts`.

## Número da equipe

- Mensagem que chega no WhatsApp do salão de um profissional ativo (`professionals.phone_e164`, com ou sem o nono dígito) não vira cliente, não é gravada nem vai para a IA (`messaging/inbound.ts`, resultado `{ handled: false, reason: 'staff' }`). Teste: `tests/db/inbound-staff-phone.test.ts`. Ver `equipe.md`.

## Em vidro (só com a chave)
- **Áudio do cliente** (prancha 12): `AudioBalao.tsx` toca o áudio recebido. O app **não guarda** o arquivo: `api/conversas/audio/[id]` confere o dono da mensagem e baixa da Evolution na hora, em MP4 por causa do iPhone (`messaging/audio.ts`, `store.playableAudio`). Só mensagem recebida, só número na Evolution; no oficial (Meta/Gupshup) continua "[áudio]". Áudio que o WhatsApp já apagou mostra "Tentar baixar de novo". Precisa de `media-src blob:` na CSP (`next.config.ts`).
- Desconectar pergunta em `ui/Pergunta`; as mensagens do mês (`UsageCard`) usam `ui/Tubo`.
- Conversa (`ChatSheet`): `.campo-preso` + `ui/CorpoConversa`, a conversa passa por trás. Aviso "sem telefone" e envio pelo app (`AppHandoff`) seguem fora da rolagem.

## Confirmação com o WhatsApp desconectado (QA 28/12)
`booking-send` marca `booking_retry_at` também em `WHATSAPP_OFFLINE`: o worker tenta a cada 5 min por até 1 h desde o agendamento. Depois disso não envia.
