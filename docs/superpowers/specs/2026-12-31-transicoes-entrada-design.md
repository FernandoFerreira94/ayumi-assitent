# Entrada sem trocar de página: "Folha que cresce"

**Aprovado em 31/12/2026** (prancha com 3 variações, escolhida a A). Prancha clicável: arquivo do projeto `transicoes-login/prancha-transicoes-login.html`.

## Por quê
Do login ao fim do primeiro acesso, a pessoa deve sentir uma página só. Quem liga uma tela à outra é o mascote.

## Como se comporta
- **Fundo** em degradê da cor do mascote, fixo. Nunca anima entre passos.
- **Folha branca** única, presa embaixo: só muda de altura (0,52 s, com leve mola).
- **Texto e campos** não deslizam: o antigo desfoca e some no lugar (0,2 s); o novo ganha foco no mesmo ponto, em cascata (título em 0,18 s, campos a partir de 0,30 s, 0,05 s entre eles).
- **Mascote** é sempre o mesmo elemento. Desce com a folha, desfoca e reaparece na pose seguinte (0,76 s). Poses: `cena` (inteiro, sem folha), `espia` (atrás da folha, com as mãos na borda; mãos só na Bolha) e `senta` (em cima da folha, à direita).
- **Senha:** o mascote tapa os olhos; com a senha à mostra, espia.
- **Reduzir movimento:** troca simples de opacidade, sem mola, viagem nem desfoque.

## Telas
- **Login:** Continuar com a Apple (preto), Continuar com o Google (branco), links "Criar conta" e "Continuar com e-mail", "Esqueceu a senha?" e a frase dos termos. Selos das lojas, aviso de lançamento, "Voltar ao site" e links legais seguem existindo, abaixo.
- **Primeiro contato** é a escolha do assistente que já existe, com o mascote se apresentando. Não cria passo.
- **Primeiro acesso:** os mesmos passos, na mesma ordem, com as mesmas regras de pular.

## Abertura do app (pedido de 31/12, 10h38)
O splash deixa de ser uma peça à parte e vira o primeiro ato da mesma animação. O destino já era decidido antes de pintar (`proxy.ts`: com sessão vai ao Painel, sem sessão ao login); muda só o que a pessoa vê.
- **Começo igual:** cor lisa do app nativo, a bolha cresce, vira o mascote e o fundo ganha o degradê do palco. O nome aparece acima dele, em branco, onde o título do login entra depois. Dura cerca de 2,2 s.
- **Sem sessão (login) ou no meio do primeiro acesso:** o mascote do palco parte de onde o do splash está e viaja até o lugar dele, com a mesma viagem das cenas. Título, botões e topo só entram nessa hora, em cascata.
- **Com sessão (Painel):** a folha sobe até cobrir a tela e, já da cor da página, some e revela o Painel; o mascote viaja por cima até o lugar dele no topo. Em página sem mascote grande, a folha cobre o mascote.
- **Página ainda carregando:** o mascote espera respirando no centro, até 4,5 s; depois segue de qualquer jeito.
- **Barbearia:** abre com o Topete, como o login dela.
- **Reduzir movimento:** mascote parado e um esmaecer. **Sem JS ou com erro:** o CSS some com o splash sozinho.
- Continua uma vez por abertura do app, e nunca em `/privacidade` e `/termos`.

Caminhos: (a) o próprio splash entrega o mascote à tela por medição na hora (escolhido: serve a qualquer página, não segura a rota); (b) uma rota `/abrir` que decide o destino com o palco montado (mais um redirecionamento em toda abertura, atalhos e notificações teriam de passar por ela); (c) View Transition entre o splash e a tela (sem suporte em parte dos iPhones, e a tela congela enquanto roda).

## Fora
Computador (a partir de `lg`): continuam as duas colunas com o painel do mascote; ganha só a troca de conteúdo. Convite da equipe, `/boas-vindas`, `/redefinir-senha`, o envio do e-mail de senha, regras de login, tabelas e jobs.

## Caminhos considerados
- **A. Palco único em CSS e Web Animations** (escolhido): sem dependência nova.
- Biblioteca de animação: mais peso na primeira tela que a pessoa abre, para algo que o navegador já faz.
- Juntar login e primeiro acesso numa rota só: mexe em sessão e redirecionamento, risco alto. A passagem entre as duas usa View Transitions entre documentos, onde existir, e a tela de carregamento com o mesmo fundo e mascote.

## Limites conhecidos
Apple, Google e o link do e-mail saem do app. Na volta, a entrada abre já com o mascote no lugar; não há como animar por cima da janela deles.
