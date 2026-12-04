# Design: Produtos, conta do atendimento e maquininha (Bubbly)

04/12/2026 · brainstorming com o usuário (Superpowers) · substitui o rascunho `plano-produtos-vendas.md`.
Base: main em #324/#326 (migration 0091 ocupada pelo PR #326) e branch `claude/empresa` (seg.1: `professionals`, comissão, 0073-0083).

## 1. Intenção e porquê

Dar ao estabelecimento (salão ou barbearia) mais gestão dentro do Bubbly e não ficar atrás do Minha Agenda, que já põe produto no agendamento e tem relatório de vendas (sem estoque). Não há uma dor de cliente específica: é ampliar o produto com algo que o nicho usa e que, feito do jeito Bubbly (tudo automático, avisos, pagamento integrado), vira diferencial.

Diferencial buscado: **um pagamento só** (maquininha Mercado Pago Point ou link no WhatsApp) para serviço + produto, e o Bubbly **separa sozinho** serviço, produto, taxa, comissão e lucro, baixa estoque e avisa todo mundo.

## 2. Metas, não-metas e anti-metas

**Metas**
- Catálogo de produtos com preço, custo e estoque por movimentos.
- **Conta** do atendimento ("Fechar conta"): serviços do horário + produtos, cobrada de uma vez.
- Cobrança por: maquininha Point (Mercado Pago, integrada), link no WhatsApp (`/p/<token>`, Pix/cartão), ou manual (dinheiro, outra maquininha, Pix próprio).
- Pagamento confirmado (webhook) → conta paga, divisão por linha, estoque baixado, recibo no WhatsApp, push ao responsável, Financeiro e Pagamentos atualizados.
- Taxa da maquininha configurada pelo estabelecimento e descontada no lucro.
- Comissão de produto separada da de serviço (Empresa) e opção de **quem paga a taxa** por profissional, dentro da lei.
- Venda de balcão (conta sem horário, cliente opcional).
- Começo pronto por tipo de estabelecimento (Barbearia/Salão): categorias e sugestões de produto.

**Não-metas (agora)**
- Stone, Cielo, PagBank (descartadas pelo usuário em 04/12).
- Nota fiscal (NFC-e), fornecedores, pedido de compra, código de barras, multiestoque.
- Venda direta digitada na maquininha sem passar pelo Bubbly (a API não confirma que chega; o caminho é sempre cobrar a partir do app).

**Anti-metas (falha mesmo se "funcionar")**
- Quebrar o sinal pelo Mercado Pago que está em produção.
- Duas passagens de cartão para um atendimento.
- Descontar taxa de cartão de comissão de funcionário CLT.
- Usuário perdido: toda opção de dinheiro tem explicação curta e exemplo com números ("Como funciona").
- Página para ação: tudo em folha/diálogo (regra do app).

## 3. Restrições

- Dinheiro em centavos; extrato `client_ledger` imutável (só INSERT; correção = anulação). Nunca coluna de saldo.
- Mexer em saldo/estoque dentro do `lockTenant`.
- Migrations novas a partir de **0092** (conferir a main antes de numerar); idempotentes, sem apagar dados.
- Comissão, `professionals` e vínculo existem **só na `claude/empresa`**; nada do Empresa vai para a main antes de validar local.
- Mercado Pago: mesma conta OAuth do estabelecimento (`payment_accounts`), API de **Orders** (`POST /v1/orders`), webhook tópico `order` já tratado em `features/payments/webhook.ts`.
- Point (docs MP, 04/12): `type: "point"`, `config.point.terminal_id`, `external_reference` ≤ 64, `transactions.payments.amount`; expiração PT30S–PT3H (padrão 15 min); `config.payment_method.default_type` = `credit_card|debit_card|voucher_card|qr`; parcelas só Point Pro 2/Pro 3 com `installments_cost`; cancelamento `created` síncrono, `at_terminal` com header `x-allow-cancelable-status` (202 + webhook); terminal em modo **PDV** (`PATCH /terminals/v1/setup`), **1 terminal por caixa**. Resposta **não traz taxa** nem líquido. Reembolso parcial: docs conflitam, confirmar na referência.
- Lei: Lei 13.352/2016 (salão-parceiro) exige contrato escrito com "percentual das retenções"; não fala de taxa de cartão. CLT: TST já mandou devolver taxa de cartão descontada de comissão (caso Ricardo Eletro) e exige acordo expresso para tirar encargos da base (RR-1066-25.2020, dez./2025). Leitura nossa, não parecer: confirmar com contador/advogado antes de liberar.
- UX: fonte ≥ 16 px, números importantes grandes e com cor, ícone com fundo cheio, toast no topo, loading/erro/sucesso visíveis, máscara de dinheiro em todo campo R$.

