# Remarcar com opções para a cliente (design curto)

Data: 21/12/2026. Pedido do Fernando na thread; decisões abertas fechadas pelo coordenador do projeto com a recomendação. Prancha: `Projetos\bubbly\prancha-remarcar-opcoes.html`.

## Por quê

No teste, a cliente mandou "Vou precisa remarca amiga", "Desculpa", "Pode ser quinta feira?". O app guardou quinta (24/12) como dia pedido, mas só a 1ª mensagem ficou ligada ao horário: a profissional não vê o que a cliente escreveu depois. E hoje a profissional só consegue remarcar direto num horário; não dá para oferecer opções e deixar a cliente escolher.

## Objetivo

1. O pedido de remarcar mostra todas as mensagens da cliente desde o pedido (até a profissional agir), com o dia entendido em destaque.
2. A profissional escolhe um ou mais horários (os sugeridos ou outro dia/horário) e:
   - **Perguntar à cliente**: uma mensagem só com as opções numeradas;
   - **Remarcar direto**: como hoje, só com um horário.
3. A cliente responde com o número. Se o horário ainda está livre: remarca e confirma (padrão). Se foi ocupado: nada muda e a profissional é avisada. Sem resposta em 12 h: a profissional é avisada.
4. Ajustes › Mensagens: "Quando a cliente escolhe um dos horários oferecidos": **Remarcar sozinho** (padrão) ou **Me avisar para eu decidir**.

Não-objetivos: bloquear horários enquanto a cliente não responde; IA nova (a leitura de data atual, regra + `extractDate`, continua); mudar o menu 1/2/3 do lembrete.

## Abordagens

1. **Escolhida:** tabela nova `reschedule_offers` (uma oferta por envio, com a lista de horários) + passo novo no inbound antes do alvo do lembrete, no mesmo molde da oferta da lista de espera (`waitlist/answer.ts`). Isola a regra e não mexe na lista de espera.
2. Reaproveitar `waitlist_offers`: menos tabela, mas a lista de espera tem fila, expiração e estágios próprios; misturar quebraria as duas.
3. Guardar as opções em JSON no próprio agendamento: sem tabela, mas perde histórico e complica idempotência e o "ocupado depois".

## Regras

- Mensagens da cliente que caem na continuação do pedido (follow-up) passam a ser gravadas com `appointment_id` do horário. O card lista as mensagens `direction = 'in'` desse horário desde `reply_at`, em ordem, com a hora; o trecho do dia entendido fica destacado quando a regra achar.
- Oferta: até 4 horários, todos futuros, sem repetir. Texto (exato):
  `Oi! Tenho estes horários para o seu {servico}:\n1 - {Dia dd/mm} às {hh:mm}\n...\n\nResponda com o número do que fica melhor 😊`
- Responder: só o número sozinho (1..N) ou a citação da mensagem da oferta com o número. Qualquer outro texto: conversa com a profissional (sem IA, sem resposta automática); a oferta continua aberta.
- Oferta aberta por 12 h (`ANSWER_WINDOW_HOURS`). Nova oferta para o mesmo horário substitui a anterior. A oferta vale antes do lembrete em aberto (é a pergunta mais nova).
- Escolheu com "Remarcar sozinho" e livre: move o horário pelo caminho do Remarcar (`moveAppointment`, aviso "now"), que manda "foi remarcado" à cliente e zera o estado. Grava a oferta como `accepted`.
- Escolheu e ocupado, ou modo "Me avisar": a oferta fica `chosen` com o índice, push à profissional ("{Nome} escolheu {dia} às {hora}" ou "...mas o horário foi ocupado"), e o card mostra o horário escolhido com um botão de remarcar.
- 12 h sem resposta: o worker marca `expired` e manda push "{Nome} não respondeu aos horários".
- Respostas da cliente desligadas (`reply_notice = false`) não impedem a oferta (é ação da profissional), nem a confirmação da remarcação (é o aviso de remarcação, regido por `reschedule_notice`).
- De 21h às 6h a oferta não sai na hora: a tela avisa que sai às 6h (mesmo padrão das respostas guardadas) — chamada minha.

## Banco

- Migration `0155_reschedule_offers.sql`: tabela `reschedule_offers` (id, tenant_id, appointment_id, slots jsonb `[{startsAt, endsAt}]`, status `open|accepted|chosen|expired|replaced`, chosen_index int null, question_at, question_external_id, created_by, created_at) com RLS no padrão das outras tabelas por tenant e índices em (tenant_id, appointment_id) e (status, question_at); coluna `tenants.reschedule_offer_auto boolean not null default true`.
- Migration só local até o OK do Fernando para produção.
