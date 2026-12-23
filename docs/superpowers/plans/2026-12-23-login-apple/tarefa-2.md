# Tarefa 2: tela e app

**Files:** Modify `src/app/login/page.tsx`, `src/app/login/LoginForm.tsx`, `src/features/native/google-login.ts`, `src/features/native/handoff.ts`, `src/features/native/handoff-core.ts` · Test `tests/unit/login-apple-button.test.tsx` (novo), `tests/unit/auth-errors.test.ts`, `tests/unit/native-handoff.test.ts`, `tests/db/native-auth.test.ts`

**Interfaces**
- Consumes: `appleConfig()` da tarefa 1.
- Produces:
  - `handoff-core.ts`: `type LoginProvider = "google" | "apple"`; `loginProvider(raw: string | null): LoginProvider | null` (null no texto → "google"; desconhecido → null)
  - `google-login.ts`: `startNativeGoogleLogin(onClosed: () => void, provider: LoginProvider = "google")`; só acrescenta `&provider=apple` quando for a Apple
  - `LoginForm`: prop `apple?: boolean` (padrão false), vinda de `appleConfig() !== null` em `page.tsx`

- [ ] **1. Testes que falham**
  - `native-handoff`: `loginProvider(null)` → "google"; `"apple"` → "apple"; `"google"` → "google"; `"facebook"` e `""` → null.
  - `auth-errors`: `user_cancelled_authorize` → "Você cancelou a entrada com a Apple. Tente de novo quando quiser."
  - `login-apple-button` (mock de `next/navigation` e de `@/lib/auth-client`): sem `apple`, não há botão "Entrar com a Apple"; com `apple`, há; ao tocar, `authClient.signIn.social` recebe `{ provider: "apple", callbackURL: "/entrar", errorCallbackURL: "/login" }`, o botão vira "Abrindo a Apple…" e o do Google fica desabilitado sem mudar de texto.
  - `native-auth` (banco): definir as quatro variáveis com chave gerada antes do `import("@/lib/auth")`. `start?challenge=…&provider=apple` → 302 para `https://appleid.apple.com/auth/authorize` com `client_id=br.app.bubbly.web`, `response_mode=form_post` e o cookie do challenge; `provider=facebook` → volta ao app com `error=INVALID_REQUEST`; o teste atual sem `provider` continua indo para `accounts.google.com`. `POST /api/auth/callback/apple` com `origin: https://appleid.apple.com`, um cookie qualquer e corpo de formulário `code=x&state=y` → 302 para `/api/auth/callback/apple?…code=x…`, não 403.
- [ ] **2.** Rodar os quatro arquivos → FAIL pelos motivos acima.
- [ ] **3. Implementar.** Em `LoginForm`, `google()` vira `social(provider)` e `pendingGoogle: boolean` vira `pendingSocial: LoginProvider | null`. `startNativeGoogle` lê `loginProvider(...)` e responde `INVALID_REQUEST` se for null, e `UNKNOWN` se o Better Auth recusar (inclui a Apple desligada, que hoje lança: capturar).
- [ ] **4. Botão:** entre o do Google e o de e-mail, mesma altura e largura do Google (exigência da Apple: não pode ter menos destaque), fundo preto e texto branco; no tema escuro, fundo branco e texto preto. Maçã oficial em SVG com `fill="currentColor"`. Seguir `docs/regras-ui.md` e os tokens do projeto.
- [ ] **5.** Os quatro arquivos → PASS; `pnpm typecheck && pnpm lint` limpos. Commit: `feat(login): botão Entrar com a Apple`.
