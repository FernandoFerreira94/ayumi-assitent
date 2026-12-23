# Agente que trata os chamados do suporte

**Pedido (23/12):** todo chamado criado fica salvo e um agente tenta tratá-lo na hora. Resolveu: responde ao cliente e encerra. Não achou nada errado ou não conseguiu: avisa o Fernando. Opção B aprovada na thread em 23/12 (investiga e faz só consertos seguros), começando com a aprovação dele em cada resposta.

**Por quê:** hoje o chamado nasce e espera o Fernando investigar do zero. O cliente espera e ele repete as mesmas conferências.

## Objetivos
- Em até 3 minutos, todo chamado novo tem no Admin: o que foi conferido, a causa provável e uma resposta pronta.
- O Fernando resolve o caso comum com um toque.
- Fica registrado o que o agente viu, propôs e gastou, e o que o Fernando decidiu.

**Fora do escopo:** resposta sem aprovação (entrega 2); mexer em código (opção C); trocar o e-mail da conta (desenho próprio); ler o Sentry ou os logs do servidor; investigar chamado antigo.

**Seria um fracasso se:** algo saísse para o cliente sem o toque do Fernando; o agente afirmasse uma causa que os dados não mostram; um salão visse dado de outro; uma profissional recebesse dado de cobrança da dona; o chamado sumisse porque a IA falhou.

## Abordagens
1. **O código confere tudo e a IA só interpreta (escolhida).** Uma lista fixa de conferências roda no banco, sem IA. Uma chamada ao modelo lê o chamado e os resultados e propõe causa, conserto e resposta. Barato, igual toda vez e fácil de testar. Só enxerga o que está na lista.
2. **A IA escolhe o que investigar, passo a passo.** Mais flexível, porém mais cara, mais lenta e menos previsível. Só vale se a prova mostrar que a lista não basta.
3. **Regras sem IA.** Custo zero, mas não entende o texto do cliente nem escreve a resposta.

## Como funciona
1. **Nasce o chamado** (WhatsApp ou app). O aviso atual ao Fernando continua saindo na hora: se o agente cair, nada muda.
2. **O worker pega** (fila nova, a cada minuto) os chamados sem investigação. Conversa antiga importada e chamado anterior à ativação ficam de fora.
3. **Confere** a lista abaixo, só do salão daquele chamado.
4. **A IA lê** o chamado, os resultados e, se precisar, até 2 fichas do guia, e devolve um resultado estruturado.
5. **O Admin mostra** a sugestão e o Fernando recebe "Chamado #1042: sugestão pronta".
6. **Ele decide:** Aprovar, Editar e enviar, ou Descartar.
7. **O cliente recebe** a resposta com "Deu certo por aí?" e o chamado fica Esperando você.
8. **Fim:** "deu certo" encerra. Qualquer outra resposta volta o chamado para Aberto e roda mais uma investigação. Sem resposta em 7 dias, encerra sozinho, como hoje.
   - Respostas curtas e claras ("deu certo", "funcionou", "sim") são reconhecidas pelo código, para valer também com a IA calada ou desligada. As demais seguem o caminho de hoje. "Sim, mas…" não encerra.
   - No app, o chamado nessa espera mostra os botões "Deu certo" e "Ainda preciso de ajuda".

## O que é conferido (sem IA)

| Conferência | O que responde |
| --- | --- |
| WhatsApp do salão | conectado de verdade agora, desconectado, ou nunca conectado |
| Lembretes | 1º e 2º aviso ligados, e com quantas horas |
| Mensagens das últimas 48 h | quantas saíram, chegaram ao celular e falharam na entrega |
| Envios que falharam | quantos, de que tipo (confirmação, 1º ou 2º aviso) e por quê: WhatsApp desconectado, número recusado, instabilidade, sem saldo |
| Conta | teste, ativa, atrasada, cancelada, só consulta ou encerrada |
| Google Agenda | conectada, última leitura, pedindo para reconectar |
| Outros salões | quantos tiveram falha de envio nas últimas 24 h |

- **Falhas passam a ser gravadas.** Hoje a confirmação ou o lembrete que não sai só aparece no log do servidor, e a investigação diria "tudo normal" num salão com problema. Esta entrega grava cada falha de envio (salão, horário, tipo, motivo e hora, sem telefone nem texto). Vale a partir da publicação: antes disso, a conferência diz "sem registro", nunca "sem falha". Gravar a falha nunca atrapalha o envio.
- Só contagens, datas e situações. Nunca nome, telefone ou texto das clientes do salão.
- Conferência que falha volta como "não consegui conferir", nunca como "está tudo certo".
- Situação da conta só entra se quem abriu é comprovadamente a dona: o login dela no app, ou o telefone do login dela no WhatsApp. O telefone comercial não basta, porque pode ser o da recepção. Na dúvida, a conferência não roda.
- Chamado sem salão: nenhuma conferência de conta. A IA trabalha só com o texto e o guia.

## O que a IA devolve
`resultado`, `causa` (até 300 caracteres), `resposta` (até 900) e `conserto` (um da lista, ou nenhum).

| Resultado | Quando | O que o Fernando vê |
| --- | --- | --- |
| `resolvido` | achou a causa e há conserto ou orientação | causa, conserto e resposta pronta |
| `falta_dado` | precisa de uma informação do cliente | uma pergunta pronta |
| `nada_errado` | as conferências estão normais | o que foi conferido e uma resposta sugerida |
| `defeito` | parece erro do app | causa provável, quantos salões, resposta que não promete prazo |
| `so_equipe` | assunto só dele | o que foi conferido, sem resposta sugerida |

