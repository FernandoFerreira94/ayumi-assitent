# Troca de senha em Meu perfil: plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** trocar ou criar a senha dentro de Meu perfil, sem sair da conta.

**Architecture:** a folha chama `authClient.changePassword` (rota do Better Auth). `auth.ts` ganha a exigência de senha forte, o limite de tentativas e o e-mail de aviso. Conta sem senha usa a `CreatePasswordSheet` que já existe.

**Tech Stack:** Next.js 16, Better Auth 1.7.18, vaul, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-troca-de-senha-design.md`

## Global Constraints
- Sem migration e sem dependência nova. Precisa do PR 525 (`AccountEmail`) na main.
- Senha nova: `isStrongPassword` de `src/lib/password.ts`. Limite: 10 tentativas a cada 900 s.
- `revokeOtherSessions: true` sempre.
- Senha e e-mail nunca em log.
- Ler `docs/regras-ui.md` antes da tela: folha vaul com `repositionInputs={false}`, campos de 16 px ou mais, ícones só de `Icon.tsx`.
- Banco e e2e só em Postgres local `_test`.

## Review Focus
1. Senha atual errada: erro no campo, folha aberta, nada muda (tarefa 2).
2. Muitas tentativas (429): "Muitas tentativas seguidas. Espere um pouco e tente de novo." (tarefa 2).
3. Resend fora do ar: a senha troca do mesmo jeito (tarefa 1).
4. Sessão deste aparelho depois da troca: continua logada, e a outra cai (tarefa 1, banco; tarefa 3, tela).
5. Conta só com Apple: vê "Criar", e o texto da folha não fala só de Google (tarefa 2).

---

### Task 1: Servidor

**Files:**
- Modify: `src/lib/auth.ts`, `src/features/auth/emails.ts`, `src/features/google/actions.ts` (`createPassword`)
- Test: `tests/unit/password-changed-email.test.ts` (novo), `tests/db/change-password.test.ts` (novo), `tests/unit/google-create-password.test.ts`

**Interfaces:**
- Produces: `passwordChangedEmail(to: string, name: string | null | undefined, kind: "changed" | "created"): Email` em `emails.ts`; `POST /api/auth/change-password` responde 400 `WEAK_PASSWORD` para senha fraca e 400 `INVALID_PASSWORD` para senha atual errada.

- [ ] **1. Testes que falham**
  - E-mail: `changed` → assunto "A senha da sua conta Bubbly mudou"; `created` → "Sua conta Bubbly agora tem senha"; os dois trazem "Não foi você? Fale com a gente", nenhum tem botão, e o nome sai escapado no HTML.
  - Banco, com `auth.handler(new Request(...))`, `sendEmail` simulado, um usuário com senha e duas sessões:
    - nova `senhafraca` → 400 `WEAK_PASSWORD`; a senha antiga ainda entra;
    - atual errada → 400 `INVALID_PASSWORD`; nenhum e-mail sai;
    - troca certa com `revokeOtherSessions: true` → 200, `set-cookie` com sessão nova válida, a outra sessão some do banco, a senha antiga não entra, a nova entra, um e-mail `changed`;
    - `sendEmail` rejeitando → 200 e a senha nova entra.
  - `createPassword`: sucesso manda um e-mail `created`; `PASSWORD_ALREADY_SET` não manda; envio que falha devolve `ok`.
- [ ] **2.** `pnpm vitest run tests/unit/password-changed-email.test.ts tests/unit/google-create-password.test.ts tests/db/change-password.test.ts` → FAIL.
- [ ] **3. Implementar**
  - `hooks.before`: em `/change-password`, a mesma recusa de senha fraca do `/sign-up/email`, lendo `newPassword`. Extrair a checagem para uma função usada pelos dois.
  - `hooks.after` (`createAuthMiddleware`): em `/change-password`, se `ctx.context.returned` não for `APIError`, enviar o aviso para `ctx.context.session.user`, sem esperar e com `.catch`.
  - `rateLimit.customRules["/change-password"] = { window: 900, max: 10 }`.
- [ ] **4.** Rodar o mesmo comando → PASS.
- [ ] **5.** Commit: `feat(auth): troca de senha com senha forte, limite e aviso por e-mail`.

### Task 2: Tela

**Files:**
- Create: `src/features/auth/has-password.ts`, `src/features/auth/ChangePasswordSheet.tsx`, `src/features/auth/PasswordRow.tsx`
- Modify: `src/app/(app)/perfil/page.tsx`, `src/features/salon/SalonForm.tsx`, `src/features/google/CreatePasswordSheet.tsx` (textos), `src/features/search/catalog.ts`
- Test: `tests/unit/change-password-sheet.test.tsx` (novo), `tests/unit/account-email.test.tsx`

**Interfaces:**
- Consumes: os códigos de erro da tarefa 1.
- Produces: `hasPassword(userId: string): Promise<boolean>` (existe `account` com `providerId = 'credential'` e `password` não nulo); `PasswordRow({ email, hasPassword }: { email: string; hasPassword: boolean })`; `ChangePasswordSheet({ open, onOpenChange, email })`; `SalonForm` ganha `hasPassword: boolean`.

- [ ] **1. Testes que falham** (com `@/lib/auth-client` simulado)
  - `hasPassword` true → botão "Trocar senha"; false → "Criar senha" (rótulos acessíveis; texto visível "Trocar" e "Criar").
  - Botão de salvar desligado com senha fraca, repetição diferente ou nova igual à atual; nesse último caso aparece "A senha nova precisa ser diferente da atual."
  - Salvar chama `changePassword` com `{ currentPassword, newPassword, revokeOtherSessions: true }`; no sucesso a folha fecha, os campos esvaziam e o aviso é "Senha trocada" / "Os outros aparelhos saíram da conta."
  - `INVALID_PASSWORD` → "A senha atual não confere." no campo, com a folha aberta; status 429 → texto de `LINK_RATE_LIMITED`; falha de rede → `NETWORK`.
  - "Esqueci minha senha" chama `requestPasswordReset` com `{ email, redirectTo: "/redefinir-senha" }` e mostra "Enviamos um link para o seu e-mail."
- [ ] **2.** `pnpm vitest run tests/unit/change-password-sheet.test.tsx tests/unit/account-email.test.tsx` → FAIL.
- [ ] **3. Implementar**
  - `PasswordRow` fica logo abaixo de `AccountEmail`, nos dois cartões "Você". Dentro do `SalonForm`, o botão é `type="button"` e a folha vai fora do `<form>`: formulário dentro de formulário salvaria o perfil.
  - `ChangePasswordSheet` reusa `PasswordRulesList`, `SuggestPasswordButton`, `passwordPairState` e o campo oculto de e-mail da `CreatePasswordSheet`. Atual com `autocomplete="current-password"`, nova com `new-password`.
  - `CreatePasswordSheet`: "para entrar sem o Google" vira "para entrar com e-mail e senha". Criou a senha: `router.refresh()`, e a linha passa a mostrar "Trocar".
  - Busca: `"senha"` nas palavras de `perfil`.
- [ ] **4.** Mesmo comando → PASS; `pnpm typecheck && pnpm lint` limpos.
- [ ] **5.** Commit: `feat(perfil): trocar ou criar a senha em Meu perfil`.

### Task 3: Fluxo inteiro, guia do suporte e fichas

**Files:**
- Test: `tests/e2e/trocar-senha.spec.ts` (novo)
- Modify: `src/features/suporte-ia/guia/comecar.ts` (`login-senha`), `docs/modulos/plataforma.md`, `docs/modulos/perfil-ajustes.md`

- [ ] **1. E2e no iPhone 15:** login com senha criado no banco, com o hash de `better-auth/crypto`, e uma segunda sessão em outro contexto. Senha atual errada mostra o erro. Troca certa: esta página recarrega em `/perfil`, a outra cai no `/login`, e a senha nova entra. Uma conta sem senha vê "Criar senha" e, depois de criar, "Trocar senha".
- [ ] **2.** `pnpm test:e2e tests/e2e/trocar-senha.spec.ts --trace off` → PASS.
- [ ] **3.** Guia: dúvida "Como troco a senha?" → "Em Meu perfil, no cartão Você, toque em Trocar. Os outros aparelhos saem da conta." Atualizar as duas fichas.
- [ ] **4.** `pnpm typecheck && pnpm lint && pnpm test` → tudo verde. Conferir a folha em 393 px com o teclado aberto e em 1440 px.
- [ ] **5.** Commit: `docs(senha): guia do suporte e fichas`. PR em rascunho.
