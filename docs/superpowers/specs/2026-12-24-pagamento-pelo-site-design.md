# Contratar e pagar sempre pela web: desenho

Aprovado pelo Fernando em 24/12/2026 (opção 1: página em `app.bubbly.app.br/assinar`, com a cara do site).

## Problema

- "Contratar" no site leva ao `/login`. Com a cobrança desligada, o `/entrar` descarta a escolha do plano e a pessoa cai no app.
- `startSubscriptionAction` não manda data de início: com a cobrança ligada, quem assinasse no teste seria cobrado na hora.
- "Meu plano" deixa trocar de plano dentro do app, inclusive nos aplicativos das lojas.

## O que muda

1. **Página `/assinar`**: plano, período, preço, data da primeira cobrança e botão para o cartão no Mercado Pago. Visitante cria conta ou entra e volta para ela, antes do primeiro acesso.
2. **Datas**: a primeira cobrança é no instante seguinte ao fim do teste (`tenants.trial_ends_at`). Contas atuais: 08/01/2027, 00:00 em São Paulo. Conta nova depois disso: 7 dias após o cadastro. Teste já vencido: na hora.
3. **Chave própria para o cadastro** (`BILLING_CHECKOUT_ENABLED`): abre pagamento, avisos do Mercado Pago e conferência sem ligar limites, "só consulta" nem avisos de fim de teste, que seguem em `BILLING_ENABLED`.
4. **Meu plano**: sai toda troca de plano (Individual/Empresa, mensal para anual, ajustar). Ficam plano, datas, cancelar e, só no navegador, o botão para `/assinar`. Trocar período ou faixa de quem já assina fica em `/assinar`.
5. **Fim do teste**: e-mail e faixa no navegador levam a `/assinar`.
6. **Empresa**: segue "Em breve" no site e para conta Individual. Conta que já é Empresa pode pagar a faixa que cabe na equipe.
7. **Pix de assinatura**: fora deste plano, segunda etapa.

## Dentro dos aplicativos

- iPhone e iPad: sem preço, sem convite e sem link (já feito no PR 512).
- Android: sem preço de compra, sem botão e sem link. Só o texto "Assine pelo nosso site."
- `/assinar` aberta dentro de um aplicativo mostra aviso neutro, e o servidor recusa iniciar pagamento.
- O link chega por e-mail, fora do aplicativo.

## Risco aberto

A documentação do Mercado Pago aceita `start_date` futura (até 2 anos) e diz que é quando as cobranças começam, mas não garante isso para assinatura pendente sem plano nem fala de cobrança de validação do cartão. Tarefa 1 confirma com conta de teste. Sem essa prova, a chave não liga antes de 08/01.
