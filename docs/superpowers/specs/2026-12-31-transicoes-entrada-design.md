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

## Fora
Computador (a partir de `lg`): continuam as duas colunas com o painel do mascote; ganha só a troca de conteúdo. Convite da equipe, `/boas-vindas`, `/redefinir-senha`, o envio do e-mail de senha, regras de login, tabelas e jobs.

## Caminhos considerados
- **A. Palco único em CSS e Web Animations** (escolhido): sem dependência nova.
- Biblioteca de animação: mais peso na primeira tela que a pessoa abre, para algo que o navegador já faz.
- Juntar login e primeiro acesso numa rota só: mexe em sessão e redirecionamento, risco alto. A passagem entre as duas usa View Transitions entre documentos, onde existir, e a tela de carregamento com o mesmo fundo e mascote.

## Limites conhecidos
Apple, Google e o link do e-mail saem do app. Na volta, a entrada abre já com o mascote no lugar; não há como animar por cima da janela deles.
