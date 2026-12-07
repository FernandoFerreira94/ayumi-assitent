# Reserva aguardando pagamento, pagamento total e link agendado (design)

Data: 04/12/2026 · Thread "Reservar horário aguardando sinal" · Prancha aprovada: `prancha-reserva-sinal.html` (mesma pasta; PC `Projetos\bubbly\`).

## Por quê
1. Um horário com sinal pedido e não pago hoje bloqueia a agenda igual a um confirmado e some da grade. A dona não sabe que ele é "só reserva" e não consegue dar a vaga para quem chegou pagando.
2. Hoje só dá para pedir sinal menor que o total; o usuário quer cobrar 100% antes em alguns casos.
3. Cliente agenda com antecedência e só pode pagar num dia certo; o link vale 24 h e, mandado na hora, vence antes. O link precisa sair no dia combinado.

## Metas
- "Reservado · aguardando pagamento" visível (grade do dia, cartão, lista de agendamentos, passo Quando?).
- Agendar por cima de uma reserva: aviso com **Manter a reserva** (principal) ou **Cancelar reserva e agendar** → pergunta "Avisar {nome}?" (Cancelar e avisar / sem avisar / Voltar).
- Opção **Total (100%)** no pedido de sinal, com atalhos 30% · 50% · Total.
- **Quando mandar o link?** Agora | Escolher dia (+ hora 09:00 / 12:00 / 18:00), só com "Pedir ao cliente".

## Não metas
- Liberar o horário sozinho quando não pagam (continua: link novo + push; a dona decide).
- Status novo no banco. "Reservado" é rótulo derivado.
- Texto do link agendado editável na Central (v1 fixo).
- Plano Empresa (branch `claude/empresa`): entra quando a main for juntada lá.

## Anti-metas (falharia mesmo "funcionando")
- Cancelar a reserva de quem acabou de pagar.
- Cliente receber cobrança ("Sinal pendente") antes do dia combinado do link.
- Tela poluída: a reserva é uma cor e uma palavra, não um bloco a mais.

## Abordagens consideradas
- Mostrar a reserva: **na grade do Quando?** (escolhida pelo usuário 04/12) × só ao salvar. A grade mostra antes da escolha; o servidor confere de novo nos dois casos.
- Trocar de horário: cancelar + inserir **na mesma transação** (escolhida) × cancelar pelo cartão e depois agendar (dois passos, corrida).
- Link agendado: **coluna no agendamento + rodada do worker** (escolhida; mesmo padrão de `booking_retry_at`/`cancel_notice_at`) × job pg-boss com atraso (some se o horário mudar, difícil cancelar).

## Regras
**Reservado** = `status = pending_confirmation` + `deposit_requested_cents` + pago < pedido + horário futuro (função pura `isReserved`).

**Conflito:**
- `bookingSlots` devolve também `reserved: [{ time, appointmentId }]`: horários que só não cabem por causa de **uma** reserva (nenhum outro ocupado). Chip âmbar "Reservado".
- Tocar abre `ReservedAsk` com dados de `reservedInfo(id)`: primeiro nome, serviço, faixa, "Sinal/Pagamento R$ X", vencimento do link (ou "link sai dia X").
- Cancelar e agendar: form `replaceReservedId` + `replaceNotify`. No servidor, dentro da transação do agendar: trava, confere que ainda é reserva (senão `RESERVATION_PAID` "Ana acabou de pagar. O horário continua com ela."), `setStatus(cancelled, notify)` (carteira: pago vira crédito; aviso sai pelo worker em 15 s), depois `insertAppointment`. Falhou o insert = nada é cancelado.
- "Outro horário", Remarcar (folha), Editar (dia/horário) e arraste: o servidor devolve `SLOT_RESERVED` com o id quando o único conflito é uma reserva; a tela abre o mesmo `ReservedAsk` e repete com `replaceReservedId`.
- Confirmado, sem pedido ou já pago: bloqueia como hoje (`SLOT_TAKEN`).

**Pagamento total:**
- Pedido == valor a pagar passa a valer (maior continua erro). Palavra "pagamento" no lugar de "sinal" quando o pedido cobre o total (`depositWord`): mensagens (agendamento, Sinal pendente, link vencido, recibo), selo "Pagamento pedido R$ X", página `/p/`, push.
- Pago pelo link ou marcado à mão cobrindo o total: confirma e grava `paid_at`/forma (quitado).
- Editar o valor de um atendimento com pedido total: o pedido acompanha o total novo (continua 100%).

**Link agendado (migration 0092):**
- `appointments.deposit_link_at timestamptz` (quando sair; null = sem agendamento) e `deposit_link_sent_at timestamptz`.
- Validação: futuro (≥ agora + 15 min) e dia antes do dia do horário (até a véspera). Hora fora do silêncio (`nextSendable`).
- Ao agendar: confirmação da reserva sai na hora **sem link nem Pix**: "O link para o pagamento de R$ X chega na qua, 9/12. Com ele pago, seu horário fica confirmado." Sem cobrança aberta. Mensagem de agendamento desligada na Central: nada sai agora.
- Worker (`runReminders`, antes do 1º aviso): toma `deposit_link_at <= agora` (UPDATE atômico), confere reserva + telefone + sem SAIR, abre a cobrança (MP) ou usa a chave Pix, manda o texto fixo do link e grava `deposit_link_sent_at`. Falha temporária: volta para +5 min; recusada: desiste e avisa a dona por push.
- Enquanto `deposit_link_at` existe: 1º/2º aviso não saem para esse horário (nem lembrete nem cobrança). Até 12 h depois do envio do link: "Sinal pendente" não sai.
- Cartão: linha "Link sai qua, 9/12 às 9:00" com **Mandar agora** e **Mudar dia**. Mandar agora, "Mandar novo link" e "Cobrar sinal" limpam o agendamento.
- Remarcar para um dia em que a data do link já não é véspera: o envio agendado é limpo e o toast avisa "o link agendado foi cancelado, mande pelo cartão".
- Cancelado, concluído, faltou ou pago: o worker não manda.

## Decidido pelo usuário (04/12)
Pagamento total no sinal; reserva na grade do Quando?; prancha e propostas aprovadas ("Aprovado" 14:01): sem liberar sozinho, cancelar usa a pergunta de avisar, pago vira crédito, link com dia e hora (9h padrão), Sinal pendente não cobra antes, Mandar agora cancela o agendado.

## Escolhas minhas (para o usuário conferir)
- Texto do link agendado fixo (não entra na Central agora).
- Mensagem de agendamento desligada + link agendado: nada sai ao agendar (hoje, com sinal pedido, sai mesmo desligada).
- Remarcar que invalida a data do link: limpa e avisa no toast (não pergunta de novo).
- Editar valor mantém o pedido em 100% quando era total.
- Migration 0092 só vai para produção no merge, com ok escrito do usuário.

## Para quem constrói decidir
Nomes de componentes, divisão de arquivos, textos de erro curtos no padrão de `lib/errors.ts`.
