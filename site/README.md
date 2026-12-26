# Site de apresentação (bubbly.app.br)

HTML/CSS estático em `public/`, servido pelo Caddy (`Caddyfile`, `Dockerfile`).

- Railway: serviço `bubbly-site` (projeto do app). Root Directory `/site`, watch `/site/**`,
  start `caddy run --config /etc/caddy/Caddyfile --adapter caddyfile`, healthcheck `/`.
  Essas configurações estão em `.railway/railway.ts` (aplicadas com `railway config apply`).
- Domínios: `bubbly.app.br` e `www.bubbly.app.br` (www redireciona para o raiz no Caddy). DNS na Cloudflare, nuvem cinza.
- Botões apontam para `https://app.bubbly.app.br`.
- **Privacidade e Termos moram aqui** (`public/privacidade.html`, `public/termos.html`, estilo `css/legal.css`). O app redireciona `/privacidade` e `/termos` para cá (`next.config.ts`). São as URLs do Branding do Google OAuth: integração, escopo ou dado novo => atualizar o texto (seção 5 da privacidade = dados do Google, Uso Limitado).
- Seção `#sobre` da página inicial explica a finalidade e o uso do Google (exigência da verificação da marca). O nome em texto é sempre "Bubbly" (o logotipo continua minúsculo).
- Prévia local: `python3 -m http.server -d site/public 8080`.

## Página (18/11/2026)
- `public/index.html`: topo com a Bolha (gira, se divide nas 4 funções e mergulha no celular), dia corrido 07:00→23:47 com conversas e números, 3 passos, "Muito além do lembrete", vídeos e dúvidas. Valores e nomes são exemplos.
- Animações: GSAP 3.12.5 + ScrollTrigger e Lenis 1.1.13 servidos daqui (`public/js/`), porque a CSP só aceita script do próprio site. `js/bolha.js` desenha a Bolha (mesmo traço do `Mascot.tsx`). `js/topete.js` (só em `/barbearia`): ferramentas douradas no fundo do topo (as mesmas do login do Topete) e o scroll suave; a cena do Topete (gira, solta as ferramentas nos cartões, mergulha no celular) fica no fim de `barbearia.html`.
- Vídeos em `public/video/` (720p, gerados dos reels da Bolha). Quem pede menos movimento vê a página sem animação.
- Seção `#reels` (09/12): "Um dia inteiro com a Bubbly." em formato Stories (3 vídeos, barrinhas de progresso, 6 s por vídeo, pausa fora da tela por IntersectionObserver; com reduzir movimento não avança sozinho). Lógica em `js/stories.js`; os elementos usam `data-st` (não `data-i`, que o script de ícones das páginas reescreve). O trilho horizontal 3D em GSAP saiu.
- Fonte das pranchas: `/mnt/project-files/site-pranchas/` (projeto Claude).

## Planos e preços (07/12/2026)
- Seção `#planos` nas duas páginas (09/12, escolha guiada): período Mensal/Anual, "Atendo sozinha/sozinho" ou "Tenho equipe" (2 a 3, 4 a 6, 7 a 10 pessoas), um cartão por plano (`article.plan[data-plan-id]`) com chave "Agenda automática", tabela comparativa (`table.cmp` no desktop, `ul.cmp-list` abaixo de 820 px) e `details.all` com recursos, limites e pacotes. O botão **Contratar** leva a `https://app.bubbly.app.br/assinar?de=site[&seg=barbearia]&plano=<id>&ia=<0|1>&periodo=<m|a>` (a página de pagamento do app); "Testar grátis" e "Entrar" seguem em `/login`. Plano com `available: false` no `plans.json` aparece com o botão "Em breve", sem link (o Empresa está assim desde 09/12). O carrossel e o mascote antigos saíram.
- **Preço nunca é escrito à mão**: vem de `src/features/billing/plans.json`. Mudou o JSON, rode `node scripts/site-planos.mjs` (reescreve `index.html` e `barbearia.html`; `--check` só compara). O teste `tests/unit/site-planos.test.ts` falha se os HTML ficarem fora de sincronia.
- Marcadores no HTML: `data-price="individual.month|year|monthEq|save|ia.month|ia.year"` (idem `empresa_2_3`, `empresa_4_6`, `empresa_7_10`), `data-price="extra"`, `data-price="pack.500|pack.1000"`; `data-launch-free` (faixa "Grátis até 31/12" e frase da FAQ) ganha `hidden` quando `launchFree` é `false`. O script também reescreve o JSON-LD (`offers`) e o "A partir de R$ ..." da meta description.
- `js/planos.js` (sem lib): estado período/quem/tamanho/IA, mostra só o cartão do plano escolhido, monta o link do Contratar em todo `a[data-plan]` não desativado e navega por teclado (tabindex móvel). Sem JS a página mostra o preço mensal e o link já vem com `ia=0&periodo=m`.
- Prévia: a porta 8080 pode estar ocupada (Evolution API local); use `python -m http.server -d site/public 8099`.

## Google Play (22/12/2026)
- Selo oficial em pt-BR (`public/google-play-pt-br.png`, arte do Google sem edição) em `a.play` (abre em nova aba), só no rodapé das quatro páginas (decisão de 22/12: "escondidinho"; fora do topo e da chamada final). Altura 60 px (`css/site.css`); a imagem tem margem transparente, o selo em si ocupa 192 de 250 px de altura.
- Entrar, Testar grátis e Começar grátis seguem para a login em qualquer aparelho; no Android a login mostra "Baixe o Bubbly" (selo para a loja ou "Continuar pelo navegador"). Não há script nem `data-loja`; o teste `tests/unit/site-loja.test.ts` confere.

