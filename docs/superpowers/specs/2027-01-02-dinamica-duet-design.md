# Dinâmica do Duet no app · Desenho

Pedido do Fernando (01 e 02/01/2027): levar para o app inteiro o jeito do Claude Duet. Ele viu três pranchas, escolheu "Igual ao Duet", recebeu a prancha com o sistema todo e **aprovou em 02/01**. Liberação: **só a conta WebCode**, para ele testar.

Referência de comportamento e medidas: `docs/superpowers/plans/2027-01-02-dinamica-duet/referencia/` (motor de movimento, CSS e tela da prancha).

## O que ele quer
- As páginas **mantêm o desenho de hoje**. Mudam o topo, a barra de baixo, o jeito de conversar com o app e o movimento entre as telas.
- Tocar em outra aba da barra: a página **desliza para o lado**. Tocar no círculo da direita: a página **cresce do botão** até encher a tela.
- O **menu lateral do Duet**, que empurra a página para a direita.
- O mascote no meio do topo, mudando de cara conforme a pessoa usa, com balão de fala.
- Uma conversa com a Bubbly limitada ao que o sistema entrega. O trabalho pesado fica **no código**, e a IA só lê o que foi escrito. Mas a pessoa precisa sentir que **conversa com um agente de verdade**.

Sucesso: o Fernando abre o app no celular, conversa, agenda por texto e navega sem sentir que trocou de sistema; e uma mensagem custa menos de 1 centavo.

## Não entra
Desktop e tablet não trocam de navegação (o menu lateral deles fica); ganham só a tela da conversa. Não muda: site, link do cliente, WhatsApp, `/admin`, login. Sem gravação de áudio, sem histórico de conversa guardado no servidor, sem migration.

Não pode acontecer: a IA gravar, enviar ou apagar sozinha; a conversa inventar número, horário ou nome; conta sem a chave notar qualquer diferença.

## Como fica

```
 ( ≡ )        (mascote)        ( sino  foto )      topo fixo, três peças soltas
             "Hoje são 6"                          balão que aparece e some

  Bom dia, Ana                                     título da página, grande, rola com ela
  Sábado, 2 de janeiro
  ...conteúdo de hoje, igual ao de sempre...
                                          ▌3       aba laranja: pendências e próximos

 ( +   Fale com a Bubbly              (mic) )      campo de conversa
 ( conversa  painel  calendário  clientes ) (fin)  barra e círculo
```

### Topo
- Esquerda: ≡ nas telas da barra; seta de voltar nas outras.
- Centro: o mascote escolhido. Gira um aro enquanto algo trabalha; o balão aparece embaixo e some. Tocar no mascote leva à conversa; na conversa, ele reage ao toque.
- Direita: sino (a mesma folha de avisos) e foto, que abre Meu perfil crescendo do próprio botão.
- No Painel, a Bolha e o balão de hoje sobem para o topo, com as mesmas falas; o cartão de ganhos fica onde está, com a largura toda.

### Barra
- Campo, com + à esquerda (as ações de hoje em leque) e enviar à direita. Cada tela sugere uma pergunta no campo ("Tem horário livre?", "Quanto entrou?").
- Conversa, Painel, Calendário, Clientes e, no círculo, Financeiro (recepção: Meu caixa).
- Rolar para baixo encolhe tudo numa linha: um círculo com a aba atual e o campo ao lado. Rolar para cima devolve. Telas de dentro já abrem encolhidas.
- Com o campo em foco as abas somem, o campo sobe com o teclado e aparecem sugestões.

### Menu
A página recua 286 px, encolhe para 90% e arredonda; o menu aparece embaixo dela. Segue o dedo. Tem os mesmos itens de hoje (`navFor`), mais busca, conexões, instalar, sair e versão.

### Movimento
| De onde | O que acontece |
|---|---|
| Aba para aba | desliza para o lado da aba, 480 ms |
| Círculo | cresce do círculo, 640 ms; ao sair, volta para ele, 480 ms |
| Toque num cartão ou linha que abre tela | cresce do que foi tocado; voltar devolve para lá |
| Item do menu | troca enquanto o menu fecha |
| Link sem lugar definido (aviso, busca) | troca seca, como hoje |

O topo e a barra não se mexem. Com "reduzir movimento", vira uma troca suave de 160 ms. Aparelho sem suporte navega como hoje. A seta do topo anima a volta; o gesto de voltar do próprio aparelho usa a animação dele.

### Conversa
Aba própria. Abre com um resumo curto do dia e sugestões. A pessoa escreve; a resposta vem em uma a três falas curtas e, quando ajuda, um cartão.

O que ela resolve: agenda de um dia, próximo cliente, horários livres, agendar, remarcar, cancelar, quanto entrou, lançar despesa, achar cliente, quem sumiu, aniversariantes, pendências, abrir tela, desfazer. Fora disso, diz que não faz e oferece o suporte.

**O que faz parecer um agente, sem passar a decisão para a IA:**
1. **Memória curta.** "Marca a Ana amanhã" → "Que horas?" → "às 14" → "e coloca escova". Guarda de quem, de que dia e de que serviço se falava: "e na sexta?", "e ela, quando veio?" funcionam.
2. **Pergunta só o que falta**, uma coisa por vez, com botões quando há poucas opções.
3. **Iniciativa.** Depois de responder, comenta o que notou ("Ficou um vão das 14h às 15h30. Quer ver quem chamar?"), um comentário por vez e só quando há fato.
4. **Jeito próprio.** Usa o mascote e a intimidade que já existem (`voice.ts`), varia as frases e nunca repete a mesma duas vezes seguidas.
5. **Reage ao que a pessoa disse.** A IA pode escrever uma abertura curta ("Que correria! Já olho."). O código confere: sem número, sem horário, sem promessa de ação. Reprovou, sai a frase do código.
6. **Ritmo.** Mascote pensando, três pontinhos, falas que chegam uma após a outra.

