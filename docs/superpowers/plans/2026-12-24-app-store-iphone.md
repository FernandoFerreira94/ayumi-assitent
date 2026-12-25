# App Store no site e na entrada Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Levar quem usa iPhone à App Store como o Android já é levado à Play Store, atrás de uma chave desligada.

**Architecture:** `storeFor(platform)` é o único lugar que diz qual loja vale para cada aparelho e lê a chave. A tela do Android vira `StoreGate` e recebe a loja. O gerador do site lê a mesma chave e preenche o selo entre marcas no rodapé.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, HTML estático, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-app-store-iphone-design.md`

## Global Constraints

- Loja: `https://apps.apple.com/br/app/id6851317208`. Texto alternativo: `Baixar na App Store`.
- Selo já baixado, sem edição: `public/icons/app-store-pt-br.svg` e `site/public/app-store-pt-br.svg`. Altura mínima 40 px; aparece antes do Google Play.
- `live` termina em `false`. Com `false`, nenhuma tela muda e os testes de hoje continuam valendo.
- Android sem mudança. `/s/`, `/p/`, `/c/`, `/mapa/`, `/convite/` sem mudança. Sem dependência, migration ou `mobile/`.
- `.env.local` é PRODUÇÃO: teste de banco e e2e só com `DATABASE_URL` de banco local `_test`.
- Branch `claude/app-store-iphone`, worktree `Projetos/ayumi-site-play`. Execução e revisão em Sonnet. Merge só com OK do Fernando.

## Review Focus

1. App da loja no iPhone (`BubblyApp/` sem `Android`): nunca vê a pergunta nem selo (Tasks 1 e 2).
2. App web aberto pelo ícone no iPhone (`navigator.standalone`): vai direto ao formulário (Task 2).
3. Link de e-mail vencido ou volta do Google/Apple com erro no iPhone: o motivo aparece, e a pergunta não volta quando o endereço vira `/login` (Task 2).
4. Navegador do Instagram no iPhone: selo da App Store no primeiro acesso, não "abra no navegador" (Task 3).
5. Ligar a chave e rodar o gerador uma vez só: as 13 páginas ficam com o selo (Task 4).

---

### Task 1: Chave, regra e selo

**Files:** Create `src/features/install/app-store.json`, `src/features/install/AppStoreBadge.tsx`; Modify `src/features/install/store.ts`; rename `android-gate.ts` → `store-gate.ts`; Test: rename `tests/unit/android-gate.test.ts` → `store-gate.test.ts`, create `tests/unit/app-store-badge.test.tsx`.

**Interfaces (Produces):**
- `app-store.json`: `{ "live": false, "url": "https://apps.apple.com/br/app/id6851317208" }`
- `store.ts`: `type Store = "apple" | "google"`; `APP_STORE_URL`; `APP_STORE_LIVE: boolean`; `storeFor(platform: InstallPlatform, live = APP_STORE_LIVE): Store | null` (android → google; ios → apple se `live`, senão null; other → null)
- `store-gate.ts`: `storeToOffer(input: { userAgent; params; hasInvite; live?: boolean }): Store | null` no lugar de `shouldOfferStore`; `loginBadges(userAgent: string, live?: boolean): Store[]` no lugar de `showLoginBadge`
- `AppStoreBadge({ height = 52, className })`: link para `APP_STORE_URL`, sem `target`, `aria-label` e `alt` `Baixar na App Store`, proporção do viewBox do SVG.

- [ ] Testes primeiro: com `live: true`, iPhone → `"apple"`; iPhone + Instagram → `"apple"`; iPhone + `BubblyApp/0.1` → `null`; `hasInvite` e `error`/`confirmado`/`esqueci` → `null`; Windows → `null`; Android → `"google"` com `live` true e false; com `live: false`, iPhone → `null`. `loginBadges`: iPhone `["apple"]` / `[]` desligada; Windows `["apple","google"]` / `["google"]`; Android `["google"]`; app da loja `[]`.
- [ ] Rodar e ver falhar; implementar; ver passar; commit.

### Task 2: Pergunta no iPhone e selos no fim da entrada

**Files:** rename `AndroidGate.tsx` → `StoreGate.tsx`; Modify `src/app/login/page.tsx`; Test `tests/unit/native-shell-login.test.tsx`.

**Interfaces:** `StoreGate({ store: Store | null, mascot, children })`; consome `storeToOffer`, `loginBadges`, `storeFor`.

