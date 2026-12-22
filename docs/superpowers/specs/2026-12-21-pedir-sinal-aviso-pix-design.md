# Pedir sinal depois de agendar + aviso de chave Pix — design curto

Data: 21/12/2026 · Pedido do Fernando na thread "Pedir sinal e aviso de Pix cadastrado".

## Intenção
Hoje o sinal só pode ser pedido na hora de agendar (`BookingSteps`/`PaymentFields`). Se não foi pedido, o card da Pendência não oferece como pedir depois. O dono quer:
1. Pedir o sinal a qualquer momento, a partir do card (Mensagens ao cliente).
2. Em toda ação que manda cobrança com Pix (Pedir sinal, Cobrar sinal, Receber o resto), uma linha pequena embaixo dizendo se a chave Pix do estabelecimento está cadastrada.

Por quê: garantir o sinal de quem marcou sem pagar e nunca mandar cobrança sem chave por engano.

## Objetivos
- Item "Pedir sinal" em `ClientMessagesSheet` quando o agendamento não tem sinal pedido (`depositRequestedCents` vazio/0) e nada foi pago.
- Valor sugerido = `tenants.depositPct` × preço (padrão 30%), editável antes de enviar (máscara de moeda BR, mínimo > 0, máximo = preço).
- Enviar reaproveita o fluxo existente de cobrança de sinal: grava `depositRequestedCents` no agendamento e manda pelo WhatsApp (Evolution) com link do Mercado Pago (`depositMode === "mercadopago" && mpEnabled()`) ou com a chave Pix (copia e cola de `pay-instructions.ts`). Depois de enviado, o card passa a se comportar como "sinal pedido" (aparece "Cobrar sinal", `OnlineDepositStatus`).
- Linha pequena (text-xs, muted) embaixo de "Pedir sinal", "Cobrar sinal" e "Receber o resto": "Chave Pix cadastrada" ou "Sem chave Pix cadastrada · Cadastrar" (atalho para Pagamentos, onde fica `WalletSettingsForm`). Uma fonte da verdade: helper único `hasPixKey(tenant)` = `pixKey?.trim()` não vazio.
- Sem chave Pix e sem Mercado Pago ativo: "Pedir sinal" desabilitado, com a linha de aviso; o servidor também recusa com `PAY_NO_WAY` (já existe).

## Não-objetivos
- Chave Pix por profissional (continua uma por estabelecimento).
- Mudar o fluxo de sinal na hora de agendar.
- Cloud API da Meta.

## Anti-objetivos
- Enviar cobrança sem chave e sem link.
- Duplicar a lógica de envio do sinal (tem que usar o caminho de `scheduled-link.ts`/`appointment-messages.ts`).
- Mostrar "Pedir sinal" quando já existe sinal pedido ou pago.

## Abordagens
1. **Item novo em Mensagens ao cliente, reaproveitando o envio existente (escolhida).** Fica junto das outras mensagens ao cliente, menor diff, mesma regra de envio e de erro.
2. Botão "Pedir sinal" na linha "A pagar" do card. Mais visível, mas mistura ação de mensagem com o registro de pagamento e duplica caminho de envio.
3. Permitir pedir sinal só pelo Editar do agendamento. Reaproveita `PaymentFields`, mas esconde a ação e não manda nada ao cliente sozinho.

Escolha: 1 (recomendação aceita; o Fernando deixa o caminho comigo).

## Para o construtor decidir
- Nome exato da server action e onde ela vive (preferir estender a ação de sinal existente).
- Se "Receber o resto" fica no `PaymentSheet` em vez de no sheet de mensagens, a linha do Pix vai onde esse botão estiver.
- Testes: unidade para o valor sugerido e para `hasPixKey`; e2e/teste de componente para habilitado/desabilitado e para o texto da linha.
