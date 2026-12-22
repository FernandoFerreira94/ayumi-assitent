# Android na Play Store Implementation Plan

> **Nota (22/12, decisão do Fernando):** o selo saiu do topo e da chamada final do site (fica só no rodapé) e `loja.js`/`data-loja` foram removidos: Entrar e Testar grátis seguem para a login. Na login o selo foi para o fim da página. Os passos abaixo são o histórico; vale o desenho em `specs/2026-12-22-android-play-store-design.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Levar quem usa Android ao app da Play Store e avisar quando o app instalado estiver antigo demais.

**Architecture:** O servidor decide pela identificação do navegador se a login mostra a tela "Baixe o Bubbly"; o cliente só guarda a escolha de continuar. No site estático, um script pequeno troca o destino dos links marcados. A versão mínima da loja é uma constante no código web, comparada com a versão que o app informa.

**Tech Stack:** Next.js 16 (App Router), React 19, Tailwind 4, vaul, Capacitor 8 (`@capacitor/app`, já instalado), HTML/JS estático, Vitest, Playwright, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-22-android-play-store-design.md`

## Global Constraints

- Endereço da loja: `https://play.google.com/store/apps/details?id=br.app.bubbly`
- Arte do selo: `https://play.google.com/intl/en_us/badges/static/images/badges/pt-br_badge_web_generic.png`, sem edição, proporção original, selo com no mínimo 28 px de altura (a imagem inclui margem transparente: conte só o selo).
- Texto alternativo do selo: `Disponível no Google Play`
- `/s/`, `/p/`, `/c/`, `/mapa/` e `/convite/` não mudam.
- Sem dependência nova, sem migration, sem alteração em `mobile/`.
- Cores só por token; ícones só de `Icon.tsx`; textos em pt-BR; toque mínimo de 44 px; iPhone sem mudança visual.
- Branch `claude/site-link-play` (PR 458), worktree `Projetos/ayumi-site-play`. Merge só com OK do Fernando.
- Execução e revisão em Sonnet.
- Testes de banco e e2e só com Postgres local `_test` (ver `AGENTS.md`).

## Review Focus

1. Convite de equipe → "Entrar com e-mail" no Android: abre o formulário, nunca a tela da loja (Task 2).
2. Link de confirmar e-mail vencido e volta do Google com erro: o motivo aparece, sem a tela na frente (Task 2).
3. "Contratar" → "Continuar pelo navegador": cai no cadastro com o plano ainda guardado (Task 2).
4. Navegador sem `sessionStorage`: "Continuar pelo navegador" funciona mesmo assim (Task 2).
5. App instalado abrindo o site ou a login: nenhum link é trocado e nenhuma tela aparece (Tasks 2 e 4).

## Arquivos

| Arquivo | Papel |
|---|---|
| `src/features/install/store.ts` (novo) | endereço da loja |
| `src/features/install/PlayBadge.tsx` (novo) | selo com link |
| `public/icons/google-play-pt-br.png` e `site/public/google-play-pt-br.png` (novos) | arte oficial, uma por serviço |
| `src/features/install/android-gate.ts` (novo) | regra pura: mostrar ou não |
| `src/features/install/AndroidGate.tsx` (novo) | tela "Baixe o Bubbly" |
| `src/features/install/InstallGuide.tsx`, `onboarding/EntryFlow.tsx`, `team/setup/ProfessionalSetupFlow.tsx` | selo no lugar do passo a passo do Android |
| `site/public/js/loja.js` (novo) + 4 páginas | links e selos do site |
| `src/features/native/store-version.ts` e `StoreUpdateNotice.tsx` (novos) | app antigo demais |
| `.github/workflows/loja.yml` (novo) | tarefa automática para publicar |

---

### Task 0: Preparar a branch

- [ ] **Step 1:** `git fetch origin main && git merge origin/main`. Expected: sem conflito; se houver em `site/public/index.html`, ficar com a versão da main (os links do PR 458 são refeitos na Task 4).
- [ ] **Step 2:** `pnpm install --frozen-lockfile && pnpm typecheck && pnpm test`. Expected: tudo verde antes de começar.