## 4. Abordagens consideradas

| | Como | Trade-off | Decisão |
| --- | --- | --- | --- |
| **A. Conta única** | Entidade nova "conta" com linhas (serviços do horário + produtos); a cobrança é da conta; o pagamento é repartido por linha. | Um toque na maquininha, recibo único, relatórios exatos. Mais trabalho; toca no "Receber o resto". | **Escolhida pelo usuário (04/12 10h10).** |
| B. Duas cobranças | Serviço e produtos cobrados separados. | Pouca mudança, mas duas passagens de cartão. | Descartada. |
| C. Produto como linha do agendamento | Produto vira item de `appointment_services`. | Rápido, mas quebra estoque, comissão própria e venda de balcão. | Descartada. |

Regra da A combinada: o **sinal continua como está** (cobrança `payments_online` por horário). A conta entra no **fechamento** e cobra o que falta do serviço + produtos. Migrar o sinal para a conta é trabalho futuro, com teste.

## 5. Decisões do usuário (como decididas)

1. Maquininha Point do Mercado Pago entra; Stone/Cielo fora.
2. Cliente paga na maquininha **ou** pelo WhatsApp, à escolha.
3. Bubbly separa serviço × produto, comissão × lucro, automaticamente.
4. **Quem paga a taxa do Mercado Pago:** padrão = estabelecimento; o dono pode repassar parte dentro da comissão, do jeito que quiser, **só onde a lei permite**, com instruções na tela.
5. Produtos personalizados para o nicho (barbearia e salão).
6. Abordagem A.

## 6. Como funciona (o que foi decidido + propostas marcadas)

### 6.1 Catálogo e estoque
- Produto: nome, categoria, tipo (**Revenda** / **Uso no salão** / os dois), preço, custo, estoque mínimo, ativo/arquivado. Foto depois.
- Estoque = soma de movimentos: Compra (com chave "lançar como despesa" na categoria Produtos, que já existe), Venda (automática no pagamento), Uso no salão, Perda, Contagem ("contei 7"), Devolução (cancelar venda). Nunca trava venda por estoque; negativo mostra aviso.
- *Proposta:* na primeira vez em /produtos, sugestões por tipo do estabelecimento (`tenants.segments`): barbearia (pomada, óleo e balm de barba, creme de barbear, pós-barba, shampoo, spray texturizador, colônia, bebidas/café) e salão (shampoo, máscara, óleo, finalizador, esmalte, kits). O usuário marca as que vende e põe preço.

### 6.2 Conta
- Abre por "Fechar conta" no cartão do horário (ou "Vender" na página/ficha, sem horário).
- Linhas: **serviço** (valor = o que falta do atendimento: preço − sinal − pacote − crédito, calculado por `appointmentPaidCents`) e **produto** (preço × qtde − desconto).
- Um horário tem no máximo uma conta aberta.
- Total grande em roxo; formas: **Maquininha**, **WhatsApp** (link), **Dinheiro**, **Outra maquininha/cartão**, **Pix próprio**, **Crédito do cliente**.

