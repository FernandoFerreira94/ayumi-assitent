# Agendamento online em Liquid Glass

**Pedido (25/12):** levar o módulo para o Liquid Glass, melhorar UX e UI, deixar fácil conectar Pix ou Mercado Pago e mostrar qual está em uso. Prancha aprovada inteira ("Aprovar tudo"): `/mnt/project-files/agendamento-online-liquid-glass/prancha-agendamento-online.html` (código em `fonte/`: `Novo.tsx`, `ao.css`).

## O que muda
- **Uma tela, sem a folha "Como funciona".** Quatro cartões; cada ajuste salva sozinho. Folha só para endereço, chave Pix, Mercado Pago, valor do sinal e serviços.
- **Seu link:** no ar ou desligado, endereço (sugerido pelo nome na 1ª vez), Ligar, Compartilhar, copiar, ver como cliente.
- **Como você recebe:** Mercado Pago e Meu Pix, com "Em uso" em verde e a ação de cada um (Conectar, Cadastrar, Usar, Reconectar). É a mesma escolha de Pagamentos (`deposit_mode`), vale para o app todo. A volta do Mercado Pago cai nesta tela.
- **Cobrar ao agendar:** Nada ou Sinal de X%, e "Cliente pode pagar tudo". Com "Eu aprovo", a cobrança é decidida ao aprovar.
- **Meu Pix no link (novo):** o cliente vê valor, "Copiar código Pix" e "Enviar comprovante". O horário fica guardado por 2 horas. A leitura do comprovante é a que já existe; com a IA desligada, a pessoa confirma no alerta.
- **Aprovar pedido:** dia em destaque, cobrança em um toque e por onde o dinheiro entra.

## Caminhos considerados
1. **Reusar a reserva do link (`public_hold_until`) e o comprovante (`deposit_proofs`) (escolhido).** Só acrescenta um meio de pagar. Uma coluna nova.
2. Criar cobrança `payments_online` para o Pix próprio. Mistura dinheiro que o sistema não confirma com o que o Mercado Pago confirma.
3. Marcar `services.deposit_required` em todos os serviços. Serviço novo nasceria sem sinal.

## Regras
- Meio do link: Mercado Pago em uso e ativo; senão Pix com chave reconhecida; senão nenhum. Quem aluga e recebe no próprio Pix: sempre a chave dele.
- Sinal geral sem meio de receber, com % zero ou preço zero: o cliente paga no atendimento (não bloqueia o serviço).
- Pix: guarda até 2 h, ou até 30 min antes do horário, o que vier primeiro; com menos de 1 h para o horário não oferece pagar.
- Venceu sem comprovante: o worker libera. Com comprovante esperando a pessoa, não libera. "Pedir a diferença" renova as 2 h.
- Pago por qualquer caminho (comprovante, à mão, Mercado Pago) tira a marca da reserva.
- Conta sem a chave do vidro: a tela de Ajustes e o Aprovar de hoje, iguais.
- Regras de sempre: nada de id ou nome de cliente na página pública; chave Pix mascarada na tela da pessoa.

## Risco
Reserva por Pix prende o horário por até 2 h sem pagamento. O limite atual (1 reserva aberta e 3 horários por cliente) continua valendo.
