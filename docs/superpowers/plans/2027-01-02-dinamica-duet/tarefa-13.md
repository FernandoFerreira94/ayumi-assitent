# Tarefa 13: aba laranja

**Files:** criar `src/features/duet/Gaveta.tsx`; modificar `NextDrawer.tsx`/`drawer.ts` (reusar a lista), `(app)/agenda/page.tsx` (sem a lingueta antiga no duet), `(app)/layout.tsx`, `duet.css`, `ajuda-acoes`; testar em `tests/unit/duet-gaveta.test.tsx`.

**Consumes:** `loadDrawer`, `loadPendencias`, `PendenciasBoard`, `falar`.

**Produces:** `abrirGaveta(aba?: "pendencias" | "proximos")`, `<GavetaDuet pendencias={number} />`.

- [ ] **Teste:** aba mostra o número, "9+" acima de 9, e fica estreita e lilás sem pendência; aparece só nas telas da barra; some com o campo em foco ou com folha aberta; toque abre em Pendências quando há, senão em Próximos; os dados só são pedidos ao abrir, com esqueleto e com erro que permite tentar de novo; Esc e arrastar para a direita fecham; foco volta para a aba.
- [ ] **Medidas:** aba 20x168 (17 sem pendência), a 24% do alto, arrastável na vertical e lembrada no aparelho; área de toque de 44 px. Gaveta pela `ui/Gaveta` (vaul, direita).
- [ ] Resolver a última pendência: mascote comemora e a aba murcha.
- [ ] Commit: `feat(duet): aba laranja com pendências e próximos`.
