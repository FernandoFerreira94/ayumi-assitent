# Lista de espera: oferta da vaga pelo WhatsApp (design)

Data: 10/12/2026 · Prancha aprovada: `/mnt/project-files/lista-espera-whatsapp/prancha-lista-espera-whatsapp.html`

## Por quê
Hoje a vaga que abre vira aviso no sino e a dona chama o cliente na conversa. O sistema não sabe a resposta: a dona
precisa ler, agendar, pedir o sinal e atualizar a fila à mão. O pedido: o cliente responde pelo WhatsApp e o sistema
age (agenda, manda o sinal, mantém ou muda a preferência na fila), com a dona no controle de quem recebe a oferta.

## Decisões do usuário (10/12)
- **A:** a oferta só sai quando a dona toca **Oferecer** no aviso (nada automático).
- Fila inteira num card em **Vagas** (folha com a fila e "+ Adicionar"), sem página nova.
- Recusa: pergunta "1 Continuar na lista / 2 Mudar o dia"; o dia escrito é lido pela regra de datas e, se ela não
  entender, pela IA.
- Prancha e regras do quadro aprovadas: horário não fica preso; vaga já pega = "acabou de ser preenchido" e segue na
  lista; resposta vale 12 h e só até 2 h antes do horário; com sinal, o "1" agenda aguardando sinal e o link sai na hora.

## Metas / não-metas / anti-metas
- Metas: oferta pelo WhatsApp com 1/2; "1"/"2" sem IA; texto livre pela IA (só com a oferta aberta); estado visível
  no sino, na ficha e na fila.
- Não-metas: oferta automática a vários; reserva do horário; oferta pelo link público (thread do agendamento online).
- Anti-metas: agendar por cima de alguém; responder conversa que não é resposta (silêncio por padrão); mandar mensagem
  sem a dona tocar; IA decidir com certeza < 0,9.

## Abordagens consideradas
1. **Escolhida:** oferta como "pergunta em aberto" própria (linha em `waitlist_offers`), com módulo
   `features/waitlist/answer.ts` chamado pelo `handleInbound` antes da busca de lembretes. Reaproveita regras de número,
   `parseIntent`, `classifyReply`, `parseDatePref`/`extractDatePref`, `insertAppointment` e `sendBookingMessage`.
2. Criar um agendamento "reserva" na hora da oferta e usar o fluxo de lembrete: prende o horário (contra a decisão) e
   polui a agenda.
3. Só abrir a conversa com texto pronto (hoje): o sistema não lê a resposta. Descartada pelo pedido.

## Como funciona
**Dados (migration 0133, `waitlist_offers`):** `stage` (`notified` padrão = só avisou a dona; `offered`, `declined`
(perguntou manter/mudar), `ask_day` (perguntou o dia), `accepted`, `taken`, `kept`, `changed`, `removed`, `handoff`),
`question_at` (última pergunta ao cliente), `question_external_id` (id do WhatsApp da última pergunta, para citação),
`deposit_cents` (sinal a pedir no aceite, nulo = sem), `appointment_id`, `answered_at`, `service_ids` (conjunto ofertado).
A linha (entrada, horário) já existe pelo aviso; Oferecer faz upsert. Ofertar outro horário para a mesma entrada fecha a
oferta aberta anterior (vira `kept`). 0131 e 0132 são de outras threads.

**Oferecer (dona):** `offerWaitlistSlotAction({ entryId, date, time, depositCents })`: entrada `waiting`, horário ainda
livre (`loadFreeSlots`), cliente com telefone e sem SAIR, WhatsApp conectado. Manda o texto (abaixo) pela porta do
estúdio, grava em `messages` (kind `waitlist`) e na oferta (`offered`, `question_at`, `question_external_id`).
A chave "Pedir sinal ao confirmar" aparece sempre que o estabelecimento recebe sinal; vem ligada se algum serviço da
entrada tem `deposit_required`; valor sugerido = `depositPct` do total (como no Agendar).

**Resposta (webhook):** depois de SAIR e do comprovante, `openOfferFor` acha a oferta aberta do cliente (citada, ou a
mais nova com `stage in (offered, declined, ask_day)`, `question_at` há até 12 h e, se `offered`, horário a mais de 2 h).
Ela vence o lembrete se foi citada ou se a pergunta é mais nova que a do lembrete em aberto. Dona escreveu depois da
pergunta = conversa (nada automático). Ordem: número sozinho → regra; mídia → aviso à dona; `parseIntent` (sim/não);
IA ligada e `looksLikeAnswer` → `classifyReply` (confirm ≥ 0,9 = aceita; cancel/reschedule ≥ 0,9 = recusa); senão aviso
à dona (`handoff`, push "Ana respondeu a oferta: confira a conversa").
- `offered` + aceita: trava, reconfere o horário; livre → `insertAppointment` (serviços da oferta, `depositRequestCents`
  = `deposit_cents`, `createdBy` nulo), `markBooked`, `accepted`; depois do commit `sendBookingMessage` (já manda Pix ou
  link do Mercado Pago), Google, push "Ana aceitou sex 11/12 · 9h". Ocupado → `taken`, texto TAKEN, push.
- `offered` + recusa → `declined`, texto KEEP_OR_CHANGE. Se a recusa já traz o dia ("só sábado"), vai direto para
  `changed`.
- `declined`: "1"/sim → `kept` + texto KEPT; "2" → `ask_day` + texto ASK_DAY; dia escrito → `changed`; "pode tirar",
  "não quero mais" → `removed` (entrada sai) + texto REMOVED.
- `ask_day`: `parseWaitPref` (regra: dias da semana e turnos) → senão `extractDatePref` (IA) convertido em dia da semana
  e turno → atualiza `weekdays/shifts` da entrada, renova 30 dias, `changed`, texto CHANGED, push "Bia mudou para
  ter/qui de manhã". Sem entender → `handoff`.
- Respostas automáticas saem na hora, mesmo à noite (resposta a uma pergunta que o cliente acabou de responder; minha
  decisão, igual ao SAIR). No máximo 3 por oferta.

**Textos (1ª pessoa, neutros):**
- OFFER: `Oi, {nome}! Abriu um horário {na sexta, 11/12, às 9h} para {serviço}. Quer esse horário?{ Para garantir, peço um sinal de R$ 30,00.}\n\n1 · Quero\n2 · Não posso`
- TAKEN: `Poxa, esse horário acabou de ser preenchido. Você continua na lista e aviso no próximo.`
- KEEP_OR_CHANGE: `Tudo bem! Quer continuar na lista?\n\n1 · Continuar na lista\n2 · Mudar o dia`
- KEPT: `Combinado, continuo te avisando.`
- ASK_DAY: `Qual dia e turno ficam melhores para você?`
- CHANGED: `Anotado: {ter/qui de manhã}. Aviso quando abrir.`
- REMOVED: `Tudo bem, tirei você da lista.`
- Aceite: a própria mensagem de agendamento do estabelecimento (Central), com o sinal quando pedido.

**Telas:** sino com "Agendar" + "Oferecer" (folha "Oferecer a vaga": para quem, chave do sinal, prévia, Enviar; "Abrir
no meu WhatsApp" = conversa de hoje); aviso mostra "Oferta enviada há X" quando já foi; ficha com etiqueta da situação
(Esperando, Oferta enviada, Recusou, Mudou o dia); Vagas com card "Lista de espera · N" → folha da fila (situação,
toque abre a ficha, Tirar, "+ Adicionar" com escolha do cliente pelo seletor por letra).

## Fica com quem constrói
Nomes internos, layout fino das folhas seguindo a prancha, mensagens de erro (lib/errors).
