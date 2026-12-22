# Agenda · Pagamento e sinal

Parte da ficha [Agenda](../agenda.md).

## Regras de tempo e pagamento
- **Concluir e faltar só a partir do início:** `appointments/no-show.ts` (`canConclude`, `canMarkNoShow`). `core.setStatus` recusa com `DONE_TOO_EARLY` / `NO_SHOW_TOO_EARLY` (a trava de verdade; vale para `updateStatus`, lote e conclusão automática). O `AppointmentCard` escolhe o botão principal em `main-action.ts`: horário confirmado futuro não oferece "Concluir".
- **Selo "Pago no atendimento"** (`paymentState`) só em concluído que já começou. Concluído de horário futuro (legado, por engano) mostra o estado real e o cartão oferece **"Reabrir horário"**, que volta o status e anula a baixa automática.
- **Remarcar concluído:** `moveAppointment` (cartão e arraste) recusa concluído (`NOT_ALLOWED`); só `editAppointment` ("Editar") remarca concluído, e aí volta a `pending_confirmation`, zera `auto_done_at` e anula a baixa automática ("Saiu de concluído").
- **Sinal no Pix próprio:** o quadro do Mercado Pago (`onlineChargeAction`) só aparece com `deposit_mode = mercadopago` (ou cobrança já paga, que fica no histórico). No Pix próprio o caminho é "Cobrar sinal" em Mensagens. "Mandar novo link" devolve `PAY_LINK_OFF` (Pix próprio) ou `PAY_LINK_CLOSED` (horário fechado) em vez de erro genérico; trocar o modo para Pix cancela as cobranças abertas (`accounts.cancelOpenCharges`). Concluído/cancelado/faltou não mostra botão de novo link.
- **Matriz de cenários** (`tests/db/agenda-scenarios.test.ts`, o número é o do teste):
  1. futuro confirmado + Concluir → `DONE_TOO_EARLY`, segue confirmado.
  2. futuro + Faltou → `NO_SHOW_TOO_EARLY`.
  3. passado confirmado + Concluir → ok, selo `on_service`.
  4. passado concluído pelo sistema → `auto_done_at` preenchido, `on_service`.
  5. futuro com sinal pedido, nada pago → `deposit_requested`.
  6. futuro com sinal pago → `deposit` (pagamento parcial do pedido segue `deposit_requested`).
  7. MP sinal vencido → quadro `expired`, horário segue confirmado.
  8. MP sinal pago → `paid`, horário confirmado.
  9. Pix próprio com cobrança antiga aberta → sem quadro.
  10. remarcar concluído para o futuro → `pending_confirmation`, baixa anulada, selo "A pagar".
  11. cancelar futuro com sinal pago → `cancelled`; com mais de 24 h o sinal vira crédito, nada retido (política padrão, `cancelOutcome`).
  12. faltou após a hora com sinal pago → `no_show`; a política padrão retém o sinal sugerido (30%, R$ 24 de R$ 80) e o resto vira crédito.
- Testes: `tests/unit/conclude-rule.test.ts`, `main-action.test.ts`, `payment-future-done.test.ts`, `online-deposit-view.test.tsx`; `tests/db/conclude-guard.test.ts`, `deposit-pix-mode.test.ts`, `agenda-scenarios.test.ts`.

## Lista de agendamentos com sinal

