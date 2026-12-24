# Tarefa 1: servidor

**Files:** Create `src/features/auth/apple.ts`, `tests/unit/apple-login.test.ts` · Modify `src/lib/auth.ts`, `.env.example`, `docs/CONFIGURACAO.md`

**Interfaces**
- Consumes: `parseP8(raw?: string): string | null` de `@/features/push/apns`.
- Produces:
  - `type AppleConfig = { clientId: string; teamId: string; keyId: string; key: string }`
  - `appleConfig(env?: NodeJS.ProcessEnv): AppleConfig | null` (null se faltar variável ou a chave não assinar)
  - `appleClientSecret(c: AppleConfig, nowSec?: number): string`

- [ ] **1. Teste que falha** em `tests/unit/apple-login.test.ts` (`// @vitest-environment node`; chave gerada com `generateKeyPairSync("ec", { namedCurve: "P-256" })`):
  - `appleConfig`: com as quatro variáveis devolve `clientId` "br.app.bubbly.web"; sem cada uma delas devolve null (`it.each`); aceita a chave com quebras reais, com `\n` escrito e em base64; com `-----BEGIN PRIVATE KEY-----\nlixo\n-----END PRIVATE KEY-----` devolve null sem lançar.
  - `appleClientSecret(c, 1_800_000_000)`: cabeçalho `{ alg: "ES256", kid }`; corpo `{ iss: teamId, iat: 1_800_000_000, exp: 1_800_000_000 + 180 * 86_400, aud: "https://appleid.apple.com", sub: clientId }`; assinatura confere com `verify("sha256", …, { key: publicKey, dsaEncoding: "ieee-p1363" }, …)`.
- [ ] **2.** `pnpm vitest run tests/unit/apple-login.test.ts` → FAIL (módulo não existe).
- [ ] **3. Implementar** `apple.ts` (`import "server-only"`). A chave é validada com `createPrivateKey` dentro de `appleConfig`.
- [ ] **4. Ligar em `lib/auth.ts`:** `const apple = appleConfig()`; em `socialProviders`, `apple: { clientId, clientSecret: appleClientSecret(apple) }` só quando não for null; `trustedOrigins: ["https://appleid.apple.com"]` na mesma condição. Comentário: o segredo vale 180 dias e nasce a cada partida do servidor.
- [ ] **5.** `.env.example` e `docs/CONFIGURACAO.md`: `APPLE_CLIENT_ID`, `APPLE_SIGNIN_KEY`, `APPLE_SIGNIN_KEY_ID`, com a nota de que `APPLE_TEAM_ID` é a mesma dos avisos.
- [ ] **6.** Teste do passo 2 → PASS; `pnpm typecheck` limpo. Commit: `feat(login): preparar o servidor para entrar com a Apple`.
