# Tarefa 3: exclusão, privacidade e fichas

**Files:** Modify `src/features/auth/apple.ts`, `src/features/salon/delete-account.ts`, `src/features/salon/actions.ts`, `site/public/privacidade.html`, `docs/modulos/apps-loja.md`, `docs/modulos/plataforma.md` · Test `tests/unit/apple-login.test.ts`, `tests/db/delete-account.test.ts`

**Interfaces**
- Consumes: `appleConfig`, `appleClientSecret` (tarefa 1); `readToken` de `@/features/google/token-crypto`.
- Produces:
  - `revokeAppleToken(c: AppleConfig, token: string, hint: "refresh_token" | "access_token", fetchImpl?: typeof fetch): Promise<void>`
  - `revokeAppleOfUser(userId: string): Promise<void>` (nunca lança; sem configuração, não faz nada)
  - `DeleteDeps` ganha `revokeApple: (userId: string) => Promise<void>`

- [ ] **1. Testes que falham**
  - `apple-login`: `revokeAppleToken` faz POST em `https://appleid.apple.com/auth/revoke`, formulário com `client_id`, `client_secret`, `token` e `token_type_hint`; resposta 500 lança; 200 resolve.
  - `delete-account`: a exclusão chama `revokeApple` com "del-a"; com `revokeApple` lançando erro, o usuário é apagado do mesmo jeito.
- [ ] **2.** Rodar os dois → FAIL.
- [ ] **3. Implementar** no padrão de `revokeGoogleOfUser` (refresh primeiro, access como reserva) e passar em `actions.ts`.
- [ ] **4. Privacidade:** na linha "Conta", "foto do perfil (se entrar com Google)" continua e entra "Se entrar com a Apple, recebemos o nome e o e-mail que você escolher mostrar; a Apple pode criar um endereço que esconde o seu."; na lista de terceiros, "Apple: login, só se você entrar com ela."; na exclusão, "revogamos o acesso ao Google e à Apple". Atualizar a data do topo.
- [ ] **5. Fichas:** `apps-loja.md` troca a linha "Ainda não: Sign in with Apple" pelo que existe e as variáveis; `plataforma.md` cita a Apple no login.
- [ ] **6.** Testes → PASS; `pnpm typecheck && pnpm lint` limpos; `graphify update .`. Commit: `feat(conta): revogar a Apple ao excluir a conta e atualizar a privacidade`.
