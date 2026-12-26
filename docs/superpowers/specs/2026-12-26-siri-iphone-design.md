# Bubbly na Siri (app do iPhone)

**Pedido (26/12):** ligar o app do iPhone à Siri e deixar comandos de voz prontos.

**Já decidido em 23/11:** a Siri vive só no app da loja, já ligada, sem opção de ligar ou desligar e sem mostrar chave.

## O que a pessoa fala (iPhone com iOS 16 ou mais novo, Siri em português do Brasil)

| # | Comando | Outras formas | O que acontece | Celular bloqueado |
|---|---|---|---|---|
| 1 | "Agenda de hoje no Bubbly" | "O que tenho hoje no Bubbly" | Fala quem ainda falta atender, horário e serviço | Responde |
| 2 | "Agenda de amanhã no Bubbly" | "O que tenho amanhã no Bubbly" | O mesmo, para amanhã | Responde |
| 3 | "Próximo cliente no Bubbly" | "Próxima cliente no Bubbly", "Quem é o próximo no Bubbly" | Quem é, em quanto tempo e para qual serviço | Responde |
| 4 | "Quem falta confirmar no Bubbly" | "Confirmações no Bubbly" | Quem não confirmou hoje e amanhã | Responde |
| 5 | "Horários livres hoje no Bubbly" | "Tenho horário hoje no Bubbly" | Fala os espaços livres do expediente | Responde |
| 6 | "Horários livres amanhã no Bubbly" | "Tenho horário amanhã no Bubbly" | O mesmo, para amanhã | Responde |
| 7 | "Resumo do dia no Bubbly" | "Quanto vou receber hoje no Bubbly" | Quantidade de clientes, valor previsto e recebido | Pede desbloqueio |
| 8 | "Novo agendamento no Bubbly" | "Agendar no Bubbly" | Abre o app na folha de novo agendamento | Pede desbloqueio |

A Apple exige o nome do app na frase e permite 10 comandos por app. Sobram 2, um deles para "Marcar horário".

## Regras
- A Siri fala só o primeiro nome do cliente. Nunca telefone, sobrenome ou observação.
- Valor em dinheiro só no Resumo, só com o celular desbloqueado e só para quem pode ver: a dona e a profissional (o que é dela). Gerente ouve valor apenas da própria agenda; recepção ouve só a quantidade.
- Cada login ouve a mesma agenda que o widget do Android mostra: profissional, só a dela; dona ou gerente que atende, a própria; dona ou gerente que não atende e recepção, o salão todo.
- Horários livres de quem não atende num salão com 2 ou mais profissionais: a Siri pede para abrir o app, porque a soma das agendas não diz nada.
- Sair da conta ou excluir a conta desliga a Siri naquele aparelho. Apagar e reinstalar o app também.
- As frases nascem no servidor. Melhorar um texto não exige versão nova na loja; comando novo exige.
- Consultar não altera nada. Esta entrega não marca, remarca nem cancela por voz.

**Fora do escopo:** Siri em inglês, Apple Watch, Android, tela explicando os comandos.

**Seria um fracasso se:** a Siri falasse a agenda de outra conta, dissesse valores com o celular bloqueado, ou respondesse "agenda livre" quando na verdade deu erro.

## Abordagens
1. **Comandos nativos do iPhone (App Intents) que buscam a frase no servidor. Escolhida.** Aparecem sozinhos ao instalar o app. Exige versão nova do app.
2. **Atalho pronto do iCloud.** Não exige versão nova, mas cada pessoa instala à mão e precisa de chave. Já foi retirado em 23/11.
3. **SiriKit, o modelo antigo da Apple.** A Apple recomenda App Intents no lugar dele.

## Segunda entrega: marcar por voz
"Marcar horário no Bubbly": a Siri pergunta cliente, serviço, dia e hora, repete tudo e só grava depois do "sim", com o celular desbloqueado. Terá plano próprio depois do teste desta entrega num iPhone real, porque depende de saber se a Siri entende bem nomes e serviços em português. Marcar também manda WhatsApp ao cliente, e um erro ali chega nele.

## Riscos
- **A Siri entender "Bubbly" em português.** Não achei garantia da Apple; só o teste no aparelho responde. O app leva dicas de pronúncia, que a Apple pode ignorar.
- **A Siri nova (Siri AI) pode não falar a resposta pronta** e montar a dela. A frase também vai como dado, para ela usar.
- **Não há Mac aqui.** O código do iPhone só compila no Codemagic (250 minutos grátis por mês).

## Decisões minhas, para conferir
Agenda, próximo, confirmações e horários livres respondem com o celular bloqueado, porque o uso é com as mãos ocupadas. Quem estiver com o celular na mão poderia perguntar também. A alternativa é pedir desbloqueio em tudo.