- [ ] Testes: `store="apple"` mostra "Baixe o Bubbly", link `Baixar na App Store` e nenhum selo do Google; "Continuar pelo navegador" mostra o formulário; UA iPhone + `BubblyApp/0.1` mostra o formulário; `navigator.standalone === true` mostra o formulário; `store={null}` num aparelho com loja (iPhone com a chave ligada, Android sempre) marca a aba, e um novo render com `store="apple"` mostra o formulário.
- [ ] Implementar: selo da Apple com `height={62}`; `snapshot` também olha `navigator.standalone`; a marcação do efeito usa `storeFor(detectPlatform(...))` no lugar de `/Android/`. Na login, os selos de `loginBadges` numa linha centralizada que quebra (`flex flex-wrap items-center justify-center gap-3`), Apple com `height={45}` e Google com `width={150}`, dentro do `BrowserOnly` de hoje.
- [ ] Ver passar; commit.

### Task 3: Dentro do sistema

**Files:** Modify `InstallGuide.tsx`, `onboarding/EntryFlow.tsx`, `onboarding/steps.ts`, `team/setup/ProfessionalSetupFlow.tsx`, `suporte-ia/guia/comecar.ts`, `suporte-ia/guia/ajustes.ts`; Test `tests/unit/install-guide.test.tsx` e os testes do guia.

- [ ] Testes com `vi.mock` de `store` ligado: folha no iPhone tem título "Baixe o Bubbly", selo da Apple e nenhum "Adicionar à Tela de Início"; botão `compact` no iPhone não aparece; ajustes no iPhone mostram o selo; computador mostra os dois selos na folha (seções "No iPhone" e "No Android") sem os passos do Safari nem a dica do Instagram, e mantém "Instalar agora" quando `canPrompt`. Desligada: os testes atuais passam sem mudar.
- [ ] Implementar com `storeFor(platform)` no lugar das comparações com `"android"`. `InstallHow` ganha `"app-store"`, resolvido antes de `in-app`; título "Baixe o Bubbly na App Store". No cadastro do profissional o selo entra antes do teste de `canPrompt`.
- [ ] Guia do suporte: com a chave ligada, os passos do iPhone viram "No iPhone, baixe o Bubbly na App Store, pelo botão Baixar na App Store que aparece na tela de entrada."; o resumo e a linha de `ajustes.ts` acompanham. Desligada, texto igual ao de hoje.
- [ ] Ver passar; commit.

### Task 4: Rodapé do site

**Files:** Modify `scripts/site-paginas.mjs`, `site/src/modelo.mjs` (versão do `site.css`), `site/public/css/site.css`, `index.html`, `barbearia.html`, `privacidade.html`, `termos.html` e as 9 geradas; Test `tests/unit/site-loja.test.ts`, `tests/unit/site-paginas.test.ts`.

**Interfaces:** `gerar(live = <app-store.json>.live): Map<string, string>`, agora também com `privacidade.html` e `termos.html`.

- [ ] Testes: `gerar(true)` → nas 13 páginas, um `footer a.apple[href=loja][target=_blank]` com `img[alt="Baixar na App Store"]`, logo antes de `a.play`; `gerar(false)` → nenhum `a.apple`; os arquivos do repositório iguais ao gerado; `a.play` continua um só.
- [ ] Nas quatro páginas à mão, trocar o selo por `<div class="lojas"><!--selo-apple--><!--/selo-apple--><a class="play" …></a></div>`. O gerador preenche o miolo em **todas** as páginas depois de montar cada uma (o rodapé das geradas é recortado do `index.html` do disco, que pode estar velho), mantendo as marcas.
- [ ] CSS: `.lojas` flex, quebra de linha, `align-items:center`, `gap:0 12px`; `.apple img` com 46 px de altura (a do Google mede 46 px visíveis dentro de 60). Subir o `?v=` do `site.css` onde ele é citado.
- [ ] `pnpm site:paginas`; ver passar; commit.

### Task 5: E2E, documentos e conferência

**Files:** `tests/e2e/android-loja.spec.ts` (iPhone), `auth.spec.ts`, `barbearia-login.spec.ts`, `install.spec.ts`, `splash.spec.ts`, novo `tests/e2e/store-gate.ts`; `docs/modulos/apps-loja.md`, `site/README.md`.

- [ ] `passStoreGate(page)`: `addInitScript` que grava `bubbly:seguir-no-navegador=1` no `sessionStorage`. Usar nos specs que abrem a login como iPhone, para continuarem valendo com a chave ligada.
- [ ] iPhone em `android-loja.spec.ts`: o teste de hoje vale com a chave desligada; com ela ligada, a pergunta aparece, continuar abre o formulário, `?error=ACCESS_DENIED` não mostra a pergunta (`test.skip` por `APP_STORE_LIVE`). `install.spec.ts` acompanha.
- [ ] Documentos: como funciona e como ligar (conferir que o endereço abre, `live: true`, `pnpm site:paginas`, testes, PR).
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test`; e2e dos specs tocados com a chave desligada e ligada (banco `_test`); capturas com ela ligada; voltar a `false`; `graphify update .`; commit; PR em rascunho.
