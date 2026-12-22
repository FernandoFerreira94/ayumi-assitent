# Tarefa 9: fluidez, acessibilidade, celular real e documentação

**Arquivos**
- Modificar: `scripts/site-conferir.mjs`, `site/README.md`, `docs/modulos/marca-ui.md` e o que as medições pedirem

**Páginas:** início, barbearia e as nove novas (11).

- [ ] **Passo 1: medir.** Lighthouse celular nas 11 páginas: LCP ≤ 2,5 s, CLS ≤ 0,05, acessibilidade ≥ 95. Quadros por segundo com processador 4x mais lento na rolagem inteira (`fonte-site-3d/perf.cjs`): ≥ 50. No início e na barbearia, comparar com a main: LCP no máximo 0,2 s pior. Se a main já passar de 2,5 s, vale só a comparação.
- [ ] **Passo 2: se estourar,** nesta ordem, medindo a cada mudança: canvas no celular de 2x para 1,5x; sombra desligada em lugar menor que 520 px; retratos do início desenhando um quadro sim, um não.
- [ ] **Passo 3: acessibilidade.** axe nas 11 páginas sem violação séria ou crítica nas seções novas; teclado do início ao fim; botões de cor com nome para o leitor de tela; alvo de toque ≥ 44 px; texto a 200% e tela de 320 px sem corte.
- [ ] **Passo 4: revisão visual** com a skill `webcode-design-review` em 390 e 1440 px. Corrigir o que for alto ou médio.
- [ ] **Passo 5: documentação.** `site/README.md`: páginas geradas, ordem dos comandos (`pnpm site:mascots`, `pnpm site:3d`, `pnpm site:paginas`) e a regra de não editar HTML gerado à mão. `marca-ui.md`: mudou `mascot-themes.css` ou `Mascot.tsx`, rode os três.
- [ ] **Passo 6:** `pnpm typecheck && pnpm lint && pnpm test && pnpm site:conferir` → tudo passa. `graphify update .`
- [ ] **Passo 7:** commit `docs(site): páginas geradas e mascotes 3D`. Abrir o **PR 2** em rascunho, com fotos.
- [ ] **Passo 8: celular de verdade.** Servir na rede local e pedir ao Fernando para rolar o início e `/barbearia` inteiros em um iPhone e um Android. Juntar só com o OK dele; o deploy é automático.
- [ ] **Passo 9: depois de publicar,** `node scripts/site-conferir.mjs --url https://bubbly.app.br` → passa. O envio do `sitemap.xml` no Search Console é do Fernando: mandar o link e o passo a passo.
