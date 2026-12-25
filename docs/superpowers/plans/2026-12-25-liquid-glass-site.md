# Liquid Glass no site: plano

> Executar com superpowers:executing-plans, na própria sessão, sem segundo revisor (regra do projeto).

**Goal:** quatro trocas aprovadas, vistas só com `?vidro=1`.
**Architecture:** `js/vidro-liga.js` decide e carrega `css/vidro.css` + `js/vidro.js` (gerado de `site/src/vidro/entrada.tsx` por `scripts/site-vidro.mjs`, com o motor e o selo da biblioteca do app).
**Spec:** docs/superpowers/specs/2026-12-25-liquid-glass-site-design.md

- [x] 1. `vidro-liga.js` em todas as páginas de venda, antes de `paginas.js`. Teste: sem o parâmetro nada carrega; `1` liga e fica; `0` desliga.
- [x] 2. `site-vidro.mjs` + `entrada.tsx`: botões, perguntas, selo. Teste: arquivo igual à fonte, tamanho, texto do selo por data.
- [x] 3. Arrastar com o mouse em `paginas.js`, só com o vidro.
- [x] 4. Conferir no navegador (320 a 1440 px), fotos, README do site, ficha.
