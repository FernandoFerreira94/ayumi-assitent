# Cancelar assinatura: pergunta, convite, proposta (desenho)

Status: aguarda aprovação do Fernando. Nada codado. Prancha: `prancha-cancelar-assinatura.html`. Base lida: `origin/main` 9a49f02d.

## O que e por quê
Pedido (26/12/2026): a oferta de 14 dias não pode aparecer logo de cara. Ao tocar em cancelar: confirmar segurando o botão; depois "temos uma proposta, quer ouvir ou continuar cancelando?"; quem ouve vê 14 dias grátis e 15% de desconto; quem não quer cancela direto.

**Metas:** oferta só para quem aceita ouvir; cancelar em um segurar e um toque.
**Fora:** segurar em outros cancelamentos do app; Pix do assinante (ainda não existe no código); mudança de preço.
**Não pode acontecer:** esconder a saída, cobrar valor diferente do mostrado, desconto que nunca acaba.

## Decidido pelo Fernando
Sequência das telas, segurar para confirmar, 14 dias grátis mais 15%, continuar segue direto. Desconto em **1 mensalidade só** (26/12); depois volta ao valor cheio.

## Proposto por mim (corrigir se quiser)
1. Proposta **uma vez por conta** (hoje é por assinatura). Quem já aceitou os 14 dias conta como usado.
2. Só no **plano mensal**. Anual segura e cancela.
3. Motivo e novidades por e-mail vêm **depois** de cancelado, opcionais. Hoje o motivo é obrigatório e trava o cancelamento.
4. Apps sem preço (regra das lojas). No iPhone a proposta cita só os 14 dias; o desconto é dado do mesmo jeito.
5. Desconto só sobre o plano, não sobre a Agenda automática. Subir de faixa espera a cobrança com desconto passar: até lá a assinatura está pausada e o MP recusa mudança de valor. Descer segue agendado para depois dela. Foi para o anual: o desconto acaba.

## Margem (uso máximo, só mensagens a R$ 0,045 e taxa do MP de 4,49%; sem infra)
| Plano | Mês com desconto | Média de 12 meses com a proposta |
|---|---|---|
| Individual | 42% | 48% |
| Empresa 2 a 3 | 47% | 52% |
| Empresa 4 a 6 | 38% | 44% |
| Empresa 7 a 10 | 37% | 43% |

As duas faixas maiores ficam abaixo de 40% só no mês do desconto.

## Caminhos considerados
- **A. Desconto gravado na assinatura e valor trocado no Mercado Pago (escolhido).** O cartão continua o mesmo e ninguém refaz cadastro. Exige um passo automático para voltar ao valor cheio.
- **B. Criar outra assinatura com desconto.** Pediria o cartão de novo a quem está saindo.
- **C. Cobrar cheio e devolver a diferença.** O valor cobrado não bate com o prometido e vira trabalho manual.

## Como funciona
- **Mercado Pago:** assinatura pausada não aceita mudança de valor ([documentação](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/subscription-management)). Ordem ao aceitar: baixar o valor, pausar, gravar. Se a pausa falhar, volta o valor e nada é concedido.
- **Banco: sem migration.** Com 1 mensalidade, o desconto usa o mecanismo que já existe para descer de plano: `amount_cents` recebe o valor com desconto e `pending_change` guarda a volta ao valor cheio, que vale a partir da próxima cobrança aprovada. `pending_change.offer.fullCents` marca que é a proposta. "Uma vez por conta" é conferido dentro da trava do estabelecimento, que todos os pedidos já usam.
- **Arredondamento:** para baixo no preço final (R$ 110,41).
- **Fim do desconto:** o aviso da cobrança aprovada sobe o valor no MP e depois grava (`settlePendingChange`). Se o aviso se perder, o `billing-sync` busca as cobranças em `/authorized_payments/search` e aplica igual. Repetir não faz mal.
- **Conserto:** se MP e banco divergirem no valor (queda no meio), o `billing-sync` corrige o MP pelo banco, relendo os dois com a trava do estabelecimento.
- **Estorno atrasado:** pagamento já registrado é aceito pelo valor que tinha na época (hoje seria ignorado após a troca de valor).
- **Subida e descida de plano:** comparam valor cheio com valor cheio; subir fica bloqueado, com aviso claro, até a cobrança com desconto.
- **Tela:** `CancelFlow` refeito com o `GlassHoldButton` que já existe. `cancelSubscriptionAction` deixa de exigir motivo; ação nova grava motivo e novidades depois.
- **Meu plano no site:** mostra o valor com desconto e o valor cheio, que volta na cobrança seguinte.
- **Biometria (plano em `claude/biometria-app`):** a confirmação fica em `cancel()`, no toque de "Continuar com o cancelamento" (ou no fim do segurar, para quem não tem proposta). Não pede para ouvir nem para aceitar. Quem entrar por último ajusta.

