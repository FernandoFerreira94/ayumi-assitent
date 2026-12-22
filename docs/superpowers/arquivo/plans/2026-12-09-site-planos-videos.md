# Site: planos (guiada + tabela) e vídeos (Stories) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar a seção `#planos` (carrossel de 4 cartões) por escolha guiada + tabela de comparação, e a seção `#reels` (carrossel 3D preso no scroll) por um player no formato Stories, no salão e na barbearia.

**Architecture:** HTML estático em `site/public` (sem build). Os preços continuam escritos no HTML por `scripts/site-planos.mjs` a partir do `plans.json` (`data-price`, `data-plan`). O JS novo é vanilla, um arquivo por seção (`js/planos.js` reescrito e `js/stories.js` novo), e as peças visuais imitam as do app com os tokens de `css/site.css`.

**Tech Stack:** HTML/CSS/JS vanilla, Node (script de preços), Vitest (`tests/unit/site-planos.test.ts`), Playwright (e2e do site, se existir; senão a conferência é manual no navegador).

**Spec:** `docs/superpowers/arquivo/specs/2026-12-09-site-planos-videos-design.md`

**Base:** branch nova `claude/site-planos-stories` a partir de `claude/empresa-em-breve` (PR 411), porque os dois mexem em `site-planos.mjs`, `index.html` e `planos.js`. Rebase na main depois do merge do 411.

## Global Constraints
- Preço só vem do `plans.json` via `data-price` / `data-plan`. Nenhum "R$" digitado no HTML.
- Botão por plano: `available` true → `Contratar` com `href = data-base + &plano=<id>&ia=0&periodo=m`; false → `Em breve` com `aria-disabled="true" tabindex="-1"` e sem href (já implementado no PR 411, e vale para todo `<a data-plan>`).
- Título dos vídeos: "Um dia inteiro com a Bubbly." Na barbearia, o tom e o texto ficam no masculino ("Atendo sozinho").
- Tokens: `--primary`, `--primary-text`, `--soft`, `--line`, `--muted`, `--fg`; botão `.btn .btn-tint`; alvo de toque ≥ 44px; foco visível (`:focus-visible` do site.css).
- Sem dependência nova. Cache: subir `?v=` de `home.css`, `planos.js` e incluir `stories.js?v=1`.
- `node scripts/site-planos.mjs --check` tem de passar (o CI usa o teste equivalente).

## Review Focus
- Sem JS: o cartão do Individual mensal fica visível, a tabela e a lista mostram preço e link, e nenhum bloco fica escondido sem jeito de abrir. Teste: no Task 1, `cartão do Individual não começa hidden` e `tabela tem as 4 linhas/colunas com data-price`.
- Mensal ↔ Anual: o preço do cartão **e** da tabela trocam juntos, e o link do Contratar leva `periodo=a`. Conferido no Task 2 (navegador) com o link lido via JS.
- Plano "Em breve" escolhido no seletor (Tenho equipe → 2 a 3): o cartão mostra "Em breve" desabilitado e a chave da Agenda automática não monta link. Teste no Task 1 (HTML) e conferência no Task 2.
- Vídeo fora da tela não toca nem gasta dados (`preload="none"` nos que não estão ativos, pausa via IntersectionObserver), e `prefers-reduced-motion` não troca sozinho. Conferência no Task 3.
- Toque rápido duas vezes no Stories não pula dois vídeos nem deixa a barrinha travada (o timer é reiniciado a cada troca). Conferência no Task 3.

---

### Task 1: Marcação da nova seção de planos (salão e barbearia) + teste do HTML

**Files:**
- Modify: `site/public/index.html` (bloco `<section ... id="planos">`, hoje entre as linhas ~173 e ~260)
- Modify: `site/public/barbearia.html` (bloco `#planos`, ~177–264)
- Modify: `site/public/css/home.css` (trocar as regras `.plans`, `.pgrid`, `.plan`, `.carnav`, `.dots`, `.arr`, `.free`, `.addon`, `.lim` pelas novas)
- Test: `tests/unit/site-planos.test.ts`

