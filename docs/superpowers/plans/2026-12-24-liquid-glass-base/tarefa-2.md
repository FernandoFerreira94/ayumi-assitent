### Task 2: Abas

**Files:**
- Create: `src/components/ui/TabsLens.tsx`
- Modify: `src/features/wallet/PlansTabs.tsx`, `src/features/payments/ui/PaymentsTabs.tsx` (`PaymentsTabs` e `SalonTeamSwitch`), `src/features/finance/FinanceTabs.tsx` (passa a `"use client"`), `src/features/dashboard/AgendaTabs.tsx`, `src/app/globals.css`
- Test: `tests/unit/glass-tabs.test.tsx`

**Interfaces:**
- Consumes: `useGlass()`; `GlassLens({ value, orientation })`
- Produces: `<TabsLens value={string} />` (nada sem a chave; com ela, `GlassLens` por `React.lazy` em `Suspense fallback={null}`); `<TabMark on={boolean} />` (com a chave e `on`, `<span aria-hidden data-glass-highlight className="abas-marca" />`)

Contrato do `GlassLens`: é o primeiro filho do contêiner; o contêiner leva `data-glass-host` e `relative isolate`; a aba marcada contém o `data-glass-highlight`, cuja cor de fundo é a cor da gota; ícone e texto ficam em `relative z-20`.

- [ ] **Step 1: Teste que falha** (motor simulado com `vi.mock("@/components/liquid-glass/glass-lens")`)

```tsx
it("sem a chave, o HTML das abas é o de hoje", () => {
  setGlass(false);
  render(<PlansTabs initial="clientes" panels={{}} />);
  const lista = screen.getByRole("tablist", { name: "Planos" });
  expect(lista.className).toBe("glass mb-3 flex gap-1 rounded-full p-1");
  expect(lista.querySelector("[data-glass-highlight]")).toBeNull();
});
it("com a chave, continua tablist e a marca acompanha a aba", async () => {
  setGlass(true);
  render(<PlansTabs initial="clientes" panels={{}} />);
  await userEvent.click(screen.getByRole("tab", { name: "Pacotes" }));
  const aba = screen.getByRole("tab", { name: "Pacotes" });
  expect(aba).toHaveAttribute("aria-selected", "true");
  expect(aba.querySelector("[data-glass-highlight]")).not.toBeNull();
  expect(document.querySelectorAll("[data-glass-highlight]")).toHaveLength(1);
});
it("Financeiro continua sendo links", () => {
  setGlass(true);
  render(<FinanceTabs active="equipe" month="2026-12" />);
  expect(screen.getByRole("link", { name: "Equipe" })).toHaveAttribute("aria-current", "page");
});
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/glass-tabs.test.tsx` → FAIL
- [ ] **Step 3:** Implementar `TabsLens`/`TabMark` e ligar nos cinco lugares. Com a chave, o contêiner recebe a classe `abas-vidro` (e `abas-curtas` em Dia e Semana) no lugar das classes atuais, mantendo as de margem, largura e `lg:hidden`.
- [ ] **Step 4:** CSS, valores da prancha: `.abas-vidro` fundo `color-mix(in srgb, var(--primary) 9%, transparent)`, `border-radius: 999px`, `padding: 4px`, `gap: 4px`; aba com `min-height: 44px`, texto `var(--muted)` peso 700; marcada `var(--on-primary)`, menos com `[data-glass-traveling]`; `.abas-marca` `position: absolute; inset: 0; border-radius: 999px; background: var(--primary)`, com `opacity: 0` sob `[data-glass-moving]`; `.abas-curtas` `display: inline-flex`, aba com `padding-inline: 18px`. Sem motor, a marca só troca de lugar.
- [ ] **Step 5:** Teste novo e `tests/unit/team-payments-ui.test.tsx` → PASS
- [ ] **Step 6:** Commit `feat(vidro): abas com a gota que desliza`
