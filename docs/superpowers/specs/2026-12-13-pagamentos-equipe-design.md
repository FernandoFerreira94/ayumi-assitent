# Pagamentos da equipe (plano Empresa): desenho

Data: 13/12/2026 · Base: branch `claude/empresa` (com o PR #433, merge da main até 0135) · Prancha aprovada: `Projetos\bubbly-auditoria\pagamentos-equipe\prancha-pagamentos-equipe.html`

## Intenção
A página Pagamentos do Empresa separa o **Salão** (o que entra dos clientes) da **Equipe** (o que o salão paga a cada profissional). O sistema sabe como cada profissional trabalha, para que o dinheiro do cliente caia na conta certa e a conta feche sem erro. No dia de pagar, a dona vê o total, o histórico e a chave Pix, e copia um Pix copia e cola com o valor já preenchido. É uma parte crítica: a conta não pode errar.

## Decisões do usuário (13/12)
- D1. O dinheiro do cliente vai para onde o vínculo manda. **Funcionária** e **parceira** recebem pela conta do salão (Pix ou Mercado Pago da dona). **Aluguel**: o dinheiro vai para o Pix da própria profissional, o valor é privado (o salão vê a agenda e o aluguel) e o salão só cobra o aluguel.
- D2. O período de pagamento é **por profissional**. Sem escolha, vale o padrão do salão.
- D3. A prancha foi aprovada, junto com as três decisões abaixo.

## Decisões minhas aprovadas com a prancha
- C1. Quem aluga recebe pelo próprio Pix, usando a chave de "Como recebe" quando o método é Pix. O Mercado Pago por profissional fica fora.
- C2. O fechamento sai da Gestão e vai para Pagamentos > Equipe. A Gestão continua mostrando "A pagar à equipe", com um atalho.
- C3. O "link" é o Pix copia e cola com o QR, gerado dentro do app (`wallet/pix-brcode.pixCopyPaste`). Não existe página pública com a chave da profissional.

## Achado que esta entrega corrige
Hoje existem duas contas diferentes para o aluguel. A Gestão (`team/commission.ts`) faz parte − aluguel quando `payout_to = salon`, enquanto o fechamento (`payroll/compute.owedCents`) faz −aluguel e ignora o dinheiro do cliente que o salão recebeu por ela. As duas passam a usar uma regra só: **o que o salão segurou dela − aluguel + ajuste**.

## Regras (o builder segue exatamente)
- R1. Cada lançamento de pagamento grava quem recebeu: `client_ledger.payee` = `salon` | `professional`, com padrão `salon`. O valor `professional` só é aceito em atendimento de quem tem vínculo `rent`. O estorno copia o `payee` do lançamento que ele anula. Crédito do cliente e sessão de pacote ficam sempre `salon`, porque o dinheiro está com o salão.
- R2. Quem recebe o sinal ou o link de um atendimento (`receiverOf`): profissional com vínculo `rent` e chave Pix em "Como recebe" recebe no Pix dela (sempre chave, nunca Mercado Pago). Qualquer outro caso, incluindo quem aluga mas não tem chave, recebe pelo salão, do jeito de hoje. O comprovante lido pela IA confere o destinatário com quem recebe aquele atendimento.
- R3. Pagamento lançado à mão e o "Recebido ao concluir" em atendimento de quem aluga ficam `professional` por padrão. Na folha de pagamento desse atendimento aparece "Recebido por: <nome> | Salão".
- R4. A linha de quem aluga fica assim: `held` (soma líquida dos lançamentos `salon` dos atendimentos dela que entram na base, com a mesma base do recebido de hoje: concluído pelo pago, falta pelo retido) − aluguel + ajuste. Se der positivo, o salão paga. Se der negativo, ela paga o salão. Funcionária e parceira continuam iguais.
- R5. `payout_to` vem do vínculo (`rent` → `professional`, os outros → `salon`). A migration acerta os registros que já existem, e `NEEDS_MERCADO_PAGO` deixa de existir para o aluguel.
- R6. O Movimentos do salão (aba Salão) não lista nem soma lançamentos `professional`.
- R7. Período por profissional: `professionals.payroll_period` (null = padrão do salão). A âncora é a do salão. O próximo período de uma profissional começa no dia seguinte ao maior `period_end` entre os fechamentos dela e os fechamentos antigos do salão inteiro (`professional_id` null). Assim não sobra buraco nem acontece sobreposição.
- R8. Cada fechamento novo é de **uma** profissional (`payroll_closings.professional_id`). Os antigos ficam como estão. Um fechamento pago não muda mais, e correção vira ajuste no próximo fechamento dela.
- R9. Pagar: só a dona (`payroll.manage`). O código Pix do pagamento vem do servidor, com a chave de "Como recebe" e o total da linha. Ele só existe quando a linha é `pay` e o método é Pix. O aluguel (linha `receive`) mostra à profissional (`payroll.own`) o Pix do salão (`tenants.pixKey`) com o valor.
- R10. A gerente não vê a aba Equipe nem nenhum valor. A profissional não abre `/pagamentos`: ela vê o que é dela em Meus números.

## Fora do escopo
Mercado Pago por profissional, pagamento automático (o MP não paga terceiros), histórico de vínculo, esconder o preço do atendimento de quem aluga na agenda da dona, e o Financeiro (a thread do Financeiro deve contar só o aluguel como receita do salão quando o vínculo é aluguel).

## Abordagens consideradas
- A (escolhida): gravar quem recebeu em cada lançamento. A conta fica certa mesmo quando a profissional troca de chave ou de vínculo no meio do período.
- B: deduzir quem recebeu pelo vínculo atual. É mais simples, mas erra quando um sinal caiu no salão antes de ela cadastrar a chave.
- C: proibir sinal para quem aluga sem chave. Isso tira uma função e não resolve o pagamento lançado à mão.
