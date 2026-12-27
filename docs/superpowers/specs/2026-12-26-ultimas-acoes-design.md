# Últimas ações e desfazer

**Pedido (26/12):** um módulo só, com a lista do que a pessoa fez por último (ex.: quem foi a última que agendou), situação, editar e desfazer em poucos toques. **Aprovado em 26/12:** opção A e as regras abaixo. Prancha: `Projetos/bubbly/prancha-ultimas-acoes.html`.

**Para quê:** achar e corrigir na hora um engano, sem procurar o horário na agenda. O Desfazer de hoje some em 6 segundos.

## O que a pessoa vê
- **Pílula:** depois de uma ação, "↶ Marcou Ana" fica no canto, em qualquer tela com topo, por 5 minutos. Tocar abre a lista com essa ação aberta.
- **Sino:** abas "Avisos" e "O que eu fiz". Tocar numa linha fecha o sino e abre a lista naquela linha.
- **Lista "Últimas ações":** só o que a própria pessoa fez, da mais nova para a mais antiga, até 30 linhas dos últimos 7 dias, separadas por dia. Também abre pela busca.
- **Linha:** o que fez, serviço, quando é o horário e há quanto tempo. **Desfazer** à vista. Tocar abre a situação e as ações: Editar, Remarcar, WhatsApp e Cancelar (concluído: Editar e WhatsApp; cancelado ou falta: só WhatsApp).
- Desfez: a linha mostra o resultado e o botão vira **Refazer** enquanto a lista está aberta. Depois o desfeito aparece como uma ação comum, que também dá para desfazer.
- Não dá para desfazer: no lugar do botão vai o motivo. "Horário já ocupado", "Mudou de novo depois", "Mais de 24 h", "Pedido já respondido", "Vários de uma vez", "Pagamento corrigido", "Crédito já usado" (acrescentado em 27/12).

## Regras
| Fez | Desfazer |
|---|---|
| Marcou | cancela e libera o horário; o já pago segue a regra de cancelar |
| Mudou dia, hora ou profissional | volta ao de antes, se livre; a duração continua a atual |
| Cancelou | volta com a situação de antes, se livre |
| Confirmou | volta a aguardar |
| Concluiu ou marcou falta | reabre; pagamento automático e estoque voltam |
| Marcou pagamento | anula aquele lançamento; se ele confirmou o horário, volta a aguardar. Nada é devolvido ao cliente |

- Vale por 24 h e só se ninguém, nem o sistema, mexeu no horário depois.
- Um toque desfaz. Só pergunta se uma mensagem do horário já saiu para o cliente depois da ação, o horário é futuro e há WhatsApp. A caixa "Avisar o cliente no WhatsApp" nasce desmarcada. Vale para marcou, mudou e cancelou.
- A mensagem enviada não some do WhatsApp; a pergunta diz isso.
- Se o cliente já recebeu o horário novo, voltar deixa aguardando confirmação. Se não recebeu nada, volta também a situação de antes.
- Profissional só vê e desfaz o que pode editar hoje. Conta só para consulta vê a lista, sem ações.
- Pagamento pelo Mercado Pago e o que o sistema, a IA ou o cliente fez não entram.
- Várias mudanças do mesmo tipo de uma vez (horário fixo, Concluir todos) viram uma linha só, sem Desfazer.
- Biometria, quando existir: Cancelar e desfazer um agendamento pedem; os outros não.

## Abordagens
1. **Ler os registros que já existem (escolhida):** histórico do horário e extrato de pagamentos. Falta só registrar concluído, falta e reabertura.
2. **Tabela nova de ações com "antes e depois":** serviria a qualquer módulo, mas duplicaria o histórico e exigiria gravar em cada tela.
3. **Guardar no aparelho:** simples, mas some ao trocar de celular e não sabe se alguém mexeu depois.

## Fora da primeira versão
Bloqueios, clientes, despesas, troca de valor, serviço ou observação; apagar o horário de verdade; ver o que a equipe fez.

## Seria um fracasso se
Desfizesse algo que outra pessoa já mudou, mandasse mensagem sem ela marcar, mexesse no pagamento errado, ou a pílula cobrisse a barra de baixo.

## Entrega
Uma migration, só acréscimos (três tipos no histórico e dois índices). Concluídos e faltas de antes dela não aparecem. Sem dependência nova. Vale para todas as contas, com o vidro só em quem tem a chave.
