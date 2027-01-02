# Entrada e abertura do app

Atualizado em 31/12/2026 (PR 622). Parte da ficha [Marca e UI](marca-ui.md).

**Em linguagem simples:** abrir o app, entrar, criar conta e fazer o primeiro acesso parecem uma página só. O mascote e a folha andam de uma tela para a outra.

## Palco da entrada, "folha que cresce" (`components/entrada/`)

- Login, cadastro, senha e primeiro acesso parecem uma página só abaixo de 1024 px.
- `Palco` guarda o que nunca desmonta (fundo, mascote, folha, barra do alto); cada tela é uma `Cena` com `key` própria, `pose` (`cena` inteiro, `espia` atrás da folha, `senta` em cima dela), título, conteúdo e ações.
- A cena mede a folha e o título e o palco calcula o lugar do mascote (`poses.ts`, só contas); ele viaja por `viagem.ts`.
- A cena que sai deixa uma cópia inerte por 0,26 s.
- A tela de entrada do login não tem saudação: o título vai só para o leitor de tela (`tituloOculto`) e o mascote fica no meio do espaço livre. Apple e Google são os únicos botões; Criar conta, Continuar com e-mail e Esqueceu a senha? são links de texto com toque de 44 px.
- Regras: o mascote e a folha nunca cobrem o título; tela nova entra como `Cena`, nunca com fundo ou mascote próprios; o degradê (`.pal-fundo`) leva `data-glass-skip`, senão o vidro claro escurece e o texto some.
- Do login para `/primeiro-acesso` a página muda de verdade: `PassagemEntrada` (view transition) e `PalcoEspera` seguram a emenda.

## Abertura do app (`brand/Splash.tsx` + `brand/abertura.ts`)

- A bolha cresce na cor lisa do app nativo, vira o mascote no mesmo degradê do palco e é entregue à tela de baixo.
- Quem decide a tela é o `proxy.ts`.
- No login e no primeiro acesso, o mascote de lá parte do centro e vai para o lugar; no Painel, a folha sobe, cobre e vira a página, com o mascote voando até o do topo.
- Quem recebe é o elemento visível com `data-abertura-alvo` (palco, painel do login no computador, `DayHero`); sem nenhum, ele afunda atrás da folha.
- Sai a partir de 2,15 s com a tela pronta, no máximo em 4,2 s; sem JS, o CSS some com ela em 6,5 s.
- `html[data-abertura]` segura a entrada do palco enquanto ela passa.
- Uma vez por abertura do app (`sessionStorage` `mimo-splash`); uma página nova no meio dela continua de onde estava (`--splash-ja`).

## Testes

`tests/e2e/splash.spec.ts`, `entrada-palco.spec.ts`, `primeiro-acesso.spec.ts`; unit `abertura`, `entrada-*`. Desenho: `docs/superpowers/specs/2026-12-31-transicoes-entrada-design.md`.
