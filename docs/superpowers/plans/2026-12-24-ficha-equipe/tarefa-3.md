# Tarefa 3: E2e, documentação e verificação

**Files:**
- Modify: `tests/e2e/equipe.spec.ts`
- Modify: `docs/modulos/equipe/recursos-e-telas.md`, `docs/modulos/equipe/por-profissional.md`, `docs/modulos/clientes/por-profissional.md`, `src/features/suporte-ia/guia/equipe.ts`

- [ ] **Passo 1: ajustar o e2e de Equipe.**
  - "Atendimentos nos últimos 6 meses" (duas vezes) vira a espera por `sheet.getByRole("list", { name: "Cadastro" })`.
  - "Convidar Acesso ao app" vira `getByRole("button", { name: /Reenviar convite|Convidar/ })`.
  - "Clientes dela" (duas vezes): tocar em "Abrir Clientes" e usar a região "Clientes".
- [ ] **Passo 2: acrescentar um e2e**, "celular: Esc no Mais fecha só o menu, e o nome longo não alarga a ficha". Em 360 × 740: criar a pessoa com `salaoComBia`, gravar pelo `sql` do teste um `display_name` de 60 caracteres sem espaços, abrir a ficha e tocar em "Mais". Depois de Esc, `getByRole("menu")` some e a ficha continua visível. Por fim, `document.documentElement.scrollWidth <= 360` e, no `data-testid="team-sheet-scroll"`, `scrollWidth <= clientWidth`.
- [ ] **Passo 3:** `pnpm test:e2e tests/e2e/equipe.spec.ts tests/e2e/fechamento.spec.ts --trace off`, com o Postgres `_test` descrito em `AGENTS.md`. Esperado: tudo passa.
- [ ] **Passo 4: capturas** da ficha em 360, 768 e 1280 px, com a pessoa sozinha, com movimento e convidada. Compare com a prancha e anexe ao PR.
- [ ] **Passo 5: documentação.** Em `recursos-e-telas.md`, troque o texto de "Perfil" pelo novo comportamento, no lugar do antigo. Nas duas fichas por profissional, o bloco de clientes agora abre pela linha "Clientes". No guia do suporte, "Ela saiu da equipe" passa a dizer: abra a pessoa, toque em "Mais" e em "Desativar".
- [ ] **Passo 6: verificação final**, uma vez: `pnpm typecheck && pnpm lint && pnpm test`. Depois, `graphify update .`.
- [ ] **Passo 7:** `git add tests docs src/features/suporte-ia && git commit -m "test(equipe): ficha nova no e2e e na documentação"`, `git push` e atualizar o PR. Avise que o merge publica sozinho e que não há migration.
