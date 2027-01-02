# Tarefa 1: chave `DUET` e aparelho

**Files:** criar `src/features/duet/{flag.ts,aparelho.ts,useDuet.ts,DuetSync.tsx,duet.css}`; modificar `src/app/layout.tsx`, `src/app/(app)/layout.tsx`, `src/components/nav/menu-data.ts`, `playwright.config.ts`, `.env.example`; testar em `tests/unit/duet-flag.test.ts`.

**Produces:**
- `duetEnabled(userId: string | null | undefined, env?: Record<string, string | undefined>): boolean`
- `DUET_COOKIE = "bubbly-duet"`; `duetGate: string` (script inline que põe `data-duet` no `<html>` quando o cookie vale 1)
- `setDuet(on: boolean)`, `useDuetConta(): boolean` (chave), `useDuet(): boolean` (chave **e** tela menor que 48rem)
- `<DuetSync on />`: store, `html[data-duet]` e cookie de 1 ano; desligado, apaga os três
- `getMenuData().duet: boolean`

- [ ] **Teste** `tests/unit/duet-flag.test.ts`:
```ts
const admin = { ADMIN_USER_IDS: "dona, outra" };
expect(duetEnabled("dona", admin)).toBe(true);           // ausente = contas da plataforma
expect(duetEnabled("cliente", admin)).toBe(false);
expect(duetEnabled("dona", { ...admin, DUET: "off" })).toBe(false);
expect(duetEnabled("cliente", { ...admin, DUET: "on" })).toBe(true);
expect(duetEnabled("cliente", { ...admin, DUET: "x, cliente" })).toBe(true);
expect(duetEnabled("dona", { ...admin, DUET: "x, cliente" })).toBe(false);  // lista vale só para quem está nela
expect(duetEnabled(null, { DUET: "on" })).toBe(false);
```
  e, com `render(<DuetSync on />)`: `document.documentElement` tem `data-duet`, `document.cookie` contém `bubbly-duet=1`; `rerender` com `on={false}` tira os dois.
- [ ] Ver falhar, implementar, ver passar. `DuetSync` fica no `AuthGate`, logo depois de `GlassSync`. O gate entra no `<head>` depois de `segmentGate`. `duet.css` é importado no `(app)/layout.tsx`.
- [ ] `playwright.config.ts`: `DUET: "e2e-duet,e2e-duet-conversa"`. Sem isso as contas `e2e-vidro*`, que são admin, mudariam de casca.
- [ ] Commit: `feat(duet): chave por conta e memória no aparelho`.
