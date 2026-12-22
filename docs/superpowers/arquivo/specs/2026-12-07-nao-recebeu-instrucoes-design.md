# Instruções de pagamento: verificação e reenvio automáticos — design

Status: aprovado com ajuste (a reserva sai normalmente, sem a frase de promessa; a responsável é avisada por push; plano em `docs/superpowers/arquivo/plans/2026-12-07-instrucoes-pagamento-automaticas.md`). Substitui o desenho anterior ("Não recebeu as instruções?" com botão e página): o Fernando
decidiu tirar esse texto e fazer o sistema resolver sozinho, sem a cliente precisar verificar nada.

## Problema (confirmado no código)
A cliente recebe a 1ª mensagem ("falta só o sinal de R$ X") e a forma de pagar pode nunca chegar:

1. **Sem como pagar.** Em `messaging/booking-send.ts` (`deliverBooking`), com sinal pendente, sem link agendado, sem cobrança do Mercado Pago
   (desligado, sem conta ou `openCharge` falhou) e sem chave Pix válida, o texto sai com "Já te passo por aqui como fazer o pagamento"
   (`reminders/text.ts`) e **nenhum caminho envia a 2ª mensagem**. O link agendado (`payments/scheduled-link.ts`) já barra esse caso
   (`PAY_NO_WAY`); o envio ao agendar não.
2. **2ª mensagem (Pix copia e cola) falha em silêncio.** `booking_pix_failed` só vai para o log; não há nova tentativa.
3. **Mensagem não entrega** (`messages.delivery` = `failed`, ou presa em `pending`/`sent`) e ninguém olha depois.

## Regra nova
A cliente só recebe pedido de pagamento quando o sistema consegue entregar o "como pagar" junto. Se algo faltar, o sistema trata
sozinho; a cliente nunca é chamada para conferir, e o texto "Não recebeu as instruções?" não existe.

## Desenho

### 1. Prevenção no envio (`deliverBooking`)
- Sinal pendente e sem forma de pagar (`!payUrl && !pixKey` válido): a **reserva sai normalmente**, sem a frase de promessa (a cliente precisa saber da reserva). O horário fica `nopay` e a responsável recebe push uma vez ("Cadastre a chave Pix para eu cobrar o sinal de Maria"). Quando a chave for cadastrada, a rodada abaixo envia o como pagar sozinha.
- "Já te passo..." sai do texto de agendamento (`depositLines`) e de `depositDueLines`/`differenceText`: a promessa deixa de existir.

### 2. Reenvio da 2ª mensagem (código Pix)
- Falha ao enviar o código vira nova tentativa marcada (`pay_instructions_retry_at`), como já é feito com `booking_retry_at`.

### 3. Rodada do worker "instruções pendentes"
Procura horários com sinal em aberto cuja mensagem de pagamento não chegou, em três situações:
- **Pendente por falta de forma de pagar:** se agora há chave Pix (ou MP ativo), envia.
- **Código Pix sem entrega:** reenvia.
- **Mensagem com `delivery = failed`, ou presa em `pending`/`sent` além de 15 min:** reenvia uma vez (WhatsApp do estúdio instável).

Reaproveita `sendDepositLinkNow`/`claimSend` (trava de 60 s, SAIR, telefone, instância) e `nextSendable`/`isQuietHour` (nunca de madrugada).

### 4. Limites e desfecho
- Até 3 tentativas, 5 min entre elas (padrão do projeto: `LINK_RETRY_MS`); só enquanto o horário seguir em aberto e faltarem ≥ 2 h.
- Esgotou ou causa sem conserto automático (`WHATSAPP_OFFLINE`, número recusado, SAIR, sem telefone): **para** e avisa a responsável
  por push com causa e solução ("Reconecte o WhatsApp", "Número parece inválido: confirme com a cliente"), uma vez por horário e causa
  (tag `instrucoes-<horário>-<causa>`). O cartão do horário mostra o estado ("Instruções pendentes: sem chave Pix").
- Cliente nunca vê termo técnico nem recebe mensagem de erro.

### 5. Dados
Migration `0113` (renumerar se a main andar): em `appointments`, `pay_instructions_state` (`nopay|code|resend|failed`), `pay_instructions_retry_at`,
`pay_instructions_tries`, `pay_instructions_notified_at`. Sem tabela nova. Estado limpo (`null`) quando o link/código foi enviado.

## Decisões em aberto (valores propostos, a confirmar)
- Rodada: a cada minuto no worker existente (junto das de reenvio de agendamento), sem agendamento próprio.
- Tentativas: 3 × 5 min (herdado do projeto).

## Testes (para quem constrói)
Sem chave nem MP: nada sai, estado pendente, push uma vez; cadastrar chave: rodada envia e limpa; falha do código: reenvia e respeita limite;
`delivery=failed` e preso em `sent`: reenvia uma vez; madrugada: nada sai; SAIR/sem telefone: não tenta, avisa; textos sem "Já te passo".

## Fora do escopo
Pagamento agendado e cobrança do Mercado Pago (já tratam `PAY_NO_WAY`); página pública "como pagar"; comprovante.