**Interfaces:**
- Produces (contrato com o Task 2, por atributo):
  - `#planos[data-period="m|a"]`; botões `[data-p="m|a"]` dentro de `.per[role=radiogroup]` com `role="radio"` e `aria-checked`.
  - `.who[role=radiogroup]` com `button[role=radio][data-who="solo|team"]`; `.sizes[role=radiogroup]` (com `hidden` quando solo) e `button[role=radio][data-size="empresa_2_3|empresa_4_6|empresa_7_10"]`.
  - 4 `article.plan[data-plan-id="<id>"]`; só `individual` sem `hidden`. Dentro de cada um: preços em `.pm` (mensal) e `.pa` (anual) com `data-price`; `button[role=switch][data-ia][aria-checked]`; `a[data-plan][data-base]`.
  - `table.cmp` (desktop) e `ul.cmp-list` (celular), com `a[data-plan]` por plano e preços `.pm`/`.pa`.
  - `details.all` com recursos, limites e pacotes (`data-price="pack.500"`, `pack.1000`, `extra`).

- [ ] **Step 1: Escrever os testes que falham** em `tests/unit/site-planos.test.ts`, dentro do `for (const page of PAGES)`:
  - `"seção de planos sem carrossel nem mascote"`: `expect(html).not.toMatch(/class="pgrid"|class="carnav"|class="dots"/)` e, dentro do trecho de `#planos`, sem `<svg viewBox="0 0 100 90"`.
  - `"cartão do Individual não começa hidden e os do Empresa sim"`: regex em `data-plan-id="individual"[^>]*>` sem `hidden`; nos outros 3, com `hidden`.
  - `"tabela e lista têm os 4 planos com preço do plans.json"`: dentro de `<table class="cmp"` e de `<ul class="cmp-list"`, 4 ocorrências de `data-plan="` e `data-price="empresa_7_10.month"[^>]*>R\$ 359,90<`.
  - `"Agenda automática é switch com aria-checked"`: `role="switch"[^>]*data-ia[^>]*aria-checked="false"` aparece 4 vezes.
  - Ajustar o teste existente `class="plan[ "]` → contar `data-plan-id="` = 4.
- [ ] **Step 2: Rodar** `npx vitest run tests/unit/site-planos.test.ts`. Esperado: FAIL nos novos.
- [ ] **Step 3: Escrever a marcação** nas duas páginas, seguindo o spec e a prancha (proposta A com a tabela da C). Os textos do cartão vêm da prancha (`bullets()` em `prancha-site-planos.html`). Na barbearia: "Atendo sozinho", "Para o barbeiro que atende sozinho", "Aviso de retorno do corte", `data-base` com `&amp;seg=barbearia`. CSS novo em `home.css` imitando o app: radiogroup rounded-full com fundo `--soft` e ativo `--primary`; linhas de rádio com `border-radius:16px`, borda `--line`, marcada com `border-color:var(--primary);background:var(--soft)`; switch 44×26 igual ao `Switch` do app; cartão com `border-radius:24px`, borda `--line` e destaque com borda de 2px em `--primary`; tabela com a coluna do Empresa 2 a 3 em `--soft`. Visibilidade: `#planos[data-period="m"] .pa{display:none}` e o inverso. Abaixo de 820px a `table.cmp` some e a `ul.cmp-list` aparece; acima, o contrário.
- [ ] **Step 4: Rodar** `node scripts/site-planos.mjs` e depois `npx vitest run tests/unit/site-planos.test.ts`. Esperado: PASS e `--check` limpo.
- [ ] **Step 5: Commit** `feat(site): seção de planos com escolha guiada e tabela`.

### Task 2: `js/planos.js` para a escolha guiada

**Files:**
- Modify (reescrever): `site/public/js/planos.js`
- Modify: `site/public/index.html`, `site/public/barbearia.html` (`planos.js?v=3`)

**Interfaces:**
- Consumes: o contrato de atributos do Task 1.
- Produces: nada para outros tasks.

- [ ] **Step 1: Implementar** com estado `{ period: "m"|"a", who: "solo"|"team", size: PlanId, ia: Record<PlanId, boolean> }`:
  - Período → `#planos.dataset.period`, `aria-checked` nos rádios e o link de todo `a[data-plan]:not([aria-disabled])` = `data-base + "&plano=" + id + "&ia=" + (ia[id]?1:0) + "&periodo=" + period` (com `&` normal: é `href` via DOM).
  - Who/size → mostra só o `article.plan` da escolha (`hidden` nos outros) e `.sizes.hidden = who === "solo"`.
  - Switch `data-ia` → alterna `aria-checked` e refaz o link do próprio cartão.
  - Teclado nos radiogroups: setas movem a seleção (como no app), Tab entra no marcado.