## Conferir antes de ligar
1. **Teste no Mercado Pago:** baixar valor, pausar, retomar e ver a data e o valor da cobrança seguinte. A documentação só manda conferir a data devolvida; essa prova já estava pendente para os 14 dias.
2. Assinatura pausada por **90 dias é cancelada** pelo MP. Hoje a pausa começa ao aceitar e vai até a próxima cobrança mais 14 dias: no anual pode passar disso. Tirar o anual da proposta resolve aqui; no mensal, não oferecer se passar de 85 dias. A cortesia do admin (até 90 dias somados ao que já está pago) tem o mesmo risco e fica como conserto à parte.
3. Defesa do consumidor: a saída fica à vista em todas as telas. O decreto do SAC de 2022 aparece como revogado em 2026; não li o novo, então isto não é parecer jurídico.
4. Hoje quem está com a cobrança recusada não vê o botão de cancelar. Fora deste pedido, mas merece conserto.

## Critério de pronto
Testes de cada caminho (aceitar, recusar, já usado, anual, falha do MP em cada passo, cobrança com desconto, estorno atrasado), telas em celular e desktop, e a prova do item 1 feita.

## Prova no Mercado Pago de teste (26/12/2026, noite)

Conta de teste confirmada (`test_user`), cartão de teste, sem dinheiro real.

- Assinatura `21c8352398304263af3b3c44fffe5671`: cobrada 39,90 (aprovada), baixada para 33,91, pausada, mudança pausada recusada com 400, retomada. Ficou `authorized` em 33,91, uma só cobrança, próxima em 26/01/2027.
- Assinatura `8decd051637b49348a7986d42d1bacf0`: início em 27/12 19:33, baixada para 33,91 e pausada antes de qualquer cobrança.
- Falta: depois de 27/12 19:33, rodar `retomar` na segunda, `ler` e ver se há uma cobrança só, de 33,91, e a seguinte um mês depois. Só então juntar.

## Onde parou (27/12/2026, noite): a pausa não dá os 7 dias

Mercado Pago de teste (conta `test_user`, sem dinheiro real):

- Assinatura `8decd051637b49348a7986d42d1bacf0`: início 27/12 19:33 (-04:00), baixada para 33,91 e pausada antes de cobrar; retomada às 20:45 (Brasília), depois da data. Resultado 20 min depois: `authorized`, 33,91, **0 cobranças**, próxima em 27/01/2027. O mês foi pulado: quem aceita ganha um mês, não 7 dias. Vale reler para descartar cobrança atrasada. A cortesia do admin usa a mesma pausa.
- `PUT` com `next_payment_date`, `auto_recurring.start_date` ou `auto_recurring.free_trial` numa assinatura existente: responde 200 e **ignora**.
- Assinatura com `start_date` a até 40 min cobra na hora; a 1 dia não cobra antes.
- Assinatura já paga (`21c8352398304263af3b3c44fffe5671`): baixar, pausar, mudança pausada recusada (400), retomar antes da data: sem cobrança extra.

Pedido do dono: **exatamente 7 dias grátis e 15% na próxima mensalidade**. Opções apresentadas, sem escolha ainda:

- **A (recomendada):** assinatura nova no MP com início 7 dias depois da próxima cobrança, a 33,91, trocando a atual quando autorizada (mesmo caminho do `replacesId` da mudança de plano); volta a 39,90 pelo `pending_change`. O cliente confirma o cartão de novo; nos apps de loja, pelo site.
- **B:** manter a data e cobrar menos, já embutindo os 7 dias (uns R$ 24,60). Sem cartão de novo, sem dias grátis.
- **C:** só os 15%.

Também aguarda resposta: desligar só a proposta enquanto ajusta (o cancelar continua). Desenho e plano novos pelas skills Superpowers.

## Decisão de 27/12/2026, 21h20 (vale sobre as opções acima)

Data de cobrança normal e **20% na próxima mensalidade** (39,90 → 31,92). Sem dias grátis, sem pausa; depois volta ao cheio. No iPhone a proposta não aparece.

- Documentação do MP: `PUT` de `transaction_amount` vale para cobrança gerada depois da mudança; a já gerada mantém o valor; pausada recusa ([Subscription management](https://www.mercadopago.com.br/developers/en/docs/subscriptions/subscription-management)). Por isso a proposta só aparece a mais de 24 h da cobrança.
- Banco: `0175` aceita cortesia de 0 dias (registro de uso único).
- Não provado: a cobrança seguinte sair em 31,92 e a volta a 39,90 no MP.
