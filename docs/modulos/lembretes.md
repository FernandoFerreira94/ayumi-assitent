# Lembretes (1º e 2º aviso, não respondeu)

_Atualizado em 07/12/2026 (main em #384). Como a IA lê as respostas e o que ela decide sozinha: [bolha.md](bolha.md)._

**Finalidade:** o worker manda o 1º aviso (padrão 24 h antes) e o 2º aviso (padrão 3 h) pelo WhatsApp, respeitando horário de silêncio, e avisa a dona quando a cliente não respondeu. A dona liga/desliga e edita as mensagens na **Central de mensagens** (Ajustes > Mensagens, 30/11): Agendamento, 1º e 2º aviso, Remarcação, Cancelamento e Respostas da cliente.

## Onde está cada assunto

| Vai mexer em… | Abra |
|---|---|
| textos das mensagens, Central de mensagens, cartão | [textos](lembretes/textos.md) |
| comprovante lido pela IA, sinal nos avisos, link | [sinal nas mensagens](lembretes/sinal.md) |
| confiabilidade, cancelamento e WhatsApp oficial | [envio](lembretes/envio.md) |

## Regras que não podem quebrar

- Sempre marcar antes de enviar (claim) e soltar em falha: dois workers não mandam o mesmo aviso.
- Não reenviar aviso de horário que já passou; remarcar ou cancelar invalida o aviso pendente.
- Comprovante nunca confirma o sinal só pelo nome, e nunca há duas cobranças juntas ([sinal](lembretes/sinal.md)).

## Arquivos
- `features/reminders/run.ts` (`runReminders`: todos os estúdios; erro de um não para os outros).
- `core.ts`: `claimDue`/`release` (claim para não mandar duas vezes), `sendReminders`, `getReminderSettings`, `getMessageSettings`, `saveMessageSettings`.
- `nudge.ts` (2º aviso, `isQuietHour`, `claimNudges`), `no-reply.ts` (`claimNoReplies`, `notifyNoReplies`), `text.ts` (modelos com `{chaves}`: nome, servico, dia, hora, valor, salao, endereco, mapa; desde 23/11 os padrões não têm `{nome}`, a dona põe se quiser; o de agendamento traz 📍 `{endereco}` e 🗺️ `{mapa}`, que somem sem endereço), `actions.ts` (`setMessageOn`, `saveMessage`, `saveMessagePrefs`; texto igual ao padrão vira null), `center.ts` (grupos, nomes, consequência de desligar, contador; puro), `template-insert.ts` (dados e inserção no cursor; puro), `MessagesCenter.tsx` (lista), `MessageEditor.tsx`, `RepliesEditor.tsx` e `TemplateField.tsx` (folhas).
- Worker: `src/worker/index.ts`, fila a cada 5 min.

## Chave {profissional}
- `MessageData.professional` alimenta `{profissional}` (agendamento, 1º e 2º aviso). `professionalLabel(nome, tamanhoDoTime)` devolve vazio com menos de 2 profissionais ativas (Individual). Vazia, a chave some sem espaço duplo, vírgula solta ou linha "Rótulo: {profissional}" (`withoutProfessional`). `claimDue`, `claimNudges` e `booking-send` trazem o nome do atendimento. Na barra de dados (`template-insert.ts`). O "Pode me confirmar?" segue a main (merge de 03/12).

## Dados
- `appointments` (`reminder_sent_at` e colunas de 2º aviso/não respondeu), `tenants` (`reminder_template`, `second_reminder_template`, `booking_template`, `reminder_hours`, `second_reminder_hours`).

## Ligações
- **Usa:** messaging (porta de envio), push (não respondeu).
- **Usado por:** messaging (textos e estado do aviso ao ler respostas), nav/sino (`listNoReplies(tx, now, professionalId?)`: a profissional vê só os atendimentos dela), worker.

## Cuidados
- Sempre claim antes de enviar e `release` em falha; dois workers não podem mandar o mesmo aviso.
- Falha **recusada** (`MessagingRejectedError`, 400 da Evolution, ex.: número sem WhatsApp) não volta para a fila: fica como tentado. Só falha temporária/offline faz `release`. Toda falha loga `reminder_send_failed`/`nudge_send_failed`/`pending_send_failed` com o id do agendamento e o motivo (nunca o telefone).
- **Pedido solto** (14/12): cliente que pede remarcar/cancelar sem lembrete em aberto deixa o horário em `reschedule_requested` e o 1º/2º aviso não saem (ver [respostas da cliente](whatsapp/respostas-da-cliente.md)).
- Não reenviar aviso de horário que já passou; remarcar/cancelar precisa invalidar aviso pendente.
- **Horário mudou** (`appointments/core.SCHEDULE_RESET`, 23/11): volta a aguardar confirmação e zera 1º e 2º aviso, não respondeu, resposta, pedido de cancelar, `ai_handoff_at` e `pending_reply`. Editar e "remarcar agora" zeram na hora; o arraste ("later") só zera quando o aviso de remarcação é processado (`reschedule-send`), então arrastar e desfazer não mexe em nada. Mudar só a duração não zera. Exceção: remarcar na hora pelo link fica confirmado (ver [agendamento online](agendamento-online/pagina-publica.md)).
- **Sem lembrete logo após a confirmação:** agendou dentro da janela do 1º aviso → a mensagem pede a confirmação, grava `reminder_sent_at` e entra como `kind = reminder` (`booking-send` + `asFirstReminder`). Fora da janela, a confirmação é só informativa (`auto_reply`).
- 1º aviso só até 2 h antes do horário (`reminders/core.FIRST_MIN_LEAD_HOURS`, 23/11): em cima da hora (WhatsApp reconectado, rodada atrasada) não sai pedido de confirmação. Envio para a Evolution desiste em 10 s (`messaging/evolution.SEND_TIMEOUT_MS`) e vira falha temporária (`transient:timeout`), para não segurar a transação que trava os agendamentos; se tiver saído mesmo assim, pode repetir uma vez.
- **Aviso de cancelamento** (D3, 23/11, migration `0059`): o Cancelar do cartão pergunta "Avisar a cliente no WhatsApp" (ligado por padrão, só para horário futuro). `setStatus(..., notifyClient)` marca `appointments.cancel_notice_at` = agora + 15 s (`CANCEL_WAIT_MS`, depois do Desfazer); qualquer outro status limpa. O worker (`messaging/cancel-send.sendDueCancelNotices`, no `runReminders`) manda uma vez se continua cancelado, no futuro e sem SAIR; texto `reminders/text.cancelText`; grava como `auto_reply`. Falha temporária tenta de novo em 5 min.
- Cancelar, falta ou concluir apagam `pending_reply` (resposta da noite não sai com data velha).
- 1º aviso na mão: o cartão do agendamento tem "Pedir confirmação" (ver [envio](whatsapp/envio.md), Mensagens ao cliente pelo cartão); conta como o 1º aviso. Com sinal pendente o item vira **"Cobrar sinal"** e manda o aviso de sinal pendente (link novo), sai mesmo com a mensagem desligada na Central.
- Mudou aqui: Redeploy do **worker** também.
- Testes: `tests/db/nudge.test.ts`, `tests/unit/reminder-text.test.ts`, `nudge.test.ts`, `booking-text.test.ts`.
- Opt-out: cliente que responde só `SAIR`/`PARAR`/`PARE`/`STOP` ganha `clients.opted_out_at` (`replies.parseOptOut`, tratado no `inbound.ts` antes da IA) e sai da confirmação (`booking-send`) e do 1º/2º aviso (`claimDue`/`claimNudges` filtram); `VOLTAR` desfaz. Resposta automática uma vez, na hora, mesmo à noite (24/11: sem ela a cliente não sabe se valeu). Mensagem manual da dona continua saindo.

## Regras de tempo (conferidas no código em 17/11)
- 1º aviso: `tenants.reminder_hours` (padrão 24 h antes); pode ser desligado (`tenants.first_reminder`, migration `0030`). Sem 1º aviso, o 2º vira o único lembrete.
- 2º aviso: `tenants.second_reminder_hours` (null = desligado, o padrão de conta nova desde 23/12: `createOwnStudio` grava null; a coluna segue com default 3 e quem já tinha não mudou; ligado começa em 3 h). Só sai para quem recebeu o 1º há pelo menos 2 h e antes da janela do 2º (ou, sem 1º aviso, para agendamento criado antes da janela). Confirmadas recebem só lembrete; pendentes recebem pedido de confirmação (`nudge.claimNudges`). Desde 24/11 o 1º aviso faz o mesmo: quem já confirmou recebe `DEFAULT_REMINDER_CONFIRMED`, sem pedir confirmação (`claimDue` devolve `confirmed`).
- Silêncio: 21h–6h no fuso do estúdio (`reminders/quiet.ts`), vale para 2º aviso e respostas automáticas.
- Não respondeu (push à dona): 60 min depois do 2º aviso, ou 120 min depois do 1º quando não há 2º (`no-reply.ts`).
- Respostas da noite: a resposta automática para quem escreveu no silêncio fica em `appointments.pending_reply` (migration `0029_pending_reply`) e sai na primeira rodada depois das 6h (`messaging/pending.sendPendingReplies`, chamada pelo `runReminders`). Desde 23/11 guarda só o pedido (`@confirm`/`@cancel`/`@reschedule`, `messaging/pending-rules`); o texto é montado na hora de sair ("hoje" certo) e não sai se o status já não é o que a cliente pediu ou o horário passou. Texto antigo sai como está.
