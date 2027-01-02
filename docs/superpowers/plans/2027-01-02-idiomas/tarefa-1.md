# Tarefa 1: base da tradução

**Files:**
- Create: `src/i18n/locales.ts`, `src/i18n/request.ts`, `src/i18n/LocaleProvider.tsx` (servidor), `src/i18n/ClientMessages.tsx` (navegador), `src/i18n/translator.ts`, `messages/{pt-BR,en,es}/comum.json`, `messages/{pt-BR,en,es}/index.ts`
- Modify: `package.json`, `next.config.ts`, `src/app/layout.tsx`, `playwright.config.ts`
- Test: `tests/unit/i18n-locales.test.ts`, `tests/unit/i18n-mensagens.test.ts`, `tests/e2e/idiomas.spec.ts`

**Interfaces (produz):**
```ts
// locales.ts, puro
export const LOCALES = ["pt-BR", "en", "es"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale;            // "pt-BR"
export const LANG_COOKIE = "bubbly_lang";
export function isLocale(v: unknown): v is Locale;
export function matchLocale(tags: readonly string[]): Locale | null;   // "es-419" → "es"
export function localeFromTimeZone(tz: string): Locale;
export function suggestLocale(tags: readonly string[], tz: string): Locale;
export const langGate: string;                  // script do <head>: põe <html lang> pelo cookie
// translator.ts, sem React, serve ao worker
export function translatorFor(locale: Locale): Translator;
```

- [ ] **1. Testes de `locales` (devem falhar)**
```ts
expect(matchLocale(["de-DE", "es-419", "en"])).toBe("es");
expect(matchLocale(["pt-PT"])).toBe("pt-BR");
expect(matchLocale(["de", "fr"])).toBeNull();
expect(localeFromTimeZone("America/Sao_Paulo")).toBe("pt-BR");
expect(localeFromTimeZone("America/Manaus")).toBe("pt-BR");
expect(localeFromTimeZone("America/Argentina/Buenos_Aires")).toBe("es");
expect(localeFromTimeZone("Europe/Berlin")).toBe("en");
expect(suggestLocale(["es-AR"], "America/Sao_Paulo")).toBe("es");   // aparelho vence o país
expect(suggestLocale(["de"], "America/Sao_Paulo")).toBe("pt-BR");
expect(isLocale("xx")).toBe(false);
```
- [ ] **2. Implementar `locales.ts`.** Listas fixas de fusos do Brasil, de Portugal e dos países de língua espanhola; o resto é `en`. Rodar `pnpm vitest run tests/unit/i18n-locales.test.ts`: passa.
- [ ] **3. Teste das mensagens (`i18n-mensagens`, deve falhar).** Para cada módulo: `en` e `es` têm exatamente as mesmas chaves de `pt-BR`, as mesmas variáveis `{x}`, nenhum texto vazio, e toda mensagem é ICU válida.
- [ ] **4. Instalar** `next-intl@4.17.5` e `use-intl@4.16.2`, e ligar o plugin em `next.config.ts`.
- [ ] **5. Ligar no app.** `request.ts`: cookie válido, senão `DEFAULT_LOCALE`; `timeZone: "America/Sao_Paulo"`. `ClientMessages` recebe só `locale` e carrega as mensagens por `import()` com a promessa guardada por idioma, lida com `use()`. No layout: `<Suspense fallback={null}><LocaleProvider>{children}</LocaleProvider></Suspense>`, com `Splash` e os demais fora dele. `langGate` no `<head>`.
- [ ] **6. Testes de tela.** `playwright.config.ts` ganha `locale: "pt-BR"` em `use` (o padrão é inglês). Em `idiomas.spec.ts`: cookie `es` deixa `<html lang="es">`; cookie `xx` abre `/login` em português, sem erro no console.
- [ ] **7. Conferir** `pnpm typecheck`, `pnpm lint`, unit novos e os e2e `idiomas`, `entrada-palco`, `splash`, `shell`.
- [ ] **8. Commit:** `feat(idiomas): base da tradução com next-intl`
