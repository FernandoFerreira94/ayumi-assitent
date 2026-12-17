# Mensagens ao cliente: uma folha para cada assunto

**Estado:** opção 1 da prancha escolhida pelo Fernando em 16/12/2026. Nada implementado.
**Prancha:** `C:\Users\ferna\Desktop\WebCode\Projetos\bubbly\prancha-mensagens-cliente.html` (prints `opcao-1-celular.png` e `opcao-1-computador.png` em `prints-mensagens-cliente/`).
**Base lida:** `origin/main` em `eacc7614`.

## Problema

A folha do 1º aviso junta ligar/desligar, horas, texto, nove botões de chave, as três respostas do cliente e duas prévias. A pessoa rola muito e não sabe o que é do aviso e o que é da resposta.

## O que muda

**Lista** (Ajustes > Mensagens e primeiro acesso), sempre nesta ordem:
1. Ao agendar: Agendamento.
2. Lembretes: 1º aviso, 2º aviso, Respostas do cliente, Sinal pendente.
3. Mudanças no horário: Remarcação, Cancelamento.

Cada linha tem nome, horas (nos avisos), uma linha de prévia e o switch. Saem o ponto, os selos "Ativa"/"Desativada"/"Editada", o ícone do grupo e o contador "1 de 2 ativas". Desligada, a linha diz "O cliente não recebe". No primeiro acesso sai também o exemplo de mensagem acima da lista.

**Folha de uma mensagem:** título, uma frase, quando sai (só no 1º aviso), texto e Salvar. Sem switch: ligar e desligar fica na lista.
- Quanto tempo antes: `12 h`, `24 h`, `48 h`, `Outro`. "Outro" mostra o campo de 1 a 72. Horas fora dos três atalhos abrem em "Outro".
- "Ver como chega" abre a prévia na própria folha, no celular. No computador a prévia é o celular ao lado, como hoje.
- "Voltar ao texto original" só aparece quando o texto é diferente do padrão.

**Barra de dados (pedido do Fernando em 16/12):**
- Ao tocar no texto, o teclado abre e a barra aparece logo acima dele: Nome, Serviço, Dia, Hora, Valor, Local, Endereço, Mapa, Profissional. No sinal pendente entra Sinal depois de Hora. Nas respostas só Nome, Dia, Hora e Local.
- A barra rola para o lado. Um toque põe a chave (`{nome}`) onde está o cursor. O teclado continua aberto.
- Com o teclado fechado a barra não aparece. "Inserir dado" põe o cursor no texto e abre o teclado com a barra.
- No computador, "Inserir dado" abre e fecha os mesmos botões embaixo do texto.

**Folha Respostas do cliente:** switch "Responder sozinho" (vale na hora, para os dois avisos) e três linhas, 1 Confirmado, 2 Reagendar, 3 Cancelar. Tocar em uma troca o conteúdo da mesma folha pelo texto dela, com "‹ Respostas do cliente" para voltar. O switch aparece aqui e na lista, como na prancha.

## O que não muda

Banco, envio, textos padrão, regras de horas, Preferências, confirmação ao desligar, "Descartar as mudanças?" no computador e o celular ao vivo. O 2º aviso continua só com liga e desliga.

## Decisão pendente: texto do 2º aviso

A lista diz que o 2º aviso é "Igual ao 1º aviso", mas isso não é verdade quando a pessoa muda o texto do 1º: `saveMessage("first")` não grava `secondTemplate`, e o 2º sai com o texto padrão (ou com um texto antigo dele).
**Recomendação:** salvar o 1º aviso grava o mesmo texto no 2º. Sem migration: só vale para quem salvar de novo. Um texto antigo do 2º é trocado nesse momento. É a Tarefa 6, separada, e só entra com OK do Fernando.

## Cruzamento com outro plano

`2026-12-16-primeiro-acesso-instagram-tours.md` também mexe na tela Mensagens do primeiro acesso. Os arquivos quase não se repetem (`EntryFlow.tsx` e `primeiro-acesso.spec.ts`). Quem entrar depois atualiza a partir da `main`.