### 6.3 Pagamento e divisão (o ponto central)
- A cobrança vai com o **total**; o Bubbly sabe a composição porque criou a conta.
- Confirmado o pagamento, o Bubbly grava **uma linha de extrato por parte**: `payment` com `appointment_id` para cada serviço (assim `appointmentPaidCents`, baixa automática ao concluir, comissão do Empresa e Pagamentos seguem funcionando sem mudança) e `payment` com `sale/conta` para os produtos. `external_id` passa a ter sufixo por parte (`mp:<id>:a:<appointmentId>`, `mp:<id>:p`) para manter o UNIQUE.
- **Taxa:** configuração do estabelecimento (débito %, crédito à vista %, crédito parcelado %, Pix %; padrão vazio = 0). No pagamento, a taxa estimada fica gravada no pagamento da conta e é repartida entre as linhas proporcionalmente ao valor.
- Lucro do produto = preço − custo − comissão do produto − taxa da linha.

### 6.4 Maquininha Point
- Ajustes > Pagamentos > **Maquininha**: lista as Points da conta MP conectada, o dono escolhe qual usar e o Bubbly coloca em modo PDV (com explicação do que muda na maquininha).
- "Cobrar na maquininha": cria order `point` com `external_reference` = id do pagamento da conta; tela de espera ("Aproxime ou insira o cartão na maquininha") com Cancelar; webhook/consulta confirma; recusada mostra o motivo e oferece tentar de novo ou trocar a forma.
- *Proposta:* escolha crédito/débito/Pix na tela antes de mandar (vira `default_type`); parcelas só se a Point for Pro.

### 6.5 WhatsApp
- "Mandar link" reaproveita `/p/<token>` cobrando a conta (resumo por linha). Pago = mesmo fluxo da maquininha.
- Recibo "Recebi R$ X, obrigado" (liga/desliga em Ajustes > Mensagens) e push ao responsável "Lucas recebeu R$ 95 na maquininha".

### 6.6 Comissão e taxa (Empresa)
- `% de comissão de produto` por profissional, separado do de serviço.
- **Quem paga a taxa da maquininha** por profissional: "O estabelecimento" (padrão) | "Dividir com o profissional" → proporcional à comissão ou % fixo da taxa.
- Bloqueado para vínculo **funcionário (CLT)** com aviso curto do motivo; liberado para **parceiro** (aviso: precisa constar no contrato de parceria) e **aluguel**.
- "Como funciona" com exemplo: "Corte R$ 50, taxa 3% = R$ 1,50; comissão 40% = R$ 20,00 − R$ 0,60 = R$ 19,40". No fechamento do mês, a linha da taxa aparece separada.

### 6.7 Relatórios e avisos
- Financeiro: Ganhos dividido em Serviços · Produtos; card Produtos (vendido, custo, lucro bruto, mais vendidos).
- Pagamentos: origem "Conta" / "Maquininha" nos Movimentos.
- Push de estoque baixo 1×/dia (no bom-dia); card no Painel.


### 6.8 Decisões minhas (marcadas para você conferir)
- **Mais de uma forma na mesma conta: sim.** A conta tem vários pagamentos e mostra "falta R$ X" (ex.: R$ 40 de crédito do cliente + resto na maquininha). Divisão por linha e taxa valem por pagamento, proporcional ao valor de cada linha.
- **Conta junta os horários do dia de quem paga**; mãe e filha podem pagar juntas (ver 6.10).
- **Venda de balcão sem cliente:** `client_ledger.client_id` passa a aceitar vazio só quando a linha tem conta (CHECK). Sem "cliente fantasma".
- **Cancelar conta paga (v1):** anulação no extrato, estoque volta, comissão recalcula. Devolver o dinheiro no Mercado Pago pelo Bubbly só total, numa entrega depois (reembolso parcial do Point ainda sem confirmação). Até lá, estorno parcial é feito no app do MP e marcado à mão.
- **Uma cobrança por vez em cada maquininha:** se já houver cobrança na Point, a tela avisa "maquininha ocupada" e oferece cancelar a anterior.
- **Na main (sem Empresa):** quem tem acesso ao app fecha conta; o push vai para o dono.


