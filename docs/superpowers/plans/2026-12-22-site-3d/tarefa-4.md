# Tarefa 4: movimento da página

**Arquivos**
- Criar: `site/public/js/paginas.js`, `scripts/site-conferir.mjs`
- Modificar: `site/public/css/paginas.css`, `site/src/modelo.mjs` (carrega `lugar3d.js` e `paginas.js` com `defer`), `package.json` (`"site:conferir": "node scripts/site-conferir.mjs"`)

**Interfaces**
- Consome: `window.lugar3d(el, montar)` (Tarefa 1).
- `paginas.js`: `window.ligarPagina(raiz: Element) → () => void`, chamada uma vez com `document.body`. Só procura dentro de `.pg`.
- `site-conferir.mjs [slug,slug] [--fotos <pasta>] [--url <endereço>]`: serve `site/public` com a CSP do `Caddyfile`, abre cada página em 320, 390, 820 e 1440 px, rola até o fim e sai com 1 se algo falhar. `index` é o início.

**De onde vem:** `wire()` em `fonte-site-3d/src/app.js`; `three()`, `tilt()`, `OPT` e `VIEW` em `scenes.js`. Ficam de fora: rotas por `#`, a pílula "Site/Proposta/Etiquetas", `toast` e a página "proposta".

| Seção | Comportamento |
|---|---|
| Abertura | palavras do título sobem uma vez; a cena responde ao toque; botões trocam cor, tom ou movimento |
| Texto | palavras acendem com a rolagem |
| Dia | anda para o lado enquanto a página rola; o mascote vai junto **aos pulos** |
| Caderno x Bubbly | vai e volta uma vez sozinho, depois é da pessoa |
| Serviços | faixa que para com o mouse em cima |
| Cartões | empilham |
| Fechamento | frase acende palavra por palavra; o mascote pula ao toque |

- [ ] **Passo 1:** escrever `site-conferir.mjs`. Falha se: erro no console ou na página; `scrollWidth` maior que a janela; algum `[data-p3],[data-s3],[data-r3]` que passou pela tela sem `on3`; `m3.js` pedido mais de uma vez.
- [ ] **Passo 2:** `pnpm site:conferir unhas` → falha (nenhum lugar com `on3`).
- [ ] **Passo 3:** escrever `paginas.js`. O dia só prende a tela com `CSS.supports("animation-timeline: view()")` e sem reduzir movimento; nos demais casos rola com o dedo.
- [ ] **Passo 4:** `pnpm site:conferir unhas` → passa nas quatro larguras.
- [ ] **Passo 5:** no mesmo script, com `reducedMotion: "reduce"`: duas fotos da abertura com 1 s de diferença são idênticas e todo texto de `.pg` tem opacidade 1.
- [ ] **Passo 6:** corrigir o enquadramento no celular. Em 390 px nenhum objeto da cena encosta na borda; na prancha, o secador e a tesoura encostam. Afaste a câmera por cena em `VIEW` quando o lugar tiver menos de 520 px.
- [ ] **Passo 7:** comparar as fotos com a prancha lado a lado, em 390 e 1440 px.
- [ ] **Passo 8:** commit `feat(site): movimento e cenas 3D da página de profissão`.
