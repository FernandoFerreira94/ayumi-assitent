# Mascotes em 3D e novos ícones · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Volume 3D no desenho base dos 24 mascotes, fio dourado no Topete e ícones do app no enquadramento "Espiando" com fundo branco.

**Architecture:** O 3D entra uma vez em `Mascot.tsx` (filtros e degradês com id do `useId`), e todo corpo de `MascotBodies.tsx` herda. Os ícones continuam saindo do componente pelos scripts `pnpm icons` e `pnpm icons:app`, agora com um wrapper `AppIconArt` que enquadra o mascote grande, inclinado e cortado.

**Tech Stack:** React 19 SVG, Next 16, vitest, Playwright (scripts de ícone).

**Spec:** `docs/superpowers/arquivo/specs/2026-12-04-mascote-3d-icones-design.md`. Referência visual aprovada: `Projetos\bubbly\icones-app\prancha-icones-app-v2.html` (B2 e T3), cópia em `/mnt/project-files/icones-app/`.

## Global Constraints

- Mesmas formas, rostos, humores, temas `--m-*`, acessórios de data e clima. Nada de forma nova.
- Abaixo de 40 px (`size < 40`) sem filtros SVG (só degradês): nitidez e custo nos toasts.
- Cores do 3D vêm das variáveis do tema (`--m-rim-0`, `--m-body-0/1`, `--m-eye`), nunca hex fixo, exceto o dourado do Topete (`#FFF1B8 → #E8B931 → #A87A0A`).
- Cabelo e detalhes escuros (`detail`) sem filtro (deu halo na prancha); volume por degradê e traço de brilho.
- Ícones: fundo branco `#FFFFFF`; Bolha nos arquivos padrão, Topete nos `icon-topete-*` e `apple-icon-topete.png`.
- Sem dependência nova. Lojas: só regenerar `mobile/assets`, não publicar.

## Review Focus

- Mascote em 30 px (toast, sino): legível, sem borrão. Teste: `size < 40` não renderiza `filter=`.
- Dois mascotes na mesma tela (menu + painel): ids de filtro não colidem. Teste: dois renders têm ids distintos.
- Datas e clima sobre o 3D (gorro, guarda-chuva): continuam por cima, sem sombra interna neles. Conferir na prancha.
- Tema de outro mascote (ex.: Dino verde): sombra interna tinge com a cor do tema, não roxo. Teste: o flood usa `var(--m-rim-0`.
- Ícone maskable do Android cortado em círculo: olhos dentro da zona segura. Conferir no print redondo da prancha.

---

### Task 1: Volume 3D no desenho base

**Files:**
- Modify: `src/components/brand/Mascot.tsx` (defs ~277-300, corpo ~301-322, `openEyes` ~144)
- Test: `tests/unit/mascot-3d.test.tsx` (novo)

**Interfaces:**
- Produces: `Mascot` ganha prop opcional `flat?: boolean` (força sem filtros; default `size < 40`). Ids novos no `<defs>`: `${id}i` (sombra interna), `${id}d` (sombra embaixo), `${id}e` (degradê dos olhos), `${id}s` (blur do brilho).

- [ ] **Step 1: Testes que falham** em `tests/unit/mascot-3d.test.tsx` com `renderToStaticMarkup`:
  - `renderiza sombra interna e olhos de vidro em 120 px`: markup de `<Mascot size={120} kind="bolha" />` contém `feComposite` e `url(#` + id + `e)`.
  - `sem filtro abaixo de 40 px`: `<Mascot size={30} />` não contém `filter=`.
  - `flat desliga o filtro`: `<Mascot size={120} flat />` não contém `filter=`.
  - `sombra tinge com o tema`: markup de 120 px contém `flood-color="var(--m-rim-0`.
  - `ids não colidem`: dois `<Mascot>` num mesmo render geram ids de filtro diferentes.