- Tela `/agendamentos` (menu "Agendamentos", grupo "more"): só visão. Hoje até 60 dias, sem cancelados/faltas (`appointments/agendamentos.listAhead`, reaproveita `pendencias.appointmentRows`).
- Regras puras em `appointments/deposit-list.ts`: `depositGroup` (a partir do `paymentView`: sinal pago, sinal pedido, sem sinal, pago), `summarize`, `inPeriod` (Hoje, 7 dias, Próximos + busca sem acento), `byDay`, `dayHeading`.
- UI `DepositAgenda.tsx`: 4 caixas de resumo que também filtram, período, busca, lista por dia; tocar abre o `AppointmentCard` numa folha (Sinal recebido, Confirmar etc.). `?periodo=` e `?sinal=` (deposit|requested|none|paid) abrem filtrado; a URL acompanha sem recarregar.
- `?profissional=<id>&de=&ate=` ("Ver atendimentos" da Gestão, ver [gestao.md](../gestao.md)): `deposit-list.rangeFilter` valida (uuid, datas, até 366 dias) e `agendamentos.professionalAppointments` confere que a profissional é do salão antes de listar os dela no intervalo (passado incluído, status que a Gestão conta). A tela vira "Atendimentos de <nome>" sem os chips de período (`fixedRange`); inválido ou de outro salão cai na lista normal. Sem `canSeeMoney` (gerente) a lista vem sem R$ (`hideMoney`): sem resumo nem valor por linha, porque a soma dos concluídos seria o "Recebido" que a Gestão esconde dela.
- Por profissional (só com 2+ ativas e fora do intervalo fixo; a página passa `pros` e `initialPro`): chips "Todos" + uma por pessoa filtram a lista e os resumos, gravando `?quem=<id>` (id fora da lista = "Todos"). Em md+, "Lista / Por profissional" (salvo em `localStorage` `bubbly.agendamentos.view`) troca para `ProfessionalColumns`, uma coluna por ativa. Profissional inativa não ganha chip nem coluna, mas suas linhas aparecem em "Todos". Agrupamento puro: `inProfessional`/`byProfessional`.
- Os resumos usam `components/ui/SummaryCard` (cartão padrão; tokens `--card-shadow*` em `globals.css`).
- Ações da agenda revalidam `/agendamentos` junto com `/agenda`. Testes: `tests/unit/deposit-list.test.ts`, `tests/unit/deposit-agenda-pros.test.tsx`, `tests/unit/summary-card.test.tsx`, `tests/e2e/agendamentos.spec.ts`.

## Pagamento da cliente
- Manual, sem gateway. `appointments.paid_at` (quando a dona marcou; antes de `starts_at` = "Pago adiantado") e `payment_method` opcional (`pix` | `dinheiro` | `cartao`, só com `paid_at`; migration 0048).
- Regras puras em `appointments/payment.ts` (`paymentState`, `paymentView`, `parsePayment`). Sem marcação: concluído = "Pago no atendimento"; em aberto = "A pagar".
- Marcar: na folha de agendar (`PaymentFields form`, campos `paid`/`paymentMethod`) ou depois pelo selo do `AppointmentCard` → `PaymentSheet` → `actions.updatePayment` → `core.setPayment` (não mexe em status nem valor; cancelado não aceita marcação nova). Toast com Desfazer.
- `listDay` e `pendencias` trazem `paidAt`/`paymentMethod`; `version.ts` inclui o pago.
- Testes: `tests/unit/payment.test.ts`, `tests/db/payment.test.ts`, `tests/e2e/pagamento.spec.ts`.
- 19/11 (carteira): marcar/desmarcar pago e agendar já pago também gravam no extrato `client_ledger` (ver [carteira.md](../carteira.md)).
- 19/11 (carteira PR 2): estado `deposit` (sinal), `paidCents` em `listDay`/`pendencias`/`version.ts`; concluir grava o resto no extrato e sair de concluído anula. Ver [carteira.md](../carteira.md).
- 19/11 (carteira PR 3): `setStatus` acerta a carteira ao cancelar/faltar (crédito ou sinal retido) e devolve `wallet`; `insertAppointment` usa o crédito da cliente sozinho. Ver [carteira.md](../carteira.md).
- 19/11 (carteira PR 4): agendar com pacote usa a sessão sozinho; o serviço entra pelo valor da sessão (`appointments.client_package_id`). Ver [carteira.md](../carteira.md).

