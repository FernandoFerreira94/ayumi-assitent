# Notificações: o card abre e resolve ali

**Pedido (28/12):** accordion nos cards do sino para ver o que foi feito, as informações e agir ali mesmo. **Escolhida em 28/12:** lógica A, "Abre e resolve". Prancha: `notificacoes-accordion/prancha-notificacoes.html` nos arquivos do projeto.

**Para quê:** hoje o toque fecha o sino e leva para outra tela, e o card não diz de que horário fala.

## O que a pessoa vê
- **Fechado:** ícone, o que houve, o horário e uma setinha. Saem do card fechado o visto, o "Mais de 24 h" e o botão Desfazer.
- **Aberto:** situação, informações, um botão principal e as outras ações num grupo só. Um aberto por vez.
- **Pergunta ali dentro:** aceitar, cancelar, recusar, remarcar e desfazer trocam o miolo do card pela pergunta, com Voltar. "Avisar o cliente no WhatsApp" nasce desmarcada.
- **Resolvido:** o card vira uma linha verde com o resultado e, quando dá, Desfazer ou Refazer. Fica até fechar o sino.
- **Erro:** aparece dentro do card (o aviso flutuante fica atrás do sino).

## Regras
- Abrir não marca o aviso como visto. Ele sai quando a pessoa resolve, desliza, toca em "Marcar como vista" ou "Marcar todas como lidas".
- Conversa, Editar, Aprovar, Oferecer e "Outro dia" abrem a folha que já existe; ao fechar, o sino volta na mesma aba e no mesmo card.
- Cancelar horário e desfazer que cancela continuam pedindo a biometria.
- Desfazer mostra o mesmo resumo de hoje (ensaio do servidor e selo), só que dentro do card.
- Conta só para consulta vê as informações, sem ações. Profissional só vê o que já pode editar.
- Nada muda na folha "Últimas ações", na pílula, na busca nem nos avisos do celular.

| Card | Botão principal | Outras |
|---|---|---|
| Não respondeu | Confirmar horário | Pedir de novo, Remarcar, WhatsApp, Cancelar |
| Quer remarcar | Aceitar o horário pedido, se livre; senão Escolher horário | Remarcar (só com o Aceitar), WhatsApp, Cancelar |
| Quer cancelar | Cancelar horário (com a pergunta) | Remarcar, WhatsApp |
| Confirmou | nenhum | Editar, Remarcar, WhatsApp, Cancelar |
| Pedido pelo link | Aprovar | WhatsApp, Recusar |
| Abriu horário (espera) | Oferecer ou Ver oferta | Agendar |
| Marcou pelo link ou mudaram a agenda | Ver na agenda | Editar, Remarcar, WhatsApp, Cancelar |
| Parabéns que não saiu | Abrir conversa | nenhuma |
| WhatsApp desconectado, equipe, clientes pedidos | o destino de hoje, com o nome dele ("Conectar de novo", "Ver equipe", "Escolher clientes") | nenhuma |
| O que eu fiz, dá para desfazer | Desfazer | Editar, Remarcar, WhatsApp, Cancelar, conforme a situação |
| O que eu fiz, não dá | Confirmar horário, se ainda aguarda | as mesmas, e o motivo em uma frase |

## Abordagens
1. **Manter o diálogo do sino e trocar com a folha (escolhida):** ao abrir uma folha o sino se esconde e volta depois. Não mexe em nenhuma folha além de um aviso de abriu/fechou.
2. **Trocar o diálogo por uma folha comum:** folhas abririam por cima de verdade, mas mudaria a abertura, o foco, o teclado e o visual do sino.
3. **Trazer todos os formulários para dentro do card:** editar e aprovar têm campos demais para esse espaço.

## Fora
Agrupar por horário (opção C), ação no card fechado (opção B), avisos novos, tabela nova.