- [ ] **Step 2:** `pnpm vitest run tests/unit/mascot-3d.test.tsx` → FAIL.
- [ ] **Step 3: Implementar.** Filtro de sombra interna igual ao `inner()` de `prancha-icones-app-v2.html` (blur 16, offset 18, sombra `var(--m-rim-0)` opacidade .5, brilho branco .75). Corpo: degradê `userSpaceOnUse` (cx 200, cy 170, r 260; `--m-body-0` → `--m-body-1`) aplicado com o filtro ao grupo do miolo (Bolha: `circles(-8)`; outros: `body.shapes`). Borda furta-cor com `feDropShadow` (dy 18, blur 16, cor `var(--m-rim-0)`, .35). Brilho: elipse borrada + elipse nítida + ponto, como na prancha. Olhos de `openEyes`: degradê vertical `--m-eye` claro → escuro e dois reflexos (6×8 e r 3). Com `flat`/`size<40`: sem `filter`, resto igual.
- [ ] **Step 4:** teste novo + `pnpm vitest run tests/unit/mascots.test.ts tests/unit/mascot-weather.test.ts tests/unit/mascot-lines.test.ts` → PASS.
- [ ] **Step 5:** commit `feat(marca): mascotes com volume 3D`.

### Task 2: Fio dourado e gel no Topete

**Files:**
- Modify: `src/components/brand/MascotBodies.tsx` (case `topete`, ~216-242)
- Test: `tests/unit/mascot-3d.test.tsx`

**Interfaces:**
- Consumes: ids do Task 1 (`${id}`).
- Produces: degradê `${id}g` (dourado) e `${id}h` (gel do cabelo) definidos dentro do `detail` do Topete.

- [ ] **Step 1: Teste que falha** `topete tem fio dourado`: markup de `<Mascot size={120} kind="topete" />` contém `#E8B931`; o de `kind="barba"` não.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3: Implementar** no `detail` do Topete: cabelo com degradê `userSpaceOnUse` (x1 200 y1 80 → x2 300 y2 240; `--m-x` clareado no topo → `--m-x` → escuro), traço de brilho azul e os dois fios dourados (`M190 160Q198 122 246 112Q284 92 314 98` largura 7 e `M214 150Q226 128 262 122` largura 4), iguais ao T3 da prancha.
- [ ] **Step 4:** rodar → PASS.
- [ ] **Step 5:** commit `feat(marca): fio dourado no Topete`.

### Task 3: Prancha de conferência gerada do código (PARADA para aprovação)

**Files:**
- Create: `scripts/mascot-board.tsx` (gera HTML estático, fora do bundle)
- Modify: `package.json` (script `"mascot:board": "tsx scripts/mascot-board.tsx"`)

