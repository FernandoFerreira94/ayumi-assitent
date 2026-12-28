# Conferir antes de confirmar (desenho)

Status: aprovado pelo Fernando em 26/12/2026 (opção A, listas da prancha, Liquid Glass do sistema). Nada codado. Plano: `2026-12-26-conferencia-plano.md`. Prancha: `prancha-conferencia.html`. Base lida: `origin/main` 9a49f02d.

## O que e por quê
Pedido (26/12/2026): antes de cancelar, remarcar, confirmar ou agendar, mostrar um resumo completo (quem, serviço, valor, o que muda) e pedir a confirmação final, para ninguém disparar algo sem perceber. "Não precisamos ser bem rigorosos, mas precisa ter nas partes mais importantes. Aí você avalia as outras."

**Metas:** nada muda nem é enviado antes do último botão; o resumo diz o que acontece com dinheiro e mensagem; onde já há pergunta, ela é trocada, não somada.
**Fora:** cancelar assinatura (fluxo próprio), Face ID, Últimas ações, ações do cliente no link público.
**Seria um fracasso se:** a pessoa confirmasse no automático por ver a tela em tudo, o resumo mostrasse valor diferente do que acontece, ou um toque duplo confirmasse sozinho.

## Critério
- **Resumo completo:** mexe no horário do cliente, em dinheiro já recebido ou em vários registros de uma vez.
- **Pergunta curta:** apaga ou encerra algo interno, sem cliente envolvido.
- **Nada muda:** já tem resumo, exige segurar/digitar/deslizar, ou é diário e tem Desfazer.

As listas completas estão nas seções 4, 5 e 6 da prancha.

## Agendar: opção A escolhida
O passo "Tudo certo?" já mostra cliente, horário, serviços e total.
- **A (escolhida):** reforçar essa tela. A mensagem que sai fica à vista e o botão vira "Confirmar agendamento".
- **B (descartada):** outra tela depois dela. Repete os dados e soma um toque em todo agendamento.

## Regras propostas por mim
1. O botão final ignora toques nos primeiros 500 ms. O foco começa em "Voltar".
2. "Avisar no WhatsApp" começa desmarcada, como hoje. Só aparece se o cliente tem telefone, o horário é futuro e, no cancelar e no recusar, o aviso está ligado em Ajustes.
3. Recusar pedido do link passa a perguntar se avisa. Hoje o aviso sai sozinho quando está ligado em Ajustes.
4. Encerrar horário fixo: "cancelar os já marcados" passa a vir desmarcada, com a lista à vista.
5. Profissional só aparece em conta com equipe. Quem não vê valores não os vê aqui.
6. Se o horário mudou enquanto a tela estava aberta, nada é feito: a tela avisa e mostra os dados novos.
7. Voltar no arraste devolve o bloco ao lugar. O Desfazer do arraste não abre a conferência de novo, salvo quando o cliente já foi avisado, como hoje.
8. Pausa e horário reservado viram linhas de aviso dentro do resumo, sem outra pergunta. Exceção: trocar a reserva de outro cliente continua em pergunta separada.

## Caminhos considerados
- **1. Uma peça única que recebe as linhas do resumo e troca as perguntas de hoje (recomendado).** Evolui o `NotifyAsk`, que já atende cancelar, remarcar e arrastar. O efeito em dinheiro vem de uma leitura no servidor com as mesmas funções que gravam (`cancelOutcome`).
- **2. O servidor recusar toda ação sem um código de conferência.** Mais rígido, mas complica Desfazer, Siri e link público, e o risco aqui é toque sem querer, não fraude.
- **3. Segurar o botão em tudo.** Evita toque sem querer, mas não mostra o que vai acontecer, e cansa no uso diário.

## Como funciona
- **Peça:** `Conferencia` em `src/components/ui`, com título, linhas, efeito, caixa opcional, botão e Voltar. Folha no celular e painel no computador, com e sem Liquid Glass.
- **Leitura nova:** `conferirHorario(id, status)` devolve dados do horário, destino do pago, sessão do pacote e se dá para avisar. Roda a função que grava e desfaz a transação, então o valor é o mesmo. Enquanto carrega, o botão final fica desligado. Se falhar, oferece tentar de novo.
- **Listas:** encerrar horário fixo e desativar profissional passam a buscar os horários afetados antes. Hoje o primeiro só sabe a quantidade.
- **Visual:** na conta com a chave, folha solta de vidro no celular, igual à de horário reservado. Nas outras, o visual atual.
- **Banco:** sem migration.
- **Biometria (`claude/biometria-app`, já em código):** o pedido fica depois do botão final. Não acrescenta ação à lista dela. Os dois mexem em `AppointmentCard`: quem entrar por último ajusta.
- **Últimas ações:** sem conflito; Desfazer continua no aviso.

## Achado à parte
Desativar profissional com "cancelar os atendimentos" só troca o status (`team/core.ts:166`), sem passar pela regra que transforma o pago em crédito. Pelo código, o sinal desses clientes não vira crédito. Não reproduzi em teste. O resumo dessa tela depende de corrigir isso antes.

## Entrega
1. Calendário: cancelar, remarcar, arrastar, confirmar, faltou, agendar.
2. Em lote e dinheiro: concluir todos, recusar, horário fixo, pacote, crédito, equipe.
3. Perguntas curtas: despesa, despesa fixa, serviço.

## Critério de pronto
Teste de cada ação (Voltar não grava, toque duplo não confirma, valor do resumo igual ao gravado, mensagem só com a caixa marcada), telas em celular e computador, com e sem vidro.
