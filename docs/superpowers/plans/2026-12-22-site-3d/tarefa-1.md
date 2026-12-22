# Tarefa 1: motor 3D no repositório

**Arquivos**
- Criar: `site/src/3d/m3d.js`, `site/src/3d/scenes3d.js`, `site/src/3d/entry.js`, `scripts/site-3d.mjs`, `site/public/js/lugar3d.js`, `site/public/js/m3.js` (gerado)
- Modificar: `package.json` (`"site:3d": "node scripts/site-3d.mjs"`; `three` 0.188.0 e `esbuild` 0.28.2 em `devDependencies`, versão exata), configuração do ESLint (ignorar `site/public/js/m3.js`)
- Teste: `tests/unit/site-3d.test.ts`

**Interfaces**
- Consome: `Projetos/bubbly/fonte-site-3d/src/{m3d,scenes3d,entry}.js`.
- Produz:
  - `buildBundle(): Promise<string>` em `scripts/site-3d.mjs`. O script aceita `--check`: sai com 1 se `m3.js` estiver diferente.
  - `window.M3.slot(el, build, opcoes) → { kill(), opt(i), hover(), roll, dirty } | null` e `window.M3.scenes` (já existem na fonte).
  - `window.lugar3d(el, montar: (M3) => { kill(): void } | null) → () => void`: observa `el`, baixa `/js/m3.js` uma única vez quando ele está a 300 px da tela, chama `montar` e devolve a função que desliga.

**Marcas no HTML:** `data-p3="<mascote>"` (retrato), `data-s3="<cena>"` (cena), `data-r3="<mascote>"` (acompanha o dia). Dentro de cada um fica o SVG do mascote. O motor põe a classe `on3` ao desenhar o primeiro quadro; o CSS só esconde o SVG com `on3`.

- [ ] **Passo 1: testes que falham**

```ts
// @vitest-environment node
it("m3.js está igual ao gerado pela fonte", async () => {
  expect(readFileSync("site/public/js/m3.js", "utf8")).toBe(await buildBundle());
}, 60_000);
it("comprimido, fica abaixo de 230 KB", () => {
  expect(gzipSync(readFileSync("site/public/js/m3.js")).length).toBeLessThan(230 * 1024);
});
it("a cadeira não dá volta completa e o mascote vai aos pulos", () => {
  const s = readFileSync("site/src/3d/scenes3d.js", "utf8");
  const barbearia = s.slice(s.indexOf("\nbarbearia(S){"), s.indexOf("\nequipes(S){"));
  const roll = s.slice(s.indexOf("\nroll(k)"), s.indexOf("\nunhas(S){"));
  expect(barbearia).not.toContain("base+=Math.PI*2");
  expect(roll).toContain("m.hop(2.8)");
  expect(roll).not.toContain("rotation");
});
```

- [ ] **Passo 2:** `pnpm vitest run tests/unit/site-3d.test.ts` → falha (arquivos não existem).
- [ ] **Passo 3:** copiar a fonte e escrever `scripts/site-3d.mjs` com `esbuild.build({ bundle: true, minify: true, format: "iife", target: "es2022", write: false, legalComments: "none" })`.
- [ ] **Passo 4:** em `m3d.js`, tratar perda de contexto: em `webglcontextlost`, `preventDefault()`, marcar `bad = true` e tirar `on3` de todos os lugares; em `webglcontextrestored`, `bad = false`, `S.n = 0` e `S.dirty = true` em cada um (o `on3` volta no primeiro quadro).
- [ ] **Passo 5:** escrever `lugar3d.js`. Não baixa o 3D com `navigator.connection?.saveData`. Se o script falhar ou `slot` devolver `null`, não faz nada: o SVG continua. Com reduzir movimento baixa normalmente, porque o motor já desenha um quadro parado.
- [ ] **Passo 6: conferir no navegador** com uma página de teste no scratchpad, servida com a CSP do `Caddyfile`, com um `data-p3="bolha"` abaixo da dobra. Esperado: `m3.js` só é pedido ao rolar; `WEBGL_lose_context.loseContext()` faz o SVG voltar; nenhum erro de CSP ou de página no console.
- [ ] **Passo 7:** `pnpm vitest run tests/unit/site-3d.test.ts && pnpm lint` → passa.
- [ ] **Passo 8:** commit `feat(site): motor 3D dos mascotes carregado sob demanda`.