---

### Task 1: Selo e endereço da loja

**Files:**
- Create: `src/features/install/store.ts`, `src/features/install/PlayBadge.tsx`, `public/icons/google-play-pt-br.png`, `site/public/google-play-pt-br.png`
- Test: `tests/unit/play-badge.test.tsx`

**Interfaces:**
- Produces: `PLAY_STORE_URL: string`; `PlayBadge({ width, className }: { width?: number; className?: string })`, com `width` padrão 200 (largura da imagem em px).

- [ ] **Step 1:** Baixar a arte oficial para os dois caminhos e abrir a imagem: selo em português, fundo transparente. Anotar largura e altura reais.
- [ ] **Step 2: Teste que falha**

```tsx
it("leva à página do Bubbly na loja, com nome acessível", () => {
  render(<PlayBadge />);
  const link = screen.getByRole("link", { name: "Disponível no Google Play" });
  expect(link).toHaveAttribute("href", "https://play.google.com/store/apps/details?id=br.app.bubbly");
  expect(link).not.toHaveAttribute("target"); // no Android o próprio link abre a loja; nova aba ficaria em branco
});
```

Siga a forma de renderizar de `tests/unit/contacts-iphone.test.tsx` (se não houver matchers do jest-dom, use `getAttribute`).

- [ ] **Step 3:** `pnpm vitest run tests/unit/play-badge.test.tsx`. Expected: FAIL, módulo não existe.
- [ ] **Step 4:** Implementar. `<a>` com `next/image` `unoptimized`, `width`/`height` na proporção real da arte.
- [ ] **Step 5:** Rodar de novo. Expected: PASS.
- [ ] **Step 6:** `git commit -m "feat(install): selo oficial da Google Play"`

---

### Task 2: Tela "Baixe o Bubbly" na login

**Files:**
- Create: `src/features/install/android-gate.ts`, `src/features/install/AndroidGate.tsx`
- Modify: `src/app/login/page.tsx` (função `Login`)
- Test: `tests/unit/android-gate.test.ts`, `tests/e2e/android-loja.spec.ts`

**Interfaces:**
- Consumes: `PlayBadge`; `detectPlatform`, `isNativeShell` de `./platform`; `INVITE_COOKIE` de `@/features/team/invite`.
- Produces: `shouldOfferStore(input: { userAgent: string; params: Record<string, string | string[] | undefined>; hasInvite: boolean }): boolean`; `AndroidGate({ offer, mascot, children }: { offer: boolean; mascot: "bolha" | "topete"; children: React.ReactNode })`.

- [ ] **Step 1: Teste unitário que falha** (`ANDROID`, `IPHONE`, `WINDOWS` como em `install-platform.test.ts`)

