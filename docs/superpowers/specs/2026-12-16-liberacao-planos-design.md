# Liberação de planos · design

Status: primeira versão aprovada com um pedido (16/12): Pix ou cartão em todo contratar e aviso 5 dias antes de o Pix vencer. Esta versão inclui os dois e aguarda o OK. Base lida: `origin/main` em `dd973c9e` (PR 462 já juntado).
Prancha: `prancha-meu-plano-pacotes.html`, nesta mesma pasta.

## Por quê
Hoje o plano não controla nada. Quem entra de graça monta uma equipe inteira e a conta vira Empresa sozinha. O "Contratar" do site perde a escolha de quem cria conta nova, e a dona não vê em lugar nenhum qual é o plano dela.

## O que a auditoria achou
| # | Achado | Onde |
|---|---|---|
| 1 | A pergunta "só ou com equipe" não muda o plano, só liga o passo a passo da equipe | `onboarding/EntrySalon.tsx`, `salon/actions.ts` |
| 2 | Não há limite de profissionais; a 2ª ativa muda a conta para Empresa | `team/core.ts` (`assertSeatAvailable` vazio, `upgradePlanIfTeam`) |
| 3 | Ao assinar, conta logins em vez de profissionais ativas | `billing/actions.ts` (`teamEmails`) |
| 4 | Quem assina durante o teste não manda data de início ao Mercado Pago: é cobrado na hora | `startSubscriptionAction` sem `startAt` |
| 5 | O teste vale para qualquer plano | `billing/trial.ts`, migration 0145 |
| 6 | Excluir a conta e criar outra dá novo teste | `salon/delete-account.ts` |
| 7 | Pagamento confirmado não atualiza `tenants.plan`, que é o que Recursos, Equipe e Divulgação leem | `billing/apply.ts` |
| 8 | Subir de plano só altera o valor da próxima cobrança; no anual, isso pode levar um ano | `changePlanAction` |
| 9 | `/entrar` apaga o cookie do plano escolhido e manda a conta nova ao primeiro acesso | `app/entrar/route.ts` |
| 10 | Empresa está com `sellable: false`; Agenda automática está com `autoAgendaAvailable: true` sem existir no app | `billing/plans.json` |

## Regras do novo fluxo
1. **Entrada.** Toda conta nova começa no Individual. A pergunta da equipe sai.
2. **Vagas.** Conta a profissional ativa, não o login. Individual 1; Empresa 3, 6 ou 10, conforme a faixa. Com descida agendada, vale o menor dos dois limites. Quem já passou do limite não perde ninguém, só não adiciona.
3. **Enquanto a cobrança está desligada.** A dona muda entre Individual e Empresa de graça, com limite de 10 no Empresa. Cortesia segue essa mesma regra sempre.
4. **Com a cobrança ligada.** Empresa só por assinatura. O plano da conta muda quando o Mercado Pago confirma, nunca ao clicar.
5. **Teste de 14 dias.** Só Individual, sem Agenda automática, só na primeira contratação. Quem assina durante o teste paga a primeira vez no fim dele.
6. **Exceção proposta.** Contas criadas antes de 01/01/2027 mantêm o teste até 14/01 também no Empresa, porque o site prometeu isso a todos.
7. **Segunda vez.** O mesmo e-mail não ganha outro teste, mesmo se excluir a conta. Guardamos só um código irreversível do e-mail.
8. **Subir de plano ou de faixa.** Nova contratação que substitui a atual. O saldo já pago vira dias do novo plano: `dias = saldo × dias do novo período ÷ preço novo`, arredondado para baixo. No cartão, a primeira cobrança sai depois desses dias. No Pix, paga hoje e os dias somam ao período. Sem saldo, cobra na hora. Enquanto não pagar, nada muda. Esta regra troca a decisão de 07/12.
9. **Descer.** Vale na próxima cobrança, como hoje, e só se a equipe couber.
10. **Mensal para anual no mesmo plano.** Continua como hoje: começa no fim do período pago.

11. **Todo contratar passa pelo pagamento.** Assinar, subir de plano ou faixa, aumentar a equipe, renovar, reativar e o "Contratar" do site abrem a mesma escolha: Pix ou cartão. O plano só muda com o pagamento confirmado. Descer de plano não cobra nada na hora. Enquanto a cobrança está desligada (até 31/12), a troca é grátis e não abre pagamento.

