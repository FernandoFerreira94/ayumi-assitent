# Pedido solto de remarcar/cancelar (sem lembrete em aberto) — desenho

_14/12/2026 · aprovado pelo usuário na thread "Evitar aviso de 24h errado após remarcar" (Opção B + alerta, opção 1)._

## Por quê
Caso real: agendado dia 10 para dia 14. Dia 12 a cliente escreveu pedindo para remarcar. Sem lembrete em aberto
(`reminder_sent_at` nulo), o `handleInbound` grava a mensagem e não faz mais nada (sem status, sem push). Dia 13 o
1º aviso saiu ("Pode me confirmar?") e a cliente ficou na dúvida. A profissional não viu a mensagem.

## Objetivo
1. Mensagem **solta** (sem lembrete em aberto) com pedido claro de **remarcar ou cancelar** vira pedido no horário:
   status `reschedule_requested` (o mesmo dos pedidos por lembrete). O 1º e o 2º aviso já não saem para esse status
   (`claimDue`/`claimNudges` filtram), sem mexer no código dos avisos.
2. A profissional recebe push e um **alerta em diálogo ao abrir o app** (padrão do `ProofHost`), difícil de ignorar.
3. O alerta **acompanha o status**: some sozinho quando a profissional remarca (SCHEDULE_RESET volta a
   `pending_confirmation`), cancela ou mantém o horário; enquanto o pedido estiver aberto, volta a cada abertura.

## Não-objetivos
- Não usa Haiku/IA (regra de palavras `parseIntent`, custo zero).
- Não responde nada à cliente (o sistema só informa; menu 1/2/3 só nos avisos).
- Não muda os pedidos que já chegam por lembrete (eles não entram no alerta novo).
- Plano Empresa (filtro por profissional) fica para a junção com `claude/empresa`.

## Anti-objetivos (falha mesmo funcionando)
- Segurar aviso por conversa normal ("obrigada", "ok", "vou sim", pergunta, texto longo).
- Mexer num horário quando a profissional já está conversando com a cliente.
- Escolher horário errado quando a cliente tem mais de um horário futuro.

## Regras da detecção (todas obrigatórias)
- Nenhum alvo encontrado pela lógica atual (`target` nulo e não `ambiguous`).
- Sem mídia; `looksLikeAnswer` (≤ 200 caracteres, ≤ 3 linhas); não é número sozinho (`isOptionReply`).
- `parseIntent(text)` = `reschedule` ou `cancel` ("confirm" nunca age).
- A dona não escreveu para a cliente (`messages.kind` phone/manual, saída) nas últimas `OWNER_QUIET_HOURS` (12 h).
- A cliente tem **exatamente um** horário futuro em `pending_confirmation`/`confirmed`, com `reminder_sent_at` nulo,
  `awaiting_owner = false`, `public_hold_until` nulo.
- Efeito: `status = reschedule_requested`, `reply_at = now`, mensagem ganha `intent` e `appointment_id`; update
  condicional (status ainda aberto e mesmo `starts_at`). Push com o título já existente (`pushTitle`: "Bia quer
  remarcar" / "Bia quer cancelar"). Vale também de madrugada (nada sai para a cliente).

## Alerta (diálogo ao abrir o app)
- Lista = horários `reschedule_requested`, futuros, com `reminder_sent_at` nulo **e** com mensagem de entrada com
  `intent` cancel/reschedule ligada a eles (garante a origem "solta"). Sem migration.
- Um por vez: título "Bia quer remarcar" ou "Bia quer cancelar"; linha "Gel · sáb, 14/12 às 10:00"; a mensagem dela
  entre aspas; nota "O aviso de confirmação não sai enquanto você não resolver."
- Botões: **Resolver em Pendências** (vai para `/pendencias`), **Ver conversa** (`/agenda?conversa=<cliente>`),
  **Manter o horário** (2º toque confirma; volta para `pending_confirmation`, `reply_at` nulo, o aviso sai normal),
  **Decidir depois** (some até fechar o app, `sessionStorage`).
- Recarrega ao abrir, ao voltar do segundo plano (no máx. a cada 2 min) e a cada troca de página: se a profissional
  remarcou/cancelou, o item sai da fila e o diálogo fecha.
- Visual igual ao `ProofHost` (mesmo diálogo, tokens e botões).

## Abordagens consideradas
- **Diálogo ao abrir o app (escolhida):** mais difícil de ignorar, reaproveita padrão existente.
- Faixa fixa no topo: fácil de ignorar por dias.
- Só card em Pendências + push: foi o que falhou no caso real.
