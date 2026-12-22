# Design: Consumo de produtos no atendimento (Bubbly)

07/12/2026 · brainstorming (Superpowers) · estende `2026-12-04-produtos-vendas-design.md` (Parte 2, "conta").
Pedido do usuário (07/12 12h31): dar baixa no que foi usado, cobrar o que é do cliente no link, ter botão para registrar o pagamento, registrar tipo/quantidade/quem lançou e oferecer isso na finalização do agendamento; "estude, melhore, automatize".
Decisões do coordenador a partir do pedido: cobrança soma ao "restante" do mesmo link; baixa automática ao finalizar com ajuste manual; sem novas perguntas ao usuário, ele aprova o resultado.

## 1. Intenção e porquê

Hoje o catálogo e o estoque existem (Parte 1, migration 0092), mas o estoque só muda quando alguém lança à mão. Quem atende não vai abrir a página Produtos no meio do dia. O ganho está em **lançar o consumo onde a pessoa já está** (o horário, na hora de concluir) e em **fazer o app sugerir o que quase sempre se repete** (corte de barba usa o balm; progressiva usa 30 ml de produto). Cobrar o produto do cliente no mesmo link do restante evita segunda cobrança e esquecimento.

## 2. Metas, não-metas e anti-metas

**Metas**
- Lançar consumo num horário com dois tipos: **Cliente** (cobrado, entra na conta e no link) e **Salão** (uso interno, não cobra).
- Cada lançamento guarda produto, quantidade, tipo, horário, **quem lançou** e quando.
- **Receita do serviço** (opcional): cada serviço pode ter produtos padrão ("Barba usa Balm × 1, uso do salão"). Ao concluir, o app já traz isso marcado e a pessoa só confere.
- Concluir o atendimento com consumo em um passo só (folha "Concluir" ganha "Produtos usados").
- Produto cobrado do cliente soma ao **restante** do link (e ao "Fechar conta") e a baixa de estoque acontece quando o pagamento é confirmado.
- Botão **"Registrar pagamento"** (dinheiro, Pix próprio, cartão) no mesmo fluxo da conta; o pagamento via link confirma sozinho.
- Atalho de consumo também pela ficha do produto ("Registrar uso") e pelo extrato do estoque, mostrando quem lançou.

**Não-metas (agora)**
- Medida fracionada (ml, g): quantidade é inteira (1 pote, 1 dose); fracionar fica para depois com unidade no produto.
- Consumo automático por leitura de código de barras ou por sensor.
- Cobrar produto depois que a conta já foi paga e fechada (vira nova conta/venda).

**Anti-metas**
- Baixar o estoque duas vezes (concluir de novo, reabrir, link pago + concluir).
- Cobrar o cliente sem ele ver o produto na mensagem do link.
- Quebrar o sinal/restante em produção: horário sem produto cobrado continua com o link exatamente como hoje.
- Obrigar a preencher: concluir sem lançar nada continua um toque.

## 3. Restrições

- Estoque é a soma de `stock_moves`; correção grava outra linha com `reverses_id` (nunca edita). Dinheiro em centavos; mexer em estoque/saldo dentro de `lockTenant`.
- Numeração de migration: a main está em **0110**; conferir a próxima livre na hora (o plano da Parte 2 citava 0093, já ocupado em termos de fila). Idempotentes, sem apagar dados.
- Depende da **Parte 2 (conta)**: `tabs`, `tab_lines`, `payTab`. Produto "Cliente" só é cobrado depois que a conta existe. "Salão" (uso interno) não depende dela e pode sair antes.
- UX: fonte ≥ 16 px, ação em folha, toast no topo, máscara de dinheiro, números grandes (regras do app).
- Link do restante mantém a regra atual: só com Mercado Pago ativo; valor = serviço que falta + produtos cobrados.

## 4. Abordagens consideradas

| | Como | Trade-off | Decisão |
| --- | --- | --- | --- |
| **A. Consumo como linha do horário, receita por serviço** | Novo `appointment_products` (o que foi lançado no horário, tipo Cliente/Salão) + `service_products` (receita). Cliente vira `tab_line`; Salão vira `internal_use`. | Um modelo para cobrar e baixar; automatiza pela receita. Precisa da Parte 2. | **Escolhida (decisão do coordenador + minha recomendação).** |
| B. Só movimento de estoque com observação | Lançar `internal_use`/`sale` direto, sem ligar ao horário. | Rápido, mas não cobra no link nem mostra no horário. | Descartada: não cumpre "gerar valor no link". |
| C. Tudo manual na conta | Sem receita, sem lançamento na conclusão; só "Fechar conta". | Menos código. | Descartada: o pedido era automatizar. |

## 5. Como funciona