## Pix
1. **Como funciona.** Pagamento por período (mês ou ano), sem renovação automática, com 5% de desconto sobre o preço do cartão. O desconto já existe em `plans.json` (`pixDiscountPercent`).
2. **Onde paga.** Na própria Bubbly, com QR e copia e cola. O código vale 24 horas e a tela percebe o pagamento sozinha.
3. **Nunca perde dias.** O novo período começa no fim do que a pessoa já tem: teste de 14 dias (só Individual), saldo da troca ou período atual ao renovar.
4. **Aviso de 5 dias.** Faltando 5 dias: e-mail e notificação no celular para a dona, uma vez por vencimento. No app, faixa no topo de todas as telas e aviso no sino, os dois com "Renovar", até o pagamento cair. Na data do vencimento sai um segundo e-mail e uma segunda notificação. A equipe não vê.
5. **Renovar.** O botão aparece a partir dos 5 dias. Quem quiser passa para o cartão, que só cobra no vencimento.
6. **Venceu.** Proposta: 3 dias de tolerância com tudo funcionando e a faixa "Seu plano venceu". Depois vale o que já existe: só consulta por 90 dias. Pagando, volta na hora.
7. **Cancelar.** Usa até o fim do período pago, sem avisos de renovação e sem tolerância.
8. **Cartão.** Continua renovando sozinho no Mercado Pago e não recebe esses avisos.

### Caminhos avaliados para o Pix
- **A. Pix avulso por período, dentro da Bubbly (escolhido).** Usa a mesma geração de Pix do sinal e a coluna `payment_method = 'pix'`, que já existe. Exige avisar e renovar, que é o que foi pedido.
- **B. Página de pagamento do Mercado Pago (Checkout Pro).** Menos tela nossa, mas a pessoa sai do app, e a documentação não garante mostrar só Pix.
- **C. Pix dentro da assinatura do Mercado Pago.** A documentação diz que o Pix deixa de ser aceito em assinaturas depois de 15/03/2027 e que não há Pix Automático nelas. Fonte: `mercadopago.com.br/developers/pt/docs/subscriptions/how-tos/payment-methods-by-country`, lida em 16/12/2026.

## Telas
- **Menu:** "Planos" vira "Pacotes" e vai para Gestão, depois de Serviços. O endereço `/planos` não muda. Em Conta entra "Meu plano", só para a dona.
- **Meu perfil:** um cartão no topo com plano, situação e "Ver planos". Só para a dona.
- **Meu plano:** é a tela `/ajustes/plano`, que passa a abrir também com a cobrança desligada. Variação A da prancha: lista curta, e o detalhe abre em folha.
- **Confirmar plano:** folha com Pix ou cartão, quanto paga hoje e até quando vale. Cartão segue para o Mercado Pago. Pix abre o QR na própria Bubbly.
- **Equipe:** adicionar ou reativar sem vaga abre a folha do Empresa ou da próxima faixa.
- **Site:** "Contratar" no Mensal pergunta se quer o anual e mostra a economia. Quem já está no Anual segue direto.

## Caminhos avaliados para a liberação
- **A. Limite único no servidor, ligado ao plano (escolhido).** Um ponto decide, e todas as telas obedecem. Exige manter `tenants.plan` em dia.
- **B. Só esconder botões.** Mais rápido, mas convite e reativação continuariam furando o limite.
- **C. Perguntar o plano no primeiro acesso.** Deixa tudo claro cedo, mas põe uma decisão de compra antes de a pessoa conhecer o app.

## Fora deste trabalho
- Parcelamento, boleto e Pix Automático.
- Agenda automática, pacotes de mensagens e profissional extra acima de 10.
- Ligar `BILLING_ENABLED`. Continua sendo um OK separado do Fernando.

## A confirmar no ambiente de teste do Mercado Pago
- A assinatura com data de início futura confirma o cartão sem cobrar antes. O código já usa essa data no mensal para anual, mas não achei evidência de teste real.
- O aviso de confirmação chega com a próxima cobrança na data de início.
- A aplicação "Bubbly Assinaturas" cria Pix pela API de Orders e manda o aviso `order` para `/api/billing/mercadopago`. O Fernando precisa marcar o evento de Orders no painel do Mercado Pago.
