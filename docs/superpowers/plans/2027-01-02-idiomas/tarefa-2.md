# Tarefa 2: guardar e alinhar o idioma da pessoa

**Files:**
- Create: `src/db/migrations/0182_membership_locale.sql` (conferir o próximo número livre), `src/i18n/flag.ts`, `src/i18n/actions.ts`, `src/i18n/LocaleSync.tsx`
- Modify: `src/app/entrar/route.ts`, `src/app/(app)/layout.tsx`, `src/features/onboarding/server.ts`, `src/app/primeiro-acesso/page.tsx`, `src/i18n/request.ts`
- Test: `tests/unit/i18n-flag.test.ts`, `tests/db/locale.test.ts`, `tests/e2e/idiomas.spec.ts`

**Interfaces:**
- Consome: `Locale`, `isLocale`, `matchLocale`, `LANG_COOKIE`, `DEFAULT_LOCALE`.
- Produz:
```ts
export function languagesEnabled(userId: string | null, env?: Env): boolean;   // flag.ts, null = visitante
export function effectiveLocale(saved: string | null, enabled: boolean): Locale;
export async function saveLocale(locale: string): Promise<ActionResult>;       // grava e põe o cookie
export function LocaleSync(props: { value: Locale }): null;                    // cookie diferente: corrige e router.refresh() uma vez
// EntryStatus ganha: locale: Locale | null
```

- [ ] **1. Migration:** `ALTER TABLE memberships ADD COLUMN locale text CHECK (locale IN ('pt-BR','en','es'));`. Nulo = nunca escolheu. Comentário com o desfazer.
- [ ] **2. Testes da chave (devem falhar)**
```ts
expect(languagesEnabled("adm", { ADMIN_USER_IDS: "adm" })).toBe(true);
expect(languagesEnabled("u1", { ADMIN_USER_IDS: "adm" })).toBe(false);
expect(languagesEnabled(null, { IDIOMAS: "admin" })).toBe(false);
expect(languagesEnabled(null, { IDIOMAS: "on" })).toBe(true);
expect(languagesEnabled("adm", { IDIOMAS: "off", ADMIN_USER_IDS: "adm" })).toBe(false);
expect(effectiveLocale(null, true)).toBe("pt-BR");
expect(effectiveLocale("es", false)).toBe("pt-BR");
```
- [ ] **3. Implementar `flag.ts`** no molde de `features/glass/flag.ts`. Em `request.ts`: com `IDIOMAS=off`, sempre `pt-BR`; sem cookie e com `languagesEnabled(null)`, usar `matchLocale` do `Accept-Language`; senão `pt-BR`.
- [ ] **4. Teste de banco (deve falhar):** `saveLocale("es")` grava só na pessoa logada, não em outra da mesma equipe; `saveLocale("xx")` devolve `VALIDATION`.
- [ ] **5. Implementar `saveLocale`** como `saveMascot`, recusando com `FORBIDDEN` quem não tem a chave. Cookie: 1 ano, `SameSite=Lax`, `Path=/`, `Secure` em https.
- [ ] **6. Alinhar os aparelhos.** `/entrar` põe o cookie com `effectiveLocale`, exceto em conta nova com entrada pendente e `locale` nulo, que fica como está. `AuthGate` e `/primeiro-acesso` montam `LocaleSync` com a mesma regra.
- [ ] **7. Testes de tela:** conta antiga (`locale` nulo) com cookie `en` abre em português e a página recarrega os dados no máximo uma vez; pessoa com `es` e cookie `en` deixado por outra vê espanhol.
- [ ] **8. Conferir** unit, `tests/db/locale.test.ts`, `idiomas.spec.ts`, typecheck e lint.
- [ ] **9. Commit:** `feat(idiomas): idioma por pessoa`