## App Store (24/12/2026)
- Selo oficial pt-BR da Apple (`public/app-store-pt-br.svg`, sem edição) em `a.apple`, antes do Google Play, no rodapé das 13 páginas. Altura 46 px, a mesma visível do selo do Google (`css/site.css`).
- Liga e desliga pelo `live` de `src/features/install/app-store.json`, o mesmo do app. O gerador preenche o que está entre `<!--selo-apple-->` e `<!--/selo-apple-->` em todas as páginas, inclusive `privacidade.html` e `termos.html`: não edite esse miolo à mão. Para ligar: conferir que o endereço da loja abre, `live: true`, `pnpm site:paginas`, testes e PR.

## Páginas geradas e mascotes 3D (22/12/2026)
- Nove páginas saem de `site/src` por `scripts/site-paginas.mjs`: `/unhas`, `/cabelo`, `/cilios-e-sobrancelhas`, `/estetica`, `/agendamento-online`, `/lembretes-whatsapp`, `/sinal-e-pacotes`, `/financeiro-e-estoque` e `/equipes`. O mesmo script grava `sitemap.xml` e `css/mascotes.css` e troca só o que está entre as marcas `<!--menu-botoes-->`, `<!--menu-paineis-->` e `<!--parte:…-->` de `index.html` e `barbearia.html` (o resto dessas duas continua à mão). **Não edite HTML gerado à mão**: o texto fica em `site/src/conteudo.mjs`, a montagem em `site/src/modelo.mjs`; o teste `tests/unit/site-paginas.test.ts` falha se o arquivo do repositório sair diferente do gerado (final de linha não conta).
- Ordem dos comandos: `pnpm site:mascots` (SVG dos mascotes e cores, vindos do app) → `pnpm site:3d` (gera `public/js/m3.js` com three e esbuild, só dependências de desenvolvimento) → `pnpm site:paginas` (páginas, menu, sitemap). `pnpm site:paginas --check` só compara.
- O 3D é um arquivo único (`js/m3.js`, ~790 KB) baixado por `js/lugar3d.js` só quando um lugar 3D chega perto da tela; sem WebGL, sem JavaScript ou com o arquivo fora do ar, o mascote desenhado dentro do lugar continua visível. A CSP do Caddy não muda (sem CDN, worker, `eval` ou `blob:`).
- Mudou algo em `css/` ou `js/`: suba `VERSAO_CSS`/`VERSAO_JS` em `site/src/modelo.mjs` e os `?v=` escritos à mão em `index.html` e `barbearia.html` (cache de 7 dias), depois `pnpm site:paginas`.
- `pnpm site:conferir [slugs] [--fotos pasta] [--url endereço]` abre o site num navegador de verdade (320, 390, 820 e 1440 px): console limpo, sem rolagem lateral, cartões de Recursos no lugar depois da entrada, 3D desenhando, reduzir movimento, âncoras do topo e menu. Depois de publicar: `node scripts/site-conferir.mjs --url https://bubbly.app.br`.
- O topo tem sete itens mais Entrar e Testar grátis numa linha só de 981 a 1920 px (`css/menu.css`: `white-space:nowrap`, topo "colado" a 1180 px).

- Troca de página em bolha: `js/transicao.js` no `<head>` sem `defer` (a bolha na cor do mascote de destino cobre a tela, a página nova abre em círculo); com reduzir movimento ou Ctrl/Cmd+clique o link é normal.
- Celulares com o app: `telaApp(tema, tela, alt)` em `modelo.mjs` emoldura a captura real `public/img/app/<tema>/<tela>.webp` (780x1688; o que cada uma mostra está em `TELAS`, `conteudo.mjs`). Para refazer as capturas, `scripts/site-telas.mjs` (instruções no topo do arquivo); se o topo da imagem mudar de cor, atualize `TOPO_TELA` para a barra de status emendar.
- O dia (`.pg.hs`): a rolagem escolhe o cartão e `js/paginas.js` persegue com atraso (no máximo 1,5 cartão por segundo); o mascote pula de um para o seguinte pelo mesmo valor, sem pular nenhum. Com reduzir movimento ou sem JavaScript, é uma lista que rola com o dedo.
- Superfície flutuante dos cartões (sombra só embaixo, luz em cima) é uma regra só em `css/paginas.css`: cartão novo entra na lista `.pg :is(...)`. `js/lugar3d.js` pede `m3.js?v=N`: suba junto com `VERSAO_JS`.

## Liquid Glass, em prévia (25/12/2026)
- Abra qualquer página com `?vidro=1`: o navegador lembra, e `?vidro=0` desliga. Quem visita sem isso vê o site de sempre e só baixa `js/vidro-liga.js`. Para abrir a todos, `PARA_TODOS = true` nesse arquivo.
- `css/vidro.css` (tudo dentro de `.vidro`) e `js/vidro.js`, gerado por `pnpm site:vidro` de `site/src/vidro/entrada.tsx` com a biblioteca do app (`src/components/liquid-glass`) e React. Mudou a biblioteca ou o React, rode de novo: o teste `tests/unit/site-vidro-arquivo.test.ts` avisa. Ao mudar o conteúdo, suba os `?v=` em `vidro-liga.js`.
- Topo no celular (26/12): `site/src/vidro/navbar.tsx` lê o topo e a tela cheia da página e entra no lugar deles; "Para quem" e "O que faz" abrem a tela cheia de sempre, com as mascotes. No computador nada muda.
- O HTML não muda: o script põe o vidro por baixo dos botões da abertura e das perguntas, e o selo no plano Individual ("Grátis até 31/12"; desde 01/01/2027, ou com `launchFree: false`, "7 dias grátis"). O motor não aceita botão com degradê no fundo.
- Telas do celular nas páginas por profissão: com o vidro, arrastam com o mouse e não trocam sozinhas (`arrasta` em `js/paginas.js`).
