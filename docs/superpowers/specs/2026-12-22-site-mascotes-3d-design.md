# Site com mascotes em 3D e páginas por profissão: desenho

Data: 22/12/2026. Origem: prancha `Projetos/bubbly/prancha-site-conteudo-3d.html` (opção B), com os ajustes pedidos pelo Fernando em 22/12.

## Por quê

Hoje o site tem duas páginas (salão e barbearia) e mostra só parte do que o Bubbly faz. Cada anúncio, vídeo ou busca deve cair numa página que fala do trabalho daquela pessoa, com o mascote que ela encontra no app.

## O que o Fernando decidiu

- **Só acrescenta.** Nada do que existe no site sai. O que existe pode melhorar.
- Mascotes 3D sem bolha em volta.
- O mascote quica e pula. Não gira a cabeça, nem ao rolar nem ao toque.
- Caminho B: páginas por profissão e páginas por função, ligadas entre si.

## Objetivos

1. Nove páginas novas: `/unhas`, `/cabelo`, `/cilios-e-sobrancelhas`, `/estetica`, `/equipes`, `/agendamento-online`, `/lembretes-whatsapp`, `/sinal-e-pacotes`, `/financeiro-e-estoque`.
2. Início e `/barbearia` ganham seções novas e mantêm todas as atuais, na ordem atual.
3. Menu "Para quem" e "O que faz" em todas as páginas de venda.

## Fora do escopo

App, preços, vídeos, textos legais, venda do plano Empresa (segue "Em breve"), trocar a Bolha 2D do topo do início por 3D.

## O que seria falha

- Sumir uma seção, âncora, link ou animação atual.
- Prometer algo que o app não faz em produção.
- Celular travando, ou texto que só aparece com JavaScript.

## Caminhos considerados

| Caminho | Ganha | Perde |
|---|---|---|
| **1. HTML gerado por script e gravado no repositório (recomendado)** | Mesmo modelo de `site-planos.mjs`; Dockerfile e deploy não mudam; o Google lê tudo sem JS | Quem mexe no conteúdo precisa rodar o script (o teste avisa) |
| 2. Site em Next.js ou Astro | Componentes e rotas prontos | Refaz as páginas atuais e o deploy; contraria "só acrescenta" |
| 3. Uma página só, trocando por JS, como na prancha | Pronto hoje | Google e prévia de link veriam uma página só; não funciona sem JS |

A recomendação é do Claude; o Fernando confirma ao aprovar o plano.

## Como fica

**Início**, na ordem: topo atual (Bolha que gira, se divide e mergulha no celular) → **novo: "Feito para quem faz unha, cabelo…"** com os seis mascotes 3D, cada um levando à sua página → **novo: texto que acende** → um dia → três passos → recursos → **novo: "Quatro coisas que saem da sua mão"** → vídeos → planos → dúvidas → sobre → fim. O giro da Bolha do topo é uma animação atual e fica.

**Barbearia**, na ordem: topo atual com o Topete → **novo: cena 3D da cadeira** → **novo: "Uma sexta de cadeira cheia"** (o dia anda para o lado e o mascote vai aos pulos) → **novo: caderno x Bubbly** → três passos → recursos → vídeos → planos → dúvidas → fim.

**Página de profissão:** abertura com cena 3D → texto que acende → dia na horizontal → caderno x Bubbly → serviços → cartões que se empilham → fechamento com o mascote e links para as outras.

**Página de função:** abertura com cena 3D → passo a passo com o celular fixo → três fatos → fechamento.

**Equipes:** selo "Em breve", botão para o WhatsApp, sem preço e sem "Testar grátis" na abertura.

## Regras do 3D

- Um único arquivo `js/m3.js` (cerca de 210 KB comprimido), baixado só quando um lugar 3D chega perto da tela.
- Antes dele, sem WebGL, com economia de dados ou em caso de erro: aparece o mascote desenhado (SVG do app).
- Fora da tela não desenha. Com "reduzir movimento", quadro parado e completo.
- Cores e SVG vêm do código do app, nunca copiados à mão.

## Medidas de aceite

- LCP simulado (celular, 4G) de cada página nova ≤ 2,5 s; CLS ≤ 0,05.
- Pelo menos 50 quadros por segundo com processador 4x mais lento.
- Nenhuma rolagem lateral entre 320 e 1440 px.
- Conferido num iPhone e num Android de verdade antes de publicar.