## Pagamento no card do dia
- Só o card da grade do dia (`AgendaDay`, `.ag-ev`). Regra pura `appointments/card-payment.ts` (`cardPayment(view, priceCents, status)`), a partir do `PaymentView` que já chega; `AgendaAppointment` ganhou `priceCents` (preenchido em `DaySchedule`).
- Pago (`advance`, `paid`, `on_service`) → selo verde `.ag-pay[data-pay="paid"]` "✓ R$ 80,00"; sinal → `.ag-pay[data-pay="deposit"]` "R$ 30,00 de 80". Com 45 min+ a linha `.sub` troca data e duração por "**Pago** · Pix" ou "**Sinal pago** · falta R$ 50,00". `aria-label` ganha ", pago com Pix" ou ", sinal de R$ X pago, falta R$ Y".
- Sem selo (preço simples como antes): a pagar, sinal pedido, serviço de R$ 0 e status faltou/cancelado (o sinal vira retido ou crédito, ver [carteira.md](../carteira.md)).
- Testes: `tests/unit/card-payment.test.ts`, e2e `tests/e2e/pagamento.spec.ts`.

## Reserva aguardando pagamento
- **"Reservado" é derivado, sem status novo:** `reservation.isReserved` = `pending_confirmation` + `deposit_requested_cents` + pago < pedido + horário futuro. Rótulo único em `status-label.statusLabel` (só serve a reserva; cartão `LABEL`, grade `CONFIRM_CHIP` e lista `STATUS_LABEL` ainda são tabelas próprias).
- **Grade do dia / cartão / lista:** chip âmbar "Reservado" (ampulheta). Passo "Quando?" do agendar mostra o chip nos horários que só não cabem por causa de **uma** reserva: `bookingSlots` devolve `reserved: [{ time, appointmentId }]` (`reserved-slots.ts`).
- **Trocar a reserva por outro agendamento:** `ReservedAsk` (dados de `actions.reservedInfo`: primeiro nome, serviço, faixa, valor que falta, vencimento do link ou "link sai dia X"; `reserved-facts.ts`) → **Manter a reserva** (principal) ou **Cancelar reserva e agendar** → "Avisar {nome} no WhatsApp?" (`NotifyAsk`: Cancelar e avisar / Cancelar sem avisar / Voltar).
- **Mesma transação:** `core.claimReservedSlot` (`createAppointment`, `moveAppointment`, `editAppointment`) trava o estúdio, confere que a reserva ainda é reserva (se pagou no meio: `RESERVATION_PAID` "{nome} acabou de pagar. O horário continua com ela."), cancela com `setStatus` (pago vira crédito; aviso pelo worker em ~15 s) e só então grava/move. Falhou = nada é cancelado. Campos do form: `replaceReservedId` + `replaceNotify`.
- Remarcar (folha), Editar, "Outro horário" e arraste: o servidor devolve `SLOT_RESERVED` com o id quando o único conflito é uma reserva; a tela abre o mesmo `ReservedAsk` e repete com `replaceReservedId`. Confirmado, sem pedido ou já pago continua `SLOT_TAKEN`.
- **Cuidados:** `createdBy` fica null em move/edit com troca (buraco de auditoria conhecido); o servidor não libera a reserva sozinho quando não pagam (decisão: a dona decide).
- Testes: `tests/db/reserved-slots.test.ts`, `reserved-replace.test.ts`, unit `reservation`, `reserved-slots`, `reserved-facts`, `appointment-status-label`; e2e `reserva.spec.ts`.

## Link agendado no cartão
- `payments/ui/ScheduledLinkRow` no cartão: "Link sai qua, 9/12 às 9:00" com **Mandar agora** e **Mudar dia** (ações em `payments/scheduled-link.ts`; hoje busca por cartão ao montar). Mandar agora, "Mandar novo link" e "Cobrar sinal" limpam o agendamento.
- Remarcar para um dia em que a data do link já não é véspera limpa o envio agendado e o toast avisa. Ver `lembretes.md` e `carteira.md` para worker e regras.
