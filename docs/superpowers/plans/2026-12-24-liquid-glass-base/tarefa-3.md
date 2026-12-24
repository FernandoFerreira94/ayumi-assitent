### Task 3: Barra de baixo

**Files:**
- Create: `src/components/nav/BarGlass.tsx`
- Modify: `src/components/nav/TabBar.tsx`, `src/app/globals.css`
- Test: `tests/unit/glass-tabbar.test.tsx`

**Interfaces:**
- Consumes: `useGlass()`; `GlassLayer` de `@/components/liquid-glass/glass-layer`
- Produces: `<BarGlass part="bar" | "plus" />`, carregado por `React.lazy`; nada sem a chave

`part="bar"` é `<GlassLayer swell={false} tint={0.62} blur={5} />`; `part="plus"` é `<GlassLayer material="tinted" />`. São os valores da opção 2 aprovada. O host ganha `data-glass-host` só com a chave e o `BarGlass` é o primeiro filho dele. A lente lilás, os links, o toque que sobe ao topo e a medição atual não mudam. O kit tira fundo e sombra do host só quando desenha (`data-glass-ready`), então o fundo atual do `.tab-pill` e do `.tab-act` fica até lá: não apagar no CSS.

- [ ] **Step 1: Teste que falha** (`GlassLayer` simulado por `<i data-testid="vidro" />`)

```tsx
it("sem a chave não há vidro nem marca de host", () => {
  setGlass(false);
  const { container } = render(<TabBar />);
  expect(container.querySelector("[data-glass-host]")).toBeNull();
  expect(screen.queryByTestId("vidro")).toBeNull();
});
it("com a chave, barra e + têm vidro e os links continuam", async () => {
  setGlass(true);
  render(<TabBar />);
  expect(await screen.findAllByTestId("vidro")).toHaveLength(2);
  expect(screen.getByRole("link", { name: "Painel" })).toHaveAttribute("href", "/agenda");
  expect(screen.getByRole("button", { name: "Novo agendamento" })).toBeInTheDocument();
});
it("com transparência reduzida ou mais contraste, não liga o vidro", () => {
  setGlass(true);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: /transparency|contrast/.test(q), media: q, addEventListener() {}, removeEventListener() {} }));
  render(<TabBar />);
  expect(screen.queryByTestId("vidro")).toBeNull();
});
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/glass-tabbar.test.tsx` → FAIL
- [ ] **Step 3:** Implementar. A consulta de transparência e contraste usa o hook existente em `src/lib/use-media.ts`.
- [ ] **Step 4:** CSS: conteúdo do host acima do canvas (`.tab-pill[data-glass-host] > :is(.tab-lens, ul)` e o `svg` do `.tab-act` com `position: relative; z-index: 1`).
- [ ] **Step 5:** Teste → PASS
- [ ] **Step 6:** Commit `feat(vidro): barra de baixo em vidro`
