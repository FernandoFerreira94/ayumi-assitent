# Tarefa 8: seções novas na barbearia

**Arquivos**
- Modificar: `site/public/barbearia.html`, `scripts/site-paginas.mjs`, `scripts/site-conferir.mjs`
- Teste: `tests/unit/site-barbearia.test.ts`

**Interfaces**
- Consome: `secaoCena(p)` (id `cena`), `secaoDia(p, "sexta")` e `secaoCaderno(p)` (id `caderno`) com `PROFISSOES.barbearia`.
- Marcador: `<!--parte:barbearia-->…<!--/parte:barbearia-->` logo antes de `#passos`, depois de tudo o que hoje faz parte da cena do Topete.

- [ ] **Passo 1: testes que falham**

```ts
it("as novas entram antes dos três passos e nada sai", () => {
  const ids = [...doc.querySelectorAll("main > section[id]")].map((s) => s.id);
  const i = ids.indexOf("cena");
  expect(ids.slice(i, i + 4)).toEqual(["cena", "sexta", "caderno", "passos"]);
  expect(ids).toEqual(expect.arrayContaining(["hero", "passos", "recursos", "reels", "planos", "duvidas", "fim"]));
});
it("o topo e os mascotes de hoje continuam", () => {
  expect(doc.querySelector("h1")!.textContent).toBe("Cadeira cheia. Agenda sem furo.");
  for (const m of ["barba", "topete", "bone", "gorila", "topete2", "bone2"]) expect(html).toContain(`<!--mascot:${m}-->`);
});
it("o dia tem o nome certo e o Topete junto", () => {
  expect(doc.querySelector("#sexta h2")!.textContent).toBe("Uma sexta de cadeira cheia");
  expect(doc.querySelector('#sexta [data-r3="topete"] svg')).not.toBeNull();
});
```

- [ ] **Passo 2:** rodar e ver falhar.
- [ ] **Passo 3:** gerar as seções. O título da cena é `<h2>`: "Dia normal ou sexta à noite, a cadeira não para." Os dois botões mudam o ritmo do poste e da tesoura; a cadeira só balança e o Topete pula. As seções novas não repetem "Testar grátis".
- [ ] **Passo 4:** repetir para `/barbearia` os Passos 5 e 6 da Tarefa 7: os links de `.seg-nav` param a até 120 px do topo da seção, e a cena do Topete tem a mesma composição da main em 0%, 25%, 50%, 75% e 100% do trecho preso.
- [ ] **Passo 5:** no `site-conferir.mjs`, rolar `#sexta` de ponta a ponta tirando fotos do mascote a cada 100 ms: a base dele sobe e desce pelo menos 3 vezes.
- [ ] **Passo 6:** `pnpm vitest run tests/unit/site-` e `pnpm site:conferir barbearia` → passa.
- [ ] **Passo 7:** commit `feat(site): cena da cadeira, dia e comparação na barbearia`.