### 6.9 Respostas do usuário (04/12 10h21)
- **Juros do parcelado:** o estabelecimento escolhe (dono ou gerente; também quem o dono permitir). **Padrão: o cliente paga os juros.**
- **Guia depois de conectar o Mercado Pago:** assim que a conexão termina, abre um segundo passo "Confira seus ajustes" com o que precisa de atenção: taxas da maquininha (débito, crédito, Pix), quem paga os juros do parcelado, maquininhas encontradas e nome de cada uma, chave Pix na conta MP, recibo no WhatsApp. Cada item com explicação curta e exemplo.
- **Permissões no Empresa (aprovado):** dono e gerente cobram qualquer horário; profissional cobra só os seus; aviso de recebido vai para o dono e para o profissional.
- **Mais de uma forma na mesma conta: aprovado.** O **crédito do cliente vem marcado por padrão** na cobrança (é direito do cliente) e aparece também no agendamento; quem cobra pode desmarcar.
- **Cancelar conta paga:** fica para depois, como recomendado.
- **Várias maquininhas:** o estabelecimento pode ter 2 ou 3 Points na mesma conta MP. Cada uma ganha nome ("Balcão", "Cadeira 2"); dá para definir a maquininha padrão de cada profissional; na cobrança, escolhe qual. Uma maquininha mostra uma cobrança por vez: se outra pessoa mandar cobrança para a mesma Point ao mesmo tempo, aparece "Point Balcão está cobrando R$ 95 da Ana" com a opção de usar outra ou cancelar a anterior. O Mercado Pago exige um "caixa" por Point no modo PDV; o Bubbly cria e liga isso sozinho.
- **Segurança da maquininha (requisito):** o dinheiro cai direto na conta MP do estabelecimento (o Bubbly nunca toca no dinheiro); acesso só pela conexão OAuth já existente (token cifrado); o Bubbly só cria cobranças e lê o resultado; pagamento só vale depois de lido na API do MP (mesma regra do sinal: desta cobrança, desta conta, aprovado, BRL, valor exato); chave de idempotência em criar/cancelar; registro de quem cobrou, quando e em qual Point; só dono/gerente adiciona, renomeia ou remove maquininha.


### 6.10 Conta conjunta (mãe e filha) — aprovado 04/12 10h29
- Na folha "Fechar conta", botão **"+ Juntar com outra pessoa"**: lista os horários de hoje ainda sem pagamento; tocar em um junta as linhas dele na mesma conta, agrupadas pelo nome ("Ana · Corte R$ 50" / "Bia · Escova R$ 60").
- Um pagamento só (maquininha, link ou manual) para o total. Quem paga = a primeira cliente (recebe o recibo e o link).
- Por dentro: cada horário recebe o próprio `payment` no extrato com o `client_id` dele (assim histórico, comissão e baixa ao concluir de cada um continuam certos); produtos ficam na cliente que paga. Crédito marcado por padrão é o de quem paga.
- Tirar alguém da conta antes de cobrar: "Separar". Sem limite técnico; na tela, até 4 pessoas.
- Venda de balcão sem cliente: confirmada, sem cadastro ("Venda no balcão").

## 7. Entregas (ordem proposta)

1. **Catálogo + estoque** (página /produtos, sugestões por tipo). Main.
2. **Conta + pagamento manual** (Fechar conta, Vender, divisão por linha, taxa configurada, Financeiro/Pagamentos). Main.
3. **Link no WhatsApp da conta** (`/p/` com conta, recibo, push). Main.
4. **Maquininha Point** (Ajustes > Maquininha, cobrar, espera, webhook). Main; precisa de uma Point real para testar.
5. **Comissão de produto + quem paga a taxa** — na `claude/empresa` (depende de `professionals`).
6. Estoque baixo no Painel/push, relatórios extras.

## 8. O que fica com quem constrói

Nomes de tabela/arquivo, layout exato das folhas (seguir prancha a fazer no PC), textos finais dentro do glossário, testes (unit/db/e2e no padrão do repo), índices.

## 9. Pendências conhecidas

- Prancha HTML no PC (Fechar conta com Maquininha, espera, pago, Ajustes > Maquininha, comissão/taxa) antes de construir UI.
- Confirmar reembolso parcial do Point e se existe Point para testes.
- Confirmação jurídica da regra de taxa × comissão.