```ts
const base = { userAgent: ANDROID, params: {}, hasInvite: false };
it("Android no navegador vê a loja", () => expect(shouldOfferStore(base)).toBe(true));
it("navegador do Instagram no Android também", () =>
  expect(shouldOfferStore({ ...base, userAgent: `${ANDROID} Instagram 300.0` })).toBe(true));
it.each([IPHONE, WINDOWS, `${ANDROID} BubblyApp/0.1`, ""])("não aparece em %s", (userAgent) =>
  expect(shouldOfferStore({ ...base, userAgent })).toBe(false));
it("quem veio de convite segue no navegador", () =>
  expect(shouldOfferStore({ ...base, hasInvite: true })).toBe(false));
it.each(["error", "confirmado", "esqueci"])("?%s abre o formulário", (k) =>
  expect(shouldOfferStore({ ...base, params: { [k]: "1" } })).toBe(false));
it.each(["criar", "plano", "seg", "sessao"])("?%s ainda oferece a loja", (k) =>
  expect(shouldOfferStore({ ...base, params: { [k]: "1" } })).toBe(true));
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/android-gate.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementar `shouldOfferStore` e rodar. Expected: PASS.
- [ ] **Step 4: E2E que falha** (`test` de `@playwright/test`, `test.use({ userAgent: ANDROID })`)

```ts
test("login no Android oferece a Play Store e deixa continuar", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Baixe o Bubbly" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toHaveCount(0);
  await page.getByRole("button", { name: "Continuar pelo navegador" }).click();
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toBeVisible();
});
test("Contratar: continua no cadastro com o plano guardado", async ({ page, context }) => {
  await page.goto("/login?criar=1&plano=individual&ia=0&periodo=m");
  await page.getByRole("button", { name: "Continuar pelo navegador" }).click();
  await expect(page.getByRole("heading", { name: "Criar sua conta" })).toBeVisible();
  expect((await context.cookies()).some((c) => c.name === SITE_PLAN_COOKIE)).toBe(true);
});
test("convite e link vencido abrem o formulário", async ({ page, context }) => {
  await page.goto("/login?confirmado=1&error=TOKEN_EXPIRED");
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toBeVisible();
  await context.addCookies([{ name: INVITE_COOKIE, value: "x", url: "http://localhost:3100" }]);
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toBeVisible();
});
test("sem sessionStorage, continuar funciona", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "sessionStorage", { get() { throw new Error("bloqueado"); } }));
  await page.goto("/login");
  await page.getByRole("button", { name: "Continuar pelo navegador" }).click();
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toBeVisible();
});
test("aberto pelo ícone (já instalado), vai direto ao formulário", async ({ page }) => {
  // mesmo addInitScript de matchMedia standalone de tests/e2e/install.spec.ts
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toBeVisible();
});
```

Se o teste de `sessionStorage` quebrar por outro código da página que não protege a leitura, corrija só o que for da login e registre o resto.

- [ ] **Step 5:** `pnpm test:e2e tests/e2e/android-loja.spec.ts`. Expected: FAIL, título não existe.
- [ ] **Step 6:** Implementar `AndroidGate`. Usa `useSyncExternalStore` com valor de servidor "não liberado"; libera se `(display-mode: standalone)` ou se a chave `bubbly:seguir-no-navegador` está em `sessionStorage`, com uma variável do módulo de reserva quando o armazenamento falha. A tela leva a classe `[@media(display-mode:standalone)]:hidden` para não piscar. Textos: título `Baixe o Bubbly`; apoio `No app, a agenda abre mais rápido e os avisos chegam no celular.`; botão de texto `Continuar pelo navegador` (mínimo 44 px). Mascote do segmento, tamanho 148, selo com `width={240}`. Uma única ação forte: o selo.
- [ ] **Step 7:** Em `Login`, ler `headers()` (`user-agent`) e o cookie `INVITE_COOKIE`, e envolver o `LoginForm` com `AndroidGate`.
- [ ] **Step 8:** Rodar os e2e novos, `auth.spec.ts`, `barbearia-login.spec.ts` e `install.spec.ts`. Expected: PASS.
- [ ] **Step 9:** `git commit -m "feat(login): Android vê a Play Store antes de entrar pelo navegador"`

---

### Task 3: Selo no lugar do passo a passo do Android

**Files:**
- Modify: `src/features/install/InstallGuide.tsx`, `src/features/onboarding/EntryFlow.tsx` (`useInstallHow`, `InstallScreen`), `src/features/team/setup/ProfessionalSetupFlow.tsx` (bloco `install?.canPrompt`)
- Test: `tests/unit/install-guide.test.tsx`, `tests/e2e/android-loja.spec.ts`

**Interfaces:**
- Consumes: `PlayBadge`, `useInstall`.
- Produces: nenhuma assinatura nova; `InstallSheet`, `InstallGuide` e `InstallHow` ficam iguais.

- [ ] **Step 1: Testes que falham** (com `useInstall` simulado por plataforma)

```tsx
it("Android: a folha tem o selo e nenhum passo a passo", () => {
  renderSheet({ platform: "android", canPrompt: true });
  expect(screen.getByRole("dialog", { name: "Baixe o Bubbly" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Disponível no Google Play" })).toBeTruthy();
  expect(screen.queryByText("Instalar agora")).toBeNull();
  expect(screen.queryByText(/Adicionar à tela inicial/)).toBeNull();
});
it("iPhone: passo a passo do Safari, sem selo", () => {
  renderSheet({ platform: "ios", canPrompt: false });
  expect(screen.getByText("Adicionar à Tela de Início")).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Disponível no Google Play" })).toBeNull();
});
it("computador: passos do iPhone e selo para Android", () => {
  renderSheet({ platform: "other", canPrompt: false });
  expect(screen.getByText("Adicionar à Tela de Início")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Disponível no Google Play" })).toBeTruthy();
});
it("login no computador mostra o selo sem abrir nada", () => {
  renderGuide({ platform: "other", canPrompt: false }, { compact: true });
  expect(screen.getByRole("link", { name: "Disponível no Google Play" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Como instalar o app no celular" })).toBeTruthy();
});
it("Android fora da folha: só o selo", () => {
  renderGuide({ platform: "android", canPrompt: false }, { compact: true });
  expect(screen.getByRole("link", { name: "Disponível no Google Play" })).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/install-guide.test.tsx`. Expected: FAIL.
- [ ] **Step 3: `InstallGuide.tsx`.** Remover `STEPS.android`. No Android, a folha tem título `Baixe o Bubbly`, apoio `Abre direto na agenda, com avisos no celular.` e o selo. `Instalar agora` fica só no computador. `InstallGuide` no Android vira só o selo; no modo `compact` do computador, selo (`width={150}`) acima do botão atual.
- [ ] **Step 4: `EntryFlow.tsx`.** Em `useInstallHow`, `android` é decidido antes de `in-app`. Em `InstallScreen` com `how === "android"`: título `Baixe o Bubbly na Play Store`, ações = selo e `LinkButton` "Continuar"; sair do código os trechos de `canPrompt`.
- [ ] **Step 5: `ProfessionalSetupFlow.tsx`.** `platform === "android"` mostra o selo; `canPrompt` continua valendo para computador; iPhone igual.
- [ ] **Step 6:** Acrescentar ao e2e: com Android, depois de "Continuar pelo navegador", o selo está visível na login e "Como instalar o app no celular" não existe.
- [ ] **Step 7:** `pnpm vitest run tests/unit/install-guide.test.tsx tests/unit/entry-profile.test.tsx tests/unit/entry-salon-team.test.tsx tests/unit/professional-setup-flow.test.tsx` e os e2e `install` e `android-loja`. Expected: PASS.
- [ ] **Step 8:** `git commit -m "feat(install): Android baixa pela Play Store em vez de adicionar à tela inicial"`

---

### Task 4: Site

**Files:**
- Create: `site/public/js/loja.js`
- Modify: `site/public/index.html`, `barbearia.html`, `privacidade.html`, `termos.html`, `css/site.css`, `site/README.md`
- Test: `tests/unit/site-loja.test.ts`

**Interfaces:**
- Produces: atributo `data-loja` nos links que viram loja no Android; classe `.play` no selo.

- [ ] **Step 1: Teste que falha** (jsdom; lê os HTML como `site-planos.test.ts`, põe o `body` no documento e executa `loja.js` com `navigator.userAgent` simulado)

```ts
const STORE = "https://play.google.com/store/apps/details?id=br.app.bubbly";
const BADGES = { "index.html": 3, "barbearia.html": 3, "privacidade.html": 1, "termos.html": 1 };

it.each(Object.entries(BADGES))("%s tem %i selo(s) com link e alt", (page, n) => {
  const badges = load(page).querySelectorAll(`a.play[href="${STORE}"] img[alt="Disponível no Google Play"]`);
  expect(badges.length).toBe(n);
});
it.each(Object.keys(BADGES))("%s: todo Entrar/Testar/Começar grátis está marcado, Contratar não", (page) => {
  for (const a of load(page).querySelectorAll<HTMLAnchorElement>('a[href*="app.bubbly.app.br/login"]')) {
    expect(a.hasAttribute("data-loja")).toBe(/^(Entrar|Testar grátis|Começar grátis)$/.test(a.textContent!.trim()));
  }
});
it("Android: os marcados vão à loja e Contratar segue para a login", () => {
  const doc = run("index.html", ANDROID);
  for (const a of doc.querySelectorAll("a[data-loja]")) expect(a.getAttribute("href")).toBe(STORE);
  expect(doc.querySelector('article a[data-plan="individual"]')!.getAttribute("href")).toContain("/login?criar=1");
});
it.each([IPHONE, WINDOWS, `${ANDROID} BubblyApp/0.1`])("não troca nada em %s", (ua) => {
  for (const a of run("barbearia.html", ua).querySelectorAll("a[data-loja]"))
    expect(a.getAttribute("href")).toContain("app.bubbly.app.br/login");
});
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/site-loja.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Escrever `loja.js` (função imediata, sem biblioteca) e incluir `<script src="/js/loja.js?v=1" defer>` nas quatro páginas.
- [ ] **Step 4:** Marcar os links com `data-loja`. Pôr o selo: salão e barbearia abaixo de `.ctas` no topo, abaixo do botão em `#fim` e em `.ft-brand`; Privacidade e Termos em `.lg-foot`. O selo do site abre em nova aba (`target="_blank" rel="noopener"`). Tirar os links de texto do PR 458.
- [ ] **Step 5:** `.play` em `site.css`: imagem com 72 px de altura no topo e na chamada final, 60 px nos rodapés, largura automática. Subir `site.css?v=` nas quatro páginas.
- [ ] **Step 6:** `pnpm vitest run tests/unit/site-loja.test.ts tests/unit/site-planos.test.ts` e `node scripts/site-planos.mjs --check`. Expected: PASS e sem diferença.
- [ ] **Step 7:** Servir `site/public` e capturar as quatro páginas em 360, 768 e 1440 px. Conferir: o topo não empurra a Bolha para fora da tela em 360 px, e nada rola para o lado.
- [ ] **Step 8:** Registrar selo e `data-loja` no `site/README.md`. `git commit -m "feat(site): selo da Google Play e Android direto na loja"`

---

### Task 5: "Atualize o Bubbly"

**Files:**
- Create: `src/features/native/store-version.ts`, `src/features/native/StoreUpdateNotice.tsx`
- Modify: `src/app/layout.tsx` (ao lado de `NativeBridge`)
- Test: `tests/unit/store-version.test.ts`, `tests/unit/store-update-notice.test.tsx`

**Interfaces:**
- Consumes: `PLAY_STORE_URL`; `isNativeShell`; `isBusy` de `@/lib/update-check`; `App.getInfo()` de `@capacitor/app`, cujo `build` é o `versionCode` em texto.
- Produces: `MIN_ANDROID_BUILD: number` (0 = desligado); `isStoreBuildOutdated(build: string | undefined, min?: number): boolean`; `StoreUpdateNotice()`.

- [ ] **Step 1: Teste que falha**

```ts
it("abaixo da mínima está antigo; igual ou acima, não", () => {
  expect(isStoreBuildOutdated("3", 5)).toBe(true);
  expect(isStoreBuildOutdated("5", 5)).toBe(false);
  expect(isStoreBuildOutdated("12", 5)).toBe(false);
});
it("desligado com mínima 0", () => expect(isStoreBuildOutdated("3", 0)).toBe(false));
it.each([undefined, "", "abc"])("versão ilegível (%s) nunca incomoda", (b) =>
  expect(isStoreBuildOutdated(b, 5)).toBe(false));
it("APK local (versionCode 1) não conta", () => expect(isStoreBuildOutdated("1", 5)).toBe(false));
```

- [ ] **Step 2:** Rodar (FAIL), implementar, rodar (PASS). Comentário da constante: `Suba só depois que a versão estiver disponível na Play Store; antes disso "Atualizar" não teria o que instalar.`
- [ ] **Step 3: Teste do aviso que falha** (simular `@capacitor/core`, `@capacitor/app` e `MIN_ANDROID_BUILD = 5`)

```tsx
it("app antigo no Android mostra o aviso com link da loja", async () => {
  setup({ ua: `${ANDROID} BubblyApp/0.1`, platform: "android", build: "3" });
  expect(await screen.findByRole("dialog", { name: "Atualize o Bubbly" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Atualizar" }).getAttribute("href")).toBe(PLAY_STORE_URL);
});
it("Agora não fecha e só volta no dia seguinte", async () => { /* clicar, remontar no mesmo dia: ausente; avançar 1 dia: presente */ });
it("navegador comum, iPhone e app em dia não veem nada", async () => { /* 3 casos: dialog ausente e, no navegador, getInfo não chamado */ });
it("com outra folha aberta, espera a próxima volta ao app", async () => { /* isBusy true: ausente; visibilitychange com isBusy false: presente */ });
```

- [ ] **Step 4:** Implementar com `Drawer` do vaul no padrão de `InstallSheet`. Confere ao montar e em `visibilitychange`. Título `Atualize o Bubbly`; apoio `Tem uma versão nova na Play Store. Leva um minuto e seus dados continuam aqui.`; ações `Atualizar` (link sem `target`: o Capacitor abre endereço de fora no sistema) e `Agora não`. Dia guardado em `localStorage` `bubbly:atualizar-loja`, no fuso `America/Sao_Paulo` como em `InstallHeaderButton`. Sem armazenamento, não mostrar.
- [ ] **Step 5:** Rodar os dois arquivos. Expected: PASS. `git commit -m "feat(app): avisa quando o app da loja está antigo demais"`

---

### Task 6: Tarefa automática para publicar e documentação

**Files:**
- Create: `.github/workflows/loja.yml`
- Modify: `docs/modulos/apps-loja.md`, `docs/modulos/README.md` (coluna "Mexeu aqui? Confira")

- [ ] **Step 1:** Workflow em `push` na `main`, `paths`: `mobile/**`, `!mobile/ios/**`, `!mobile/**/*.md`. Permissões só `issues: write` e `contents: read`. Se já existe tarefa aberta com o título `Publicar versão nova na Play Store`, comenta nela o commit; senão cria, atribuída a `FernandoFerreira94`. Usar `gh` com `GITHUB_TOKEN`; o SHA entra por variável de ambiente, nunca interpolado no script. Corpo, nesta ordem: gerar o pacote no Codemagic (`android-release`); enviar à Play Console; esperar ficar disponível; subir `MIN_ANDROID_BUILD` para o número publicado; fechar a tarefa.
- [ ] **Step 2:** `pnpm exec prettier --check .github/workflows/loja.yml`. Expected: PASS. O disparo real só acontece na próxima mudança em `mobile/` que entrar na main: dizer isso no PR, sem marcar como testado.
- [ ] **Step 3:** Em `apps-loja.md`: seção "Levar o Android à loja" (tela, exceções, `data-loja`), seção "Versão mínima" com os passos acima, e correção do trecho que diz "Só teste até o lançamento", já que o app está em produção.
- [ ] **Step 4:** `git commit -m "ci(loja): abre tarefa quando a mudança exige versão nova na Play Store"`

---

### Task 7: Conferência final

- [ ] **Step 1:** `pnpm typecheck && pnpm lint && pnpm test && pnpm test:e2e`. Expected: tudo verde.
- [ ] **Step 2:** Capturas da tela "Baixe o Bubbly" (Bolha e Topete) em 360 e 412 px, da login em 1440 px, da folha no Android e no computador. Passar `webcode-design-review` e corrigir o que for grave.
- [ ] **Step 3:** `graphify update .`, enviar a branch, renomear o PR 458 para `Android na Play Store e aviso de app antigo` e atualizar a descrição com as capturas e o que não foi testado.
- [ ] **Step 4:** Com o OK do Fernando, juntar. Depois do deploy, conferir num Android real a lista "Pronto quando" do desenho.
- [ ] **Step 5:** Ler na Play Console o número da versão publicada e confirmar que ela contém o widget (commit `eacc7614`). Se contiver, subir `MIN_ANDROID_BUILD` para esse número num PR pequeno. Se não, publicar antes.
