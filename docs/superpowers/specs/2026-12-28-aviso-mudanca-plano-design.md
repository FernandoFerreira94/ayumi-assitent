# Aviso de mudança de plano ao entrar

**Pedido (28/12):** a cada mudança de plano, ao entrar no app, um diálogo diz qual é o plano novo e tudo o que ele oferece. Se a pessoa regrediu, mostra tudo o que perdeu.

## Como o plano muda hoje
- O admin troca em `/admin/uso` (`setAccountPlan`).
- Pagamento confirmado: ativação, subida de faixa e descida agendada (`syncAccountPlan`, três chamadas).
- A conta não troca sozinha de graça. Cancelar não muda o plano: já tem telas próprias (fora daqui).

## Abordagens
1. **Guardar o plano anterior na hora da troca (escolhida).** `tenants.plan_before` recebe o plano de antes; ao entrar, compara com o de agora. Junta trocas seguidas numa só e ida e volta não mostra nada. Custo: chamar uma função nos 4 pontos de troca.
2. Guardar o último plano visto, com valor inicial em todas as contas. Não depende dos pontos de troca, mas exige preencher as contas atuais e avisa por engano se o preenchimento errar.
3. Tabela de eventos. Histórico completo que ninguém pediu.

## Regras
- **Quem vê:** só a responsável (`billing.manage`). Não aparece em "só consulta" nem conta encerrada.
- **Quando:** ao abrir o app, depois de fechar outro alerta. Volta a cada abertura até tocar em "Entendi".
- **Chave do plano:** faixa da assinatura em dia ou atrasada (`individual`, `empresa_2_3`, ...); sem ela, `gratis:individual` ou `gratis:empresa`. Se a assinatura e `tenants.plan` discordam, vale `tenants.plan`.
- **Ganhou:** Individual para Empresa, faixa maior, ou primeira assinatura do mesmo tipo (mostra o plano inteiro).
- **Perdeu:** Empresa para Individual, ou faixa menor entre assinaturas.
- **Nada:** plano igual, mensal para anual, assinatura que acabou.
- **Texto verdadeiro:** mensagens do WhatsApp oficial só para conta com esse envio (`gupshup`). Quem tinha a Agenda automática e foi ao Empresa lê que ela saiu, porque hoje só existe no Individual.
- **Lojas:** sem preço, sem link de pagamento e sem citar Mercado Pago.
- Na perda: "Clientes, agenda e histórico continuam salvos."

## Fora
Push, e-mail ou WhatsApp sobre a troca; aviso à equipe; ligar ou desligar só o adicional.
