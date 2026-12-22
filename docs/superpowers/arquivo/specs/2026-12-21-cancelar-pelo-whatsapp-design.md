# Pedido de cancelar pelo WhatsApp aparece como cancelar (design curto)

Data: 21/12/2026. Origem: teste do Fernando no estúdio Afrodite (agendamento 6925ed41), conferido no banco de produção só com leitura.

## Por quê

A cliente respondeu "3 - Cancelar" e o app mostrou "Quer remarcar / Pediu para remarcar e ainda não disse o dia", com Confirmar como ação principal. A dona não vê que a cliente quer cancelar. Trocar "2" por "3" logo depois também se perde.

## Causas (código atual)

1. `STATUS_FOR.cancel = "reschedule_requested"` (`messaging/pending-rules.ts`): cancelar e remarcar têm o mesmo status, e nada guarda qual dos dois a cliente pediu. A coluna `appointments.cancel_asked_at` existe, o `SCHEDULE_RESET` a zera, mas ninguém grava nela.
2. Correção numérica (até 2 h) só é aplicada se muda o status (`inbound.ts`, `changes`). 2→3 e 3→2 não mudam o status e são descartados (a mensagem nem fica ligada ao horário).
3. Editar o horário escolhendo "não avisar" (`notice = "skip"`) zera o estado e, se o horário novo já está na janela do 1º aviso, o worker manda na hora "Passando para lembrar... Pode me confirmar?". A cliente recebe uma mensagem sobre o horário novo sem a palavra "remarcado".
4. Respostas automáticas desligadas (`tenants.reply_notice = false` na Afrodite): configuração, não bug. Fora do escopo.

## Abordagens

1. **Escolhida:** manter `reschedule_requested` como status e usar `cancel_asked_at` para marcar que o pedido é de cancelar. Sem migration; quem já trata `reschedule_requested` (avisos pulam, Pendências listam, mover/remarcar funciona) continua igual. Escolhida pelo coordenador em nome do projeto, com a recomendação aceita.
2. Status novo `cancel_requested`: mais explícito, mas exige migration de enum e mexe em ~32 arquivos que filtram status.
3. Ler a intenção da última mensagem na hora de mostrar: frágil (conversa solta, correções, mensagens apagadas).

## Regras

- Pedido de cancelar (resposta 3, palavra, IA ou pedido solto com intenção cancel) grava `status = reschedule_requested`, `reply_at = now`, `cancel_asked_at = now`.
- Pedido de remarcar grava o mesmo status e `cancel_asked_at = null`.
- Correção 2↔3 dentro das 2 h passa a valer: troca `cancel_asked_at`, liga a mensagem ao horário, notifica a dona ("Bia corrigiu a resposta: cancelar") e responde com o texto do novo pedido quando as respostas estão ligadas.
- Confirmar (1) zera `cancel_asked_at`.
- Onde aparece "Quer remarcar" para o status, com `cancel_asked_at` preenchido aparece "Quer cancelar": etiqueta da agenda, card, cartão do sinal, agenda do dia, Pendências, sino/notificações, conversa.
- Card do pedido de cancelar: texto "Pediu para cancelar." no lugar de "Pediu para remarcar e ainda não disse o dia."; ação principal **Cancelar**; os horários sugeridos continuam como segunda opção (oferecer outro horário).
- O 2º aviso, o lembrete e o auto-concluir continuam pulando o status (sem mudança).
- **Editar sem aviso, horário novo já na janela do 1º aviso (chamada minha):** o "não avisar" não impede uma mensagem, porque o lembrete sai em seguida. Nesse caso o aviso de remarcação sai como 1º aviso (o mesmo que o Remarcar já faz com `asFirstReminder`): uma mensagem só, dizendo "foi remarcado" e pedindo 1/2/3. Fora da janela, "não avisar" continua não mandando nada.

## Fora do escopo

Ligar respostas automáticas da Afrodite; mudar o texto do menu 1/2/3; status novo no banco.

## Para o executor

Testes que reproduzem cada causa (1, 2 e 3) antes da correção. Mudança de comportamento e refatoração em commits separados.