### 5.1 Lançamentos do horário (`appointment_products`)
Campos: horário, produto, quantidade (1–99), **tipo** (`client` | `salon`), **quem lançou** (usuário), quando, origem (`manual` | `recipe`), estado (`pending` → `charged`/`debited`, `cancelled`).
- **Salão:** ao confirmar a conclusão grava `stock_moves` `internal_use` (negativo), `reason` "Atendimento <cliente> · <serviço>", `created_by` quem lançou, vínculo com o horário. Idempotente por (horário, produto, origem).
- **Cliente:** vira `tab_line` do tipo produto na conta do horário (preço do produto, desconto opcional). A baixa `sale` acontece **quando o pagamento da conta fecha** (comportamento já definido na Parte 2), nunca antes.
- Remover antes de confirmar: apaga o lançamento. Remover depois de baixado: anulação (`reverses_id`), estoque volta.

### 5.2 Receita do serviço (`service_products`)
Em Serviços > editar serviço: "Produtos usados neste serviço" (produto, quantidade, **Salão** por padrão; marcar **Cliente** só se o serviço sempre vende o produto, ex.: "Barba + balm"). Ao abrir a folha de concluir, o app **pré-marca** a receita; quem concluir pode tirar, trocar a quantidade ou somar outro produto.
*Proposta:* se o produto pré-marcado estiver zerado/negativo, mostra o aviso de estoque mas **nunca bloqueia**.

### 5.3 Concluir o atendimento (ponto central)
Folha "Concluir" ganha a seção **Produtos usados**:
- linhas já marcadas pela receita (chips "Balm × 1 · Salão");
- "+ Adicionar produto" (busca + grade como no Vender); alternador **Cliente / Salão** em cada linha;
- resumo: "Cobrar da cliente: R$ 45,00 · Uso do salão: 2 itens";
- botão "Concluir": grava os lançamentos, baixa o Salão, joga o Cliente na conta e, se há restante com link, atualiza o valor.
Se o horário já tinha link de restante aberto com outro valor, o link é reaproveitado com valor novo (regra existente de `openBalanceCharge`: valor diferente cancela o aberto e abre outro) e a mensagem de WhatsApp lista as linhas ("Corte R$ 70 · Balm R$ 45 · Total R$ 115").

### 5.4 Cobrança e "Registrar pagamento"
- Link do restante: `balanceDue` passa a somar os produtos Cliente do horário; a página `/p/<token>` mostra as linhas.
- Botão **"Registrar pagamento"** no cartão concluído e em "Fechar conta": dinheiro, Pix próprio, cartão (maquininha própria). Confirma a conta e dispara a baixa dos produtos Cliente. Pagou pelo link: confirma sozinho (webhook), mesma baixa.
- Pago só o serviço e depois lançado produto: o produto cobra o que faltar; a conta não "reabre" sozinha, gera "falta R$ X" no cartão.

### 5.5 Outros pontos de entrada
- **Ficha do produto / extrato:** botão "Registrar uso" (já existe como movimento "Uso no salão"); a linha do extrato mostra **quem lançou** e o horário, se houver.
- **Painel (depois):** "Uso do mês por produto" e custo do consumo do Salão no lucro de cada serviço.

### 5.6 Permissões e avisos
- Qualquer pessoa que conclui pode lançar; só dono/gerente edita a receita do serviço.
- Estoque baixo continua como já planejado (push 1×/dia). Consumo não gera push próprio.

## 6. Decisões minhas (marcadas para você conferir)

- Quantidade inteira no v1; unidade fracionada fica como evolução.
- Salão baixa na conclusão; Cliente baixa só no pagamento (se a conta não for paga, o estoque não some).
- Receita é **sugestão**, nunca lança sozinha sem a pessoa tocar em Concluir.
- Lançar consumo em horário já concluído e pago é permitido: vira linha de uma nova conta, sem mexer no que foi pago.
- Cancelar/ reabrir horário concluído anula o Salão (estoque volta); Cliente já pago segue a regra de cancelar conta (fora do v1, estorno manual).

## 7. Entregas (ordem)

1. **Banco + regras**: `appointment_products`, `service_products`, vínculo `appointment_id` em `stock_moves`; regras puras (receita → pré-marcação, total cobrado, idempotência).
2. **Salão (uso interno) ao concluir**: folha "Concluir" com Produtos usados + baixa; extrato mostra quem lançou. Sai sem a Parte 2.
3. **Cliente na conta e no link** (depois da Parte 2): linha de produto, `balanceDue`, mensagem e página `/p/`.
4. **Receita do serviço** (tela em Serviços).
5. **Registrar pagamento** e relatórios (custo do consumo por serviço).

## 8. O que fica com quem constrói

Nomes de tabela/arquivo finais, layout exato (seguir a prancha `prancha-produtos-consumo.html`), textos no glossário, testes no padrão do repo, índices.

## 9. Pendências

- Parte 2 (conta) ainda não está na main: as entregas 3 e 5 esperam por ela.
- Número da migration: conferir na hora.
- Aprovação do usuário do desenho e da prancha.
