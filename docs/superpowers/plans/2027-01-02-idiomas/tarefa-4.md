# Tarefa 4: traduzir a base (erros, datas, login, primeiro acesso e menu)

**Files:**
- Create: `messages/*/{erros,datas,login,entrada,menu,ajustes}.json`, `src/i18n/useErrorText.ts`, `src/i18n/useFormat.ts`, `src/i18n/convertidos.ts`
- Modify: `src/lib/{errors.ts,dates.ts}`, `src/app/login/*`, `src/app/redefinir-senha/*`, `src/app/sem-acesso/*`, `src/features/onboarding/*`, `src/components/entrada/*`, `src/components/nav/*`, `src/features/settings/*`
- Test: `tests/unit/i18n-texto-solto.test.ts`, `tests/unit/dates*.test.ts`, `tests/e2e/idiomas.spec.ts`

**Interfaces (produz):**
```ts
export function useErrorText(): (code: ErrorCode | undefined) => string;
export function useFormat(): { time; dayTitle; monthYear; shortDate; calendarTitle; relativeDay; money };  // mesmas entradas de lib/dates, no idioma atual
// lib/dates.ts: cada format* ganha o último parâmetro `locale: Locale = "pt-BR"`
export const CONVERTIDOS: readonly string[];   // pastas e arquivos já traduzidos
```

- [ ] **1. Trava de texto solto (`i18n-texto-solto`).** Lê os arquivos de `CONVERTIDOS` com o parser do TypeScript e falha, com arquivo e linha, em texto JSX com letras e em `aria-label`, `title`, `placeholder`, `alt` e `label` com texto fixo. Exceção por linha: comentário `i18n-ok: <motivo>`. Provar com um trecho que deve falhar e um que deve passar.
- [ ] **2. Erros.** Os textos de `ERROR_MESSAGES` vão para `erros.json` com os mesmos códigos; `ErrorCode` sai das chaves de `pt-BR`. `messageFor(code)` continua em português para as telas ainda não convertidas; as convertidas usam `useErrorText`.
- [ ] **3. Datas (teste antes)**
```ts
expect(formatDayTitle("2026-11-08")).toBe("domingo, 8 de novembro");
expect(formatDayTitle("2026-11-08", "en")).toBe("Sunday, November 8");
expect(formatDayTitle("2026-11-08", "es")).toBe("domingo, 8 de noviembre");
expect(formatTime(toInstant("2026-11-08", "15:30"), "en")).toBe("15:30");
```
`formatBRL` não muda de número entre idiomas: `R$ 1.234,56` nos três. Mensagens ao cliente seguem chamando sem idioma.
- [ ] **4. Converter** nesta ordem, com um commit por grupo: login, criar conta e senha; primeiro acesso; menu e barra de abas; lista de Ajustes. Mover o texto em português sem reescrever. Cada grupo entra em `CONVERTIDOS`. A tela de login está sendo simplificada em outra tarefa: atualizar com a main antes e converter a versão nova.
- [ ] **5. Testes de tela:** login, todos os passos da entrada e menu em `en` e `es`; nenhum rótulo igual a uma chave (`login.`); em 320 px, sem rolagem lateral e sem botão cortado nos três idiomas.
- [ ] **6. Conferir** os testes antigos de login, entrada, ajustes e casca **sem mudar os textos esperados**.
- [ ] **7. Commit final:** `feat(idiomas): login, primeiro acesso e menu traduzidos`
