# Carteira · Horário fixo

Parte da ficha [Carteira](../carteira.md).

## Horário fixo

Migration 0136.

Em equipe (Empresa): a regra não guarda profissional. `slotProfessional` escolhe a do último atendimento da série, senão a do último da cliente, senão a primeira ativa da equipe, sempre dentro das que o pacote aceita; agenda, bloqueio, conflito e marcação usam a dela. Profissional logada só marca para cliente do recorte dela (a série fica com ela) e só muda, encerra ou resolve a série que atende. Aviso do robô: dona, gerente e quem atende.

Spec: `docs/superpowers/arquivo/specs/2026-12-13-horario-fixo-design.md`. Código em `features/fixed-slots`: `rules.ts` (datas e conflito, puro), `core.ts` (banco), `run.ts` (robô), `actions.ts`, telas `SessionsChoice`, `FixedSlotForm`, `BookAllList`, `PickDaysList`, `FixedSheets`, `ClientFixedCard`. Parte da agenda: [agenda/agendar.md](../agenda/agendar.md), "Horário fixo". Prints: `docs/superpowers/evidencias/horario-fixo/`.

- **Tabelas:** `fixed_slots` (a regra: cliente, pacote, serviços, dia, horário, a cada 1, 2 ou 4 semanas; `ended_at` encerra, nada é apagado; um ativo por pacote) e `fixed_slot_misses` (data não marcada: `busy`, `blocked` ou `closed`), com RLS. `appointments.fixed_slot_id` e `fixed_date`, únicos por série: dia cancelado não volta e rodar duas vezes não duplica.
- **Robô:** fila `fixed-slots` no worker, 00:20 BRT. Mantém marcadas as próximas 4 semanas (28 dias) e avisa o dono por push (dia não marcado `/clientes?c={id}&fixo=1`; pacote acabou `&renovar={modelo}`). Estúdio só leitura ou encerrado é pulado; erro num horário fixo não para os outros.
- **Ficha:** "feitas" = atendimentos concluídos; "marcadas" = ainda por concluir (`packageSessionStatus`). No saldo as duas contam como usadas; pacote sem saldo e com marcadas segue na ficha como "todas as sessões já marcadas".
- **Venda:** na ficha e em Planos, pacote com 2 ou mais sessões pergunta "Como ficam as sessões?" (Agendar depois, Agendar todas agora, Horário fixo). No agendar, não. Renovar o pacote passa o horário fixo para o novo (`relinkOnRenew`).
- **Horário escolhido entre os livres (17/12):** o campo digitado virou grade de botões (`TimeGrid`). `freeTimes` (core) / `freeTimesAction` devolvem os horários livres de cada data com a mesma agenda do `previewDates` (expediente, ocupados com intervalo, bloqueios, profissional do cliente; `slotId` não conta a própria série). No horário fixo e no "Agendar todas", a grade junta as 2 próximas datas do dia da semana; horário que some da grade vira o primeiro livre; dia sem horário avisa e não deixa fixar. Os cards das datas têm ícone de calendário e de relógio.
- **Ficha do cliente com pacote (17/12):** o link "Criar horário fixo" virou o botão "Agendar sessões do pacote" (`PackageScheduleSheet`): **Horário fixo** ou **Dias avulsos** (`PickDaysList`: próximos 28 dias com horário livre, toca no dia, escolhe o horário, até as sessões que faltam; salva por `bookAllAction`). Prints: `docs/evidencias/horario-fixo-padroniza/`.
- **Regras:**
  1. Pacote acabou: o horário fixo continua, o dono recebe um push para renovar e os próximos entram "a pagar" no preço normal.
  2. Cada horário usa 1 sessão (`pickSession`). Renovado o pacote do mesmo cliente, os futuros da série sem pacote e sem nada pago ganham a sessão.
  3. Bloqueio, fora do expediente ou ocupado: não marca e avisa uma vez (Escolher outro ou Pular). Feriado só mostra "Confira" na prévia; o robô marca.
  4. Sem sinal. Lembrete de 24h com o pedido de confirmação segue normal.
  5. Uma única mensagem de WhatsApp ao cliente ao criar, com as datas. O robô não manda mensagem de agendamento.
  6. Mexer em um dia só não muda a série; dia cancelado não é recriado.
  7. Encerrar pergunta se cancela os futuros já marcados (padrão sim, sem aviso ao cliente).
- **Testes:** `tests/db/fixed-slots*.test.ts`, `tests/unit/fixed-slots-*.test.ts(x)`.

- Feriado de folga (28/12) não gera o horário fixo; reabrir o dia apaga o registro em `fixed_slot_misses` e ele volta (ver [vagas.md](../vagas.md)).
