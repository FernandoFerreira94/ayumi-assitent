# Excluir a conta com plano ativo

**Por quê:** hoje a exclusão apaga a linha da assinatura sem cancelar no Mercado Pago. O id some e o cartão continua sendo cobrado. A pessoa também não é avisada de que perde os dias pagos.

## O que a pessoa vê

Em Meu perfil > Excluir minha conta (e em "Apagar meus dados agora"), havendo plano, a folha mostra antes do campo EXCLUIR:

- "A cobrança automática é cancelada junto." (se ainda renova)
- "Você perde os dias já pagos, até dd/mm. Não há reembolso." ou, até 7 dias do primeiro pagamento, "O pagamento tem até 7 dias: devolvemos o valor inteiro."
- link "Prefiro só cancelar o plano" (só em Meu perfil, se ainda renova), que leva a `/ajustes/plano`.

Sem preço e sem citar o Mercado Pago: vale nos apps das lojas. Sem plano, a folha fica como hoje.

## Regras

- O sistema cancela; ninguém precisa cancelar antes. **Falha do Mercado Pago nunca impede a exclusão (LGPD).**
- Arrependimento (CDC, art. 49): conta do primeiro pagamento de cada assinatura, dia do pagamento + 7 (dias de Brasília, último dia incluso). Dentro dele, devolve tudo o que foi pago. Pacote de mensagens: mesma regra, por compra.
- Cobrança feita depois da exclusão é devolvida inteira.
- O servidor só exclui conta com plano se a tela disser que mostrou o aviso (`DELETE_PLAN_ACTIVE`).
- Link de pagamento pendente e troca para anual pendente também são cancelados.

## Abordagens

1. **Fila gravada na mesma transação da exclusão (escolhida):** a pendência entra em `billing_exit_tasks` junto com o apagar; roda na hora e o worker repete a cada 15 min. Custa uma tabela.
2. Cancelar no MP antes e só então apagar: sem tabela, mas o MP fora do ar bloqueia a exclusão, ou o id se perde.
3. Exigir que a pessoa cancele antes: mais simples, mas trava a exclusão e fere a LGPD.

## Dados

`billing_exit_tasks` guarda só ids do Mercado Pago e datas, sem `tenant_id` nem dado pessoal. RLS sem policy: só o dono do banco. A linha concluída fica como prova do cancelamento e da devolução.

## Fora

- Arrependimento ao só cancelar (sem excluir): segue pelo suporte.
- Pacote com pagamento aberto (link de até 23 h) pago depois da exclusão: segue pelo suporte.
- Sinal dos clientes finais: cai na conta do próprio estabelecimento.
