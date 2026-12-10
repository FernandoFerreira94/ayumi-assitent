# Pacote como serviço no agendar

Decisões de 10/12/2026 para vender o pacote durante o agendamento. Detalhe técnico em [carteira.md](../modulos/carteira.md) e [agenda.md](../modulos/agenda.md); prancha aprovada em `/mnt/project-files/pacote-agendar/`.

1. **Opção A: o sinal libera as sessões.** Com sinal + restante, o pacote fica ativo assim que o sinal cai; o restante fica "a receber" no pacote, com link agendado, e o dono é avisado se não pagar. Esperar o valor todo travaria a cliente que já pagou parte.
2. **O padrão é pagar o pacote todo.** O Conferir abre em "tudo agora" (link se o payout for Mercado Pago e a cliente tiver WhatsApp, senão já recebido no Pix). Agendar um dia ou sinal + restante são escolhas conscientes.
3. **Só "Já recebi" grava como pago.** Mandar link, ou a chave Pix no WhatsApp, deixa o pacote aguardando/a receber até o dinheiro cair (webhook) ou o dono marcar recebido com a forma (Pix, Dinheiro ou Cartão).
4. **O desconto vale sobre o pacote.** Desconto digitado com pacote escolhido reduz o preço do pacote (`priceCents` da venda), não o serviço; 100% é recusado ("Desconto maior que o pacote"). Promoção e presente de aniversário ficam de fora.
5. **O link do pacote só existe com Mercado Pago.** Sem MP ativo (ou sem telefone) o botão de link não aparece, nem para o restante; o chip "Recebe pelo Mercado Pago" / "Recebe na sua chave Pix" aparece em toda tela que pede sinal ou pagamento por link.
