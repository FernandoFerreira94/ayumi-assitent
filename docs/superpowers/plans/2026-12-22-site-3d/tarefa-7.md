# Tarefa 7: seções novas no início

**Arquivos**
- Modificar: `site/public/index.html`, `scripts/site-paginas.mjs`, `scripts/site-conferir.mjs`
- Teste: `tests/unit/site-inicio.test.ts`

**Interfaces**
- Consome: `secaoProfissoes()` (id `profissoes`), `secaoTexto(texto)` (id `texto`), `secaoFuncoes()` (id `funcoes`) da Tarefa 3 e `ligarPagina` da Tarefa 4.
- Marcadores: `<!--parte:profissoes-->…<!--/parte:profissoes-->` entre `#hero` e `#dia` (profissões e texto) e `<!--parte:funcoes-->…<!--/parte:funcoes-->` entre `#extras` e `#reels`.

- [ ] **Passo 1: testes que falham**

```ts
it("tudo de hoje no lugar, com as novas no meio", () => {
  expect([...doc.querySelectorAll("main > section")].map((s) => s.id)).toEqual(
    ["hero", "profissoes", "texto", "dia", "passos", "recursos", "funcoes", "reels", "planos", "duvidas", "sobre", "fim"]);
});
it("continua com um h1 só, o de hoje", () => {
  expect([...doc.querySelectorAll("h1")].map((h) => h.textContent)).toEqual(["A Bolha lembra. Você só atende."]);
});
it("as animações de hoje continuam", () => {
  for (const id of ["fx", "bw", "spin", "ph", "cap", "feed", "mini", "week", "be"]) expect(doc.getElementById(id), id).not.toBeNull();
  for (const s of ["gsap.min", "ScrollTrigger.min", "lenis.min", "bolha", "planos", "stories"]) expect(html).toContain(`src="/js/${s}.js`);
});
it("seis mascotes levam às seis páginas", () => {
  expect([...doc.querySelectorAll("#profissoes a[data-mascot]")].map((a) => a.getAttribute("href"))).toEqual(
    ["/unhas", "/cabelo", "/cilios-e-sobrancelhas", "/estetica", "/barbearia", "/equipes"]);
});
```

- [ ] **Passo 2:** rodar e ver falhar.
- [ ] **Passo 3:** pôr os marcadores e gerar. O título de `#profissoes` é `<h2>`. Os mascotes, sem bolha em volta, ficam ao redor do título no computador e em duas colunas no celular, como na prancha.
- [ ] **Passo 4:** carregar `lugar3d.js` e `paginas.js` depois do script atual da página, que não muda. Quando as fontes carregarem, chamar `ScrollTrigger.refresh()`.
- [ ] **Passo 5: conferir com a rolagem suave.** No `site-conferir.mjs`: clicar em cada link de `.seg-nav` e, com a rolagem parada, o topo da seção fica a até 120 px do topo da janela.
- [ ] **Passo 6:** tirar fotos de `#hero` e `#dia` na main e no worktree, nos mesmos pontos (0%, 25%, 50%, 75% e 100% de cada trecho preso, vídeo pausado) → mesma composição.
- [ ] **Passo 7:** `pnpm vitest run tests/unit/site-` e `pnpm site:conferir index` → passa.
- [ ] **Passo 8:** commit `feat(site): escolha da profissão e funções no início`.