- [ ] **Step 1:** script renderiza com `renderToStaticMarkup`, injetando o CSS de `mascot-themes.css` (cada mascote dentro de `<div data-mascot="<id>">`): os 24 de `MASCOTS` em 120 px; Bolha e Topete em todos os humores de `MascotMood`; Bolha e Topete com `season` Natal e `weather` rain/cold; tamanhos 30/60/240; os ícones da Task 4 quando existirem. Saída: `prancha-mascote-3d.html` na raiz (no .gitignore) e cópia em `/mnt/project-files/icones-app/` e `C:\Users\ferna\Desktop\WebCode\Projetos\bubbly\icones-app\`.
- [ ] **Step 2:** print com Playwright e conferência visual contra B2/T3 da prancha v2.
- [ ] **Step 3:** **parar e mandar ao Fernando**. Só seguir com o ok dele (ajustes de valor voltam ao Task 1/2).

### Task 4: Ícones no enquadramento Espiando

**Files:**
- Create: `src/components/brand/AppIconArt.tsx`
- Modify: `scripts/icons.tsx`, `scripts/app-icons.tsx`
- Regenerar: `src/app/icon.png`, `src/app/apple-icon.png`, `public/icons/icon-{192,512,maskable-512}.png`, `public/icons/icon-topete-{192,512,maskable-512}.png`, `public/icons/apple-icon-topete.png`, `mobile/assets/icon-*.png`

**Interfaces:**
- Produces: `AppIconArt({ kind, size, safe }: { kind: "bolha" | "topete"; size: number; safe?: boolean }): JSX.Element` — SVG quadrado, fundo branco, `<Mascot kind size season={null} />` dentro de `<g transform>`. Enquadramentos (grade 480) copiados da prancha v2: Bolha `translate(270 318) rotate(-16) scale(1.55) translate(-240 -262)`, Topete `translate(262 300) rotate(-14) scale(1.7) translate(-240 -240)`. `safe` (maskable e foreground adaptativo) usa escala 0.8 do enquadramento para os olhos caberem no círculo.

- [ ] **Step 1: Teste** em `tests/unit/mascot-3d.test.tsx`: `AppIconArt` Bolha contém `fill="#fff"` no fundo e `rotate(-16`; Topete contém `#E8B931`.
- [ ] **Step 2:** rodar → FAIL; implementar; rodar → PASS.
- [ ] **Step 3:** scripts passam a usar `AppIconArt`; `icons.tsx` ganha a lista do Topete (mesmos tamanhos dos arquivos `icon-topete-*` atuais; aba `icon.png` 64 px continua só o mascote sem fundo). Splash não muda. Rodar `pnpm icons` e `pnpm icons:app`; conferir os PNGs na prancha da Task 3.
- [ ] **Step 4:** commit `feat(marca): ícones do app no estilo Espiando 3D`.

### Task 5: Verificação, ficha e PR

- [ ] `pnpm typecheck && pnpm lint && pnpm test` e `pnpm test:e2e tests/e2e/install.spec.ts tests/e2e/barbearia-login.spec.ts` → tudo verde.
- [ ] Atualizar `docs/modulos/marca-ui.md`: 3D no desenho base (filtros, `flat`, < 40 px), fio dourado do Topete, `AppIconArt` e como regenerar ícones.
- [ ] Commit, push em `claude/project-thread-8crsul`, PR rascunho → review por um Sonnet novo → merge (autorizado) e avisar que as lojas precisam de build nova para o ícone novo.

---

## Adendo 04/12 18:15 (pedido do Fernando, prancha v2 aprovada por ele ao pedir a troca)

"Trocar todas as imagens do projeto inteiro dos mascotes para a nova versão" + "para o público masculino retirar a bochecha com cor, isso é mais para feminino".

### Task 1b: Sem bochecha nos mascotes masculinos
- Modify: `src/components/brand/Mascot.tsx` (os dois `<circle ... fill=url(#${id}c)>` das bochechas). Regra: não desenhar quando `MASCOTS.find(m => m.id === kind)?.group === "masculino"` (Topete, Barba, Boné, Coque, Fone, Óculos). Bolha, feminino e animais continuam com bochecha. Enfeites de data na camada `face` não mudam.
- Test (`tests/unit/mascot-3d.test.tsx`): `masculinos sem bochecha` — para cada id do grupo masculino o markup não contém `${id}c)` usado em `<circle cx="172"`; Bolha e `cachos` contêm.

### Task 4 (ampliada): todas as imagens fixas de mascote
Além dos ícones da Task 4 original:
- `site/public/apple-touch-icon.png`, `site/public/icon-192.png`: mesmo ícone Bolha Espiando (gerar no `scripts/icons.tsx`).
- `public/og.png`, `site/public/og.png`: se tiverem mascote, regenerar com o 3D mantendo layout/texto/tamanho (conferir abrindo a imagem; se não tiver mascote, não mexer).
- `site/public/barbearia.html`: os SVG embutidos (figuras `data-mascot` barba, topete, bone, gorila, topete2, bone2) foram gerados do `Mascot` antigo. Regenerar com `renderToStaticMarkup(<Mascot kind=... mood=... size=... />)` e `identifierPrefix` igual ao atual (`barba-`, `topete-`, `topete2-`...), mantendo `viewBox`, humor (olhos `happy` como hoje), `class="mascot-look"` e o CSS/animação da página. Criar `scripts/site-mascots.tsx` (`pnpm site:mascots`) que reescreve só esses `<svg>` entre marcadores, para repetir no futuro.
- `site/public/js/bolha.js`: porte à mão do 3D (corpo 3 tons, sombra interna/luz rebatida/drop shadow, brilho macio, olhos de vidro) **mantendo** as classes `.lobe .lobe-N`, `.shine`, `.face`, `.eyes`, `.eye`, `.mouth`, `.mouth-open` e o `viewBox`/`overflow` atuais, porque as animações GSAP do `index.html` dependem delas. Filtros com id prefixado por `p`. Conferir o topo do site (`python3 -m http.server -d site/public 8080` + print) parado e após rolar.
- Não mexer: `public/splash/*` (só lavanda), `site/public/video/*.jpg` (quadros dos reels), `mobile/android|ios` (gerados por `npm run assets` no PC, deixar instrução no PR).
- Scripts de ícone precisam de `tsx --require ./scripts/ignore-css.cjs` (como o `mascot:board`).
