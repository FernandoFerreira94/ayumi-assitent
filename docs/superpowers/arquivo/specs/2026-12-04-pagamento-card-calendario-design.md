# Pagamento no card do calendário · design (aprovado 04/12/2026)

Prancha aprovada: `Projetos\bubbly\prancha-pagamento-calendario.html` (cópia em /mnt/project-files/calendario-pagamento/).

## Por quê
A dona quer bater o olho no card do agendamento, na grade do dia do Calendário/Painel (`AgendaDay`, `.ag-ev`), e saber se já pagou e quanto. Hoje o card mostra só o preço.

## O que muda (só o card da grade do dia)
- O `<i>{a.price}</i>` à direita do nome vira um selo conforme `a.payment.state` (PaymentView já chega na tela, sem consulta nova):
  - `advance`, `paid`, `on_service` → selo verde (`--ok`/`--ok-bg`) com ✓ + preço: "✓ R$ 80,00".
  - `deposit` → selo branco com borda verde clara: "R$ 30,00" (verde, negrito) + "de 120" (menor, cinza). Total curto: reais inteiros sem centavos ("120"), senão "120,50".
  - `unpaid`, `deposit_requested` → igual a hoje (preço simples).
- Card com 45 min ou mais: a linha `.sub` troca "05/12 · 1h…" por "**Sinal pago** · falta R$ 90,00" (sinal) ou "**Pago** · Pix" / "**Pago**" (pago tudo; forma só se houver). Card de 30 min: só o selo. Unpaid/sinal pedido: `.sub` igual a hoje. Com 90 min+ e pago, o telefone segue depois: "Pago · Pix · (12) 9…".
- `aria-label` do card ganha ", pago" ou ", sinal de R$ 30,00 pago, falta R$ 90,00".
- Card `tight` (<45 min): o selo cabe; o chip de confirmação já some o texto nesse caso.

## Não-objetivos
Mês/ano (pílulas), WeekGlance, a folha `AppointmentCard` (já mostra "Sinal R$ X · falta R$ Y"), banco/migration, sinal pedido.

## Abordagens
1. **Selo no lugar do preço + linha de baixo (escolhida)**: zero espaço novo, lê em 1 olhar.
2. Barra fina de progresso no pé do card: bonita, mas não diz o valor e some em card curto.
3. Selo extra além do preço: polui o card curto (nome + confirmado + preço + selo).
