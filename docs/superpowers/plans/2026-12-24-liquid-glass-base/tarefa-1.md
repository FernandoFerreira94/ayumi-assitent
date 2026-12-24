### Task 1: Chave e kit

**Files:**
- Create: `src/features/glass/flag.ts`, `src/features/glass/useGlass.ts`, `src/features/glass/GlassSync.tsx`
- Create: `src/components/liquid-glass/{LICENSE,engine.ts,dom-snapshot.ts,glass-layer.tsx,glass-lens.tsx}`
- Modify: `src/app/(app)/layout.tsx` (AuthGate), `src/app/globals.css`, `eslint.config.mjs` (ignorar `src/components/liquid-glass/**`)
- Test: `tests/unit/glass-flag.test.tsx`

**Interfaces:**
- Produces: `glassEnabled(userId: string | null | undefined, env?: Env): boolean`; `setGlass(on: boolean): void`; `useGlass(): boolean` (no servidor, `false`); `<GlassSync on={boolean} />`

- [ ] **Step 1: Teste que falha**

```tsx
const env = { ADMIN_USER_IDS: "dona, socia" };
it("sem LIQUID_GLASS vale só para admin", () => {
  expect(glassEnabled("dona", env)).toBe(true);
  expect(glassEnabled("cliente", env)).toBe(false);
  expect(glassEnabled(null, env)).toBe(false);
});
it("off desliga até para admin e all abre para todos", () => {
  expect(glassEnabled("dona", { ...env, LIQUID_GLASS: "off" })).toBe(false);
  expect(glassEnabled("cliente", { ...env, LIQUID_GLASS: "all" })).toBe(true);
  expect(glassEnabled(null, { ...env, LIQUID_GLASS: "all" })).toBe(false);
});
it("valor desconhecido vale como vazio", () => {
  expect(glassEnabled("cliente", { ...env, LIQUID_GLASS: "sim" })).toBe(false);
});
it("GlassSync liga e, ao sair da tela, desliga", () => {
  const Probe = () => <p>{useGlass() ? "vidro" : "hoje"}</p>;
  const { rerender } = render(<><GlassSync on /><Probe /></>);
  expect(screen.getByText("vidro")).toBeInTheDocument();
  rerender(<Probe />);
  expect(screen.getByText("hoje")).toBeInTheDocument();
});
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/glass-flag.test.tsx` → FAIL, módulo não existe
- [ ] **Step 3:** Implementar. `glassEnabled` reaproveita `isPlatformAdmin(userId, env.ADMIN_USER_IDS)`. O store é um `useSyncExternalStore` em módulo; `GlassSync` faz `setGlass(on)` no efeito e `setGlass(false)` na limpeza.
- [ ] **Step 4:** No `AuthGate`, ao lado do `MascotSync`: `<GlassSync on={glassEnabled(session.user.id)} />`. O id e a lista nunca vão para o cliente.
- [ ] **Step 5:** Copiar os 5 arquivos do kit e, no `globals.css`, logo após o import do Tailwind: `@custom-variant dark (&:where(.dark, .dark *));` (o app não usa `dark:`, então nada muda nele).
- [ ] **Step 6:** Teste → PASS. `pnpm typecheck && pnpm lint` → sem erro. Se o `tsc` do projeto acusar o kit, parar e registrar: não editar a cópia.
- [ ] **Step 7:** Commit `feat(vidro): chave por conta e motor Liquid Glass`