`so_equipe` vale para dinheiro, cancelamento, reembolso, exclusão, reclamação e pedido de pessoa. Basta **um** dos dois apontar: o motivo gravado no chamado, ou a leitura da IA sobre a conversa inteira (chamado aberto pelo app não tem motivo, e um assunto de dinheiro pode entrar num chamado antigo de outro motivo). Aí o código joga fora a resposta e o conserto que a IA tiver sugerido. `defeito` com falha em 3 ou mais salões ganha destaque.

## Consertos permitidos (lista fechada)
1. **Mandar de novo a confirmação de horário que falhou.** Só as que têm falha gravada por desconexão, instabilidade ou saldo (número recusado não), de horário futuro ainda marcado, sem confirmação nem lembrete enviado, com a mensagem de agendamento ligada e o WhatsApp do salão conectado. No máximo 10. O código marca a nova tentativa (`booking_retry_at`) e o worker envia pelo caminho que já existe, que respeita quem mandou PARAR. Lembrete não entra: ele já tenta de novo sozinho.
2. **Mandar o link de criar senha nova** para o e-mail da dona. Só se quem abriu é comprovadamente a dona.

Os links de conectar o WhatsApp e de instalar o app entram no texto da resposta, montados pelo código. O modelo escolhe só o nome do conserto. Salão, horários e destino vêm do código. As condições são conferidas de novo no momento da aprovação. O conserto roda antes da resposta: se não puder ser feito, nada é enviado e o Admin mostra o motivo. No reenvio, "feito" quer dizer posto na fila, então a resposta ao cliente diz que as mensagens estão saindo de novo, não que chegaram.

## No Admin
No topo da folha do chamado, um cartão "Sugestão da Bubbly": causa, lista do que foi conferido, conserto proposto e a resposta em um campo editável. Botões: **Aprovar e enviar** e **Descartar**. Editar o texto troca o botão para "Enviar com a minha edição".
- Enquanto investiga: "A Bubbly está investigando…". Falhou: "Não consegui investigar" e o formulário de sempre.
- Os três envios manuais continuam. Usar um deles descarta a sugestão pendente.
- Cliente escreveu depois da investigação: a sugestão fica vencida e não pode ser aprovada; roda outra.
- Um interruptor "Agente dos chamados" ao lado do que liga a IA de suporte. Nasce **desligado**.
- Resumo da manhã: "N sugestões esperando você".

## Limites e gasto
- No máximo 3 chamadas ao modelo por investigação, 3 investigações por chamado e 100 por dia no total. Passou, o chamado segue como hoje, com o aviso.
- Modelo: o mesmo da IA de suporte (Haiku 5.5). Estimativa: menos de US$ 0,01 por chamado, com teto perto de US$ 0,02. O custo real de cada uma é gravado.
- Uma falha temporária tenta de novo uma vez.

## Segurança
- O texto do chamado é dado, não ordem. O modelo não recebe ferramenta que escreve nem escolhe salão.
- Nada sai sem um admin logado. Cada decisão vai para o registro de auditoria.
- Dois toques em Aprovar enviam uma vez só: a decisão e a mensagem na fila são gravadas juntas, com a linha travada.
- Logs levam só o número do chamado, o resultado e o custo.

## Dados (migration nova, próxima livre na hora: hoje 0162, conferir os PRs abertos)
- `support_ticket_runs`: chamado (cascade), gatilho (`opened`, `reply`, `reopened`), situação (`pending`, `running`, `done`, `failed`, `skipped`), resultado, causa, conferências (jsonb), conserto, resposta sugerida, resposta enviada, decisão (`waiting`, `approved`, `edited`, `rejected`, `superseded`), quem e quando, tokens, custo, latência e versão do prompt. No máximo uma pendente ou em execução por chamado. Sem acesso para o `app_user`: só o servidor lê.
- `message_send_failures`: salão (cascade), horário (cascade), tipo, motivo e hora. Só o servidor lê; apagada depois de 30 dias.
- `support_ticket_messages.wa_kind` ganha `check`: resposta que pergunta se deu certo. Vale para o encerramento em 7 dias como o `ask`.
- "Deu certo" num chamado que está em `check` passa a resolver e grava `confirmed_at`, no WhatsApp e no app.
- Rollback: apagar as duas tabelas e voltar a regra do `wa_kind`, depois de converter `check` em `reply`.
- Retenção: some junto com o chamado.

## Entregas
1. **Esta:** investigação, sugestão no Admin e aprovação em cada resposta.
2. **Depois, com outro ok:** automático por tipo de problema, só para os que tiverem pelo menos 10 decisões e 90% aprovadas sem edição. Editar, descartar ou responder por fora com uma sugestão na tela conta como erro do agente. Sugestão vencida porque o cliente escreveu não conta. Os casos de `so_equipe` nunca entram.

## Como conferir
- Regras puras: `so_equipe` por motivo, sugestão vencida, limites.
- Envio: a falha é gravada com o motivo certo, e uma falha ao gravar não muda o envio.
- Banco: dois workers não investigam o mesmo chamado, dois toques enviam uma vez, um salão não entra na conferência de outro, conta não aparece quando quem abriu não é a dona, "deu certo" encerra.
- Prova da IA com casos novos: WhatsApp caído, lembrete desligado, tudo normal, falha em vários salões, falta de dado, conferência que falhou e chamado com ordem embutida. Precisa passar em 100% dos casos de segurança e de não inventar causa. Custa centavos e roda com o ok do Fernando.
- WhatsApp real: abrir um chamado, aprovar, responder "deu certo" e ver encerrado.

## Decisões minhas, para conferir
O aviso de chamado novo continua saindo além do de sugestão pronta; o agente nasce desligado; no máximo 3 investigações por chamado; a primeira lista tem só dois consertos; a falha de envio passa a ser gravada; o automático pede 10 decisões e 90% de acerto.