- [ ] **Step 2: Conferir no navegador** (`python -m http.server` em `site/public`, salão e barbearia, 390px e 1440px): trocar Mensal/Anual muda o cartão e a tabela juntos; Tenho equipe → 4 a 6 mostra o cartão certo com "Em breve"; o link do Individual com a chave ligada termina em `ia=1&periodo=a`; nenhum erro no console. Tirar prints de celular e desktop.
- [ ] **Step 3: Commit** `feat(site): planos.js para escolha guiada, período e Agenda automática`.

### Task 3: Seção de vídeos no formato Stories (salão e barbearia)

**Files:**
- Create: `site/public/js/stories.js`
- Modify: `site/public/index.html` (`<section id="reels">` ~164–171; apagar o bloco GSAP "reels: trilho horizontal com giro 3D", ~445–451; incluir `<script src="/js/stories.js?v=1" defer>`)
- Modify: `site/public/barbearia.html` (nova `<section id="reels">` antes de `#planos`, com os mesmos 3 vídeos, e o link "Vídeos" no menu `seg-nav` se ele existir lá)
- Modify: `site/public/css/home.css` (trocar `#reels`, `.track`, `.rc` pelas regras novas)
- Test: `tests/unit/site-planos.test.ts` (no mesmo `for` das páginas, porque é o teste do HTML do site)

**Interfaces:**
- Marcação: `section#reels` > `.st-copy` (eyebrow, `h2` "Um dia inteiro <span>com a Bubbly.</span>", frase, `ol.st-list` com `button[data-i="0..2"][aria-current]`) + `.st-phone` > `.st-bars` (3 `i`) + 3 `figure.st-item[data-i]` (só o 0 sem `hidden`), cada uma com `<video muted loop playsinline preload="none" poster>` e `figcaption` (título e frase), + `button.st-prev` / `button.st-next` (aria-label "Vídeo anterior" / "Próximo vídeo").

- [ ] **Step 1: Teste que falha**: `"vídeos em Stories, sem trilho 3D, título Bubbly"`: `not.toMatch(/id="track"|class="rc"/)`, `toContain("Um dia inteiro <span>com a Bubbly.</span>")`, 3 `figure class="st-item"`. Para o `index.html`, também `not.toContain("trilho horizontal com giro 3D")`.
- [ ] **Step 2: Rodar** e ver FAIL.
- [ ] **Step 3: Marcação e CSS** conforme o spec: no celular, o telefone na largura toda (`aspect-ratio:9/16`, `max-height:80svh`); no desktop, grid `1fr 320px`.
- [ ] **Step 4: `stories.js`**: `show(i)` mostra a figura i, pausa as outras, toca a atual (`play().catch(()=>{})`), reinicia a barrinha (CSS `animation` em `.st-bars i.now b` com a duração de 6 s via `--dur`) e agenda `setTimeout(next, 6000)` cancelando o anterior; `ended` não existe com `loop`, então o tempo manda. IntersectionObserver (threshold 0.4): fora da tela pausa e limpa o timer, dentro retoma `show(atual)`. `prefers-reduced-motion`: sem autoplay e sem timer (só toque e lista). Teclas ← → quando o foco está na seção.
- [ ] **Step 5: Rodar o teste** (PASS) e **conferir no navegador** (390px e 1440px, nas duas páginas): a página rola normal; toque à direita avança; dois toques rápidos avançam só dois e a barrinha acompanha; fora da tela o vídeo para; nenhum erro no console. Prints.
- [ ] **Step 6: Commit** `feat(site): vídeos no formato Stories, sem scroll preso`.

### Task 4: Fechamento

**Files:** `site/README.md`, `docs/modulos/assinatura.md` (linha do site), `docs/modulos/marca-ui.md` se citar o carrossel.

- [ ] **Step 1:** Atualizar o README do site (seções `#planos` e `#reels`, `stories.js`) e as fichas.
- [ ] **Step 2:** `pnpm typecheck`, `pnpm lint`, `npx vitest run tests/unit`, `node scripts/site-planos.mjs --check`, e `graphify update .`. Esperado: tudo verde.
- [ ] **Step 3:** Commit, push, PR em draft com os prints de celular e desktop do salão e da barbearia.