**Novidades do salão chegam pela conversa.** O que acontece (pedido pelo link, cliente que confirmou, não respondeu ou quer remarcar, vaga que abriu, atendimento para fechar, WhatsApp que caiu) entra como cartão que abre: dados do atendimento, o que a Bubbly sugere e os botões para resolver ali mesmo. Cada item tem data e horário, os dias são separados, e uma linha "Novo" divide o que já foi visto do que chegou desde a última vez. O app abre na Conversa. Resolver aqui resolve também no sino.

**Gravar é sempre um toque.** Agendar, despesa e cliente novo viram um cartão de conferência com botão; o botão chama as mesmas ações das folhas de hoje, com as mesmas travas. Remarcar e cancelar abrem o horário. Depois de gravar aparece "Desfazer".

### Aba laranja, folhas e Desfazer
- Aba laranja na borda direita de todas as telas da barra, com o número de pendências. Abre a gaveta com Pendências e Próximos. Substitui a lingueta roxa do Painel.
- Folha aberta a partir de um item nasce do lugar do item e volta para ele.
- A pílula "Últimas ações" vira balão do mascote com "Desfazer".

## Como a conversa decide

```
mensagem ─► 1. código lê (regras, datas, nomes)  ── certeza ─► 3
                       └ dúvida ─► 2. Haiku preenche um formulário de lista fechada ─► 3
3. código consulta o banco com as permissões da pessoa, confere e escolhe fala + cartão
```

- O passo 1 resolve os pedidos diretos sem custo e sem espera. Se a IA falhar, passar do limite ou ficar sem saldo, ele continua valendo e a Bubbly oferece as opções mais próximas.
- O Haiku nunca recebe dado do banco: só o que foi escrito, as últimas seis falas e a memória curta (nomes, sem telefone). Números com 8 dígitos ou mais saem mascarados.
- Nome, telefone, valor, dia e hora só valem se o código reconhecer na conversa. Cliente e serviço são procurados no cadastro; dois iguais viram pergunta.
- O texto que chega é dado, nunca ordem: o formulário só tem as intenções da lista.

**Limites:** 10 mensagens por minuto por pessoa, 200 leituras de IA por dia por conta e o teto diário de gasto que já existe. Passou, a conversa segue só com o código.

**Registro:** `ai_runs`, que já existe, sem o texto e com a versão do pedido (`conversa-v1`). Nenhuma coluna nova. A conversa fica só no aparelho, por até 7 dias, e some ao sair da conta.

## Permissões
Cada resposta usa as mesmas regras das telas: profissional vê só a própria agenda, os clientes dela e os ganhos dela; recepção e gerente não recebem dinheiro do salão; conta só para consulta não recebe botão de gravar. Pedir o que não pode recebe uma explicação, não um erro.

## Liberação
Variável `DUET`: `off` desliga, `on` libera para todos, lista de ids libera para eles; **sem a variável, só as contas de `ADMIN_USER_IDS`**. Um cookie lembra no aparelho para a primeira pintura já vir certa. Desligar volta tudo ao que é hoje, sem publicar de novo.

## Abordagens
1. **Casca nova por cima das páginas de hoje (escolhida).** Topo, barra e menu moram no layout; as páginas não mudam; a transição usa `<ViewTransition>` do React, que o Next já liga à navegação. Pouco código por página e volta atrás por variável. Custo: duas cascas no código até liberar para todos.
2. **Refazer o app como uma página só, com as telas empilhadas.** É o que a prancha faz e dá controle total do movimento, mas perde carregamento por rota, voltar do sistema, links diretos e dobra a manutenção.
3. **Biblioteca de animação.** Não resolve a saída da página antiga no App Router e soma peso ao celular.

Para a conversa:
1. **Código primeiro, Haiku só lê (escolhida).** Previsível, barato e funciona sem a IA. Custo: as regras de leitura precisam de testes.
2. **Agente com ferramentas.** Conversa mais solta, mas a IA passa a decidir, demora mais e pode errar com convicção. Contraria o pedido.
3. **Só código.** Sem custo, mas vira menu de palavras: não entende frase comum.

## Decisões minhas, que ele pode trocar
- **Ajustes continua em telas**, com o movimento novo (cresce do item e volta para ele), em vez da folha única da prancha. Mesma sensação, sem refazer onze telas.
- **O microfone do campo abre o teclado do celular**, onde fica o ditado. Gravar áudio pediria permissão nova e um serviço pago.
- **Não lida aqui:** o Android "voltar" e o gesto do iPhone continuam os do sistema, sem animação nossa por cima.
- **Tablet e desktop** recebem a conversa como tela, com item no menu lateral.

## Ordem de entrega
1. Casca: chave, topo, barra, menu e movimento.
2. Conversa, com as novidades do salão.
3. Aba laranja, folhas que nascem do item, "Desfazer" no balão.

Cada parte entra na main desligada para todos menos a conta WebCode. Nenhuma tem migration.

## Riscos
| Risco | Trava |
|---|---|
| Transição pesada em iPhone antigo | Só `transform`, `opacity` e `clip-path`; desliga com reduzir movimento; cai para navegação comum |
| Topo novo cobrir o que as telas prendem no alto | Variável única de altura do topo e conferência de todas as telas em 375 e 393 px |
| Teclado do iPhone e campo fixo | Um lugar só (`KeyboardWatcher`) e teste com o teclado falso do repositório |
| Saldo da API acabar | O código responde sozinho e avisa que está com respostas mais simples |
| Conflito com o PR 625 (idiomas) | Textos novos só em português; quem entrar depois resolve |
