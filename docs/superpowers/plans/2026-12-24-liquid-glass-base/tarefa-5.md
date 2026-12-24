### Task 5: Conferência final

**Files:**
- Create: `tests/e2e/vidro.spec.ts`
- Modify: `docs/modulos/marca-ui.md`, `docs/modulos/admin.md`, `playwright.config.ts` (só o `testMatch` do projeto `desktop`)

O servidor de teste sobe com `ADMIN_USER_IDS=e2e-admin`; o spec cria a sessão desse usuário como `admin.spec.ts` faz, com salão e entrada feitos.

- [ ] **Step 1: E2E**
  - `conta comum não baixa o motor`: abre `/agenda` e `/planos`; `[data-glass-host]` tem 0 elementos e nenhuma resposta `.js` contém o texto `liquid-glass`.
  - `conta admin tem as três peças`: `/planos` com `.abas-vidro`; barra com `data-glass-host`; clicar em "Pacotes" troca o painel; axe sem violação séria.
  - `celular em modo escuro continua claro`: `page.emulateMedia({ colorScheme: "dark" })`; a cor calculada do texto do aviso é a de `--fg`.
  - `sem WebGL2 a barra continua legível`: `addInitScript` faz `getContext("webgl2")` devolver `null`; o fundo calculado do `.tab-pill` não é transparente.
- [ ] **Step 2:** `pnpm test:e2e tests/e2e/vidro.spec.ts --trace off` → PASS, sem violação de CSP (a fixture já confere)
- [ ] **Step 3:** Prints da conta admin em 390 px e 1440 px (Planos, Painel com aviso, três avisos em lista), comparados com as pranchas.
- [ ] **Step 4:** Medir a rolagem do Painel com 30 agendamentos, com e sem vidro, em CPU 4x mais lenta. Registrar os números no PR. Se um quadro passar de 50 ms com frequência, avisar antes de pedir o merge.
- [ ] **Step 5:** Fichas: em `marca-ui.md`, onde mora o vidro e a regra de não editar o kit; em `admin.md`, `LIQUID_GLASS` (`off`, `all`, vazio).
- [ ] **Step 6:** `pnpm typecheck && pnpm lint && pnpm test`, e2e inteiro e `graphify update .`
- [ ] **Step 7:** Commit, push e PR pronto para revisão. Roteiro do iPhone no PR: rolar a agenda, trocar de aba, concluir e desfazer, três avisos seguidos, app aberto com o celular no modo escuro.
