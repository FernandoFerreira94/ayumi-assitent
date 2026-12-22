# Lembretes · Envio

Parte da ficha [Lembretes](../lembretes.md).

## Confiabilidade e cancelamento
- Mensagem de agendamento que falha por instabilidade (`WHATSAPP_UNAVAILABLE`: rede, 5xx, timeout) ganha `appointments.booking_retry_at` (migration `0061`) = +5 min (nunca de madrugada) enquanto o agendamento tiver menos de 1 h (`BOOKING_RETRY_FOR_MS`). O worker (`booking-send.sendDueBookingRetries`, no `runReminders` antes do 1º aviso) toma o pendente e tenta de novo; se o 1º aviso já saiu, não manda. Desconectado ou número recusado não repete. Agendamento cancelado/fechado não recebe.
- **Instruções de pagamento automáticas** (migration `0113`): `appointments.pay_instructions_state` = `nopay` (reserva saiu sem Pix/MP; manda sozinho quando houver chave e a responsável recebe push uma vez), `code` (Pix copia e cola não saiu: reenvia só o código), `resend` (mensagem com `delivery = failed`, ou aceita e sem confirmação há 15 min, uma vez), `failed` (desistiu: push com a causa). A rodada `messaging/pay-instructions.sendDuePayInstructions` roda no `runReminders` depois dos reenvios de agendamento; reaproveita `sendDepositLinkNow`; 3 tentativas de 5 min, nunca de madrugada, só com ≥ 2 h até o horário. Os textos não prometem "já te passo como pagar".
- Aviso de cancelamento editável em Ajustes > Mensagens ("Ao cancelar", `tenants.cancel_template`, null = `DEFAULT_CANCEL`). Linha automática quando o que a cliente pagou virou crédito (`wallet/core.creditFromAppointment`): "O valor de R$ X que você já tinha pago ficou como crédito…". Sinal retido nunca aparece.
- Remarcação com algo pago: linha "O que você já pagou continua valendo para o novo horário 💜".
- Sem dica do SAIR nas mensagens (03/12, decisão do usuário): a frase "Se preferir não receber lembretes, é só responder SAIR." saiu da 1ª mensagem automática (`OPT_OUT_HINT` e `core.firstAutomatic` removidos). Responder SAIR continua funcionando.

## WhatsApp oficial

Em salão no oficial, o texto editado na Central só sai com a janela de 24h aberta; fora dela sai o modelo aprovado pela Meta, mostrado em "Texto padrão" no editor. O aniversário pede confirmação com o custo antes de ligar. Detalhes em [whatsapp.md](../whatsapp.md).
