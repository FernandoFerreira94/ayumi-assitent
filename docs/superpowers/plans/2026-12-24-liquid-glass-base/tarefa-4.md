### Task 4: Avisos

**Só começar com o OK do Fernando para os pacotes.** Sem ele, pular: os avisos ficam como hoje.

**Files:**
- Create: `src/components/feedback/toast-sink.ts`, `src/components/feedback/GlassToasts.tsx`, `src/components/liquid-glass/{glass-toast.tsx,glass-button.tsx,glass-gather.ts}`
- Modify: `package.json`, `pnpm-lock.yaml`, `src/components/feedback/toast.tsx`, `src/app/globals.css`
- Test: `tests/unit/glass-toast.test.tsx`

**Interfaces:**
- Produces, em `toast-sink.ts`:

```ts
export type ToastPayload = {
  kind: FeedbackKind; title: string; description?: string; duration?: number;
  action?: { label: string; onClick: () => void }; cancel?: { label: string; onClick: () => void };
  id?: string | number; mood?: FeedbackKind; // mood: expressão da Bolha quando difere do kind (invite)
};
export type ToastSink = { show(p: ToastPayload): string | number; dismiss(id?: string | number): void; owns(id: string | number): boolean };
export function setToastSink(s: ToastSink | null): void;
export function getToastSink(): ToastSink | null;
```

- `show()` de `toast.tsx` monta um `ToastPayload` e entrega ao destino quando ele existe e o `id` recebido é dele (ou não há `id`); senão, Sonner como hoje. `notify.dismiss()` sem `id` limpa os dois. A assinatura pública do `notify` não muda, e a vibração continua em `show()`.

- [ ] **Step 1: Teste que falha**

```tsx
it("sem destino, vai para o Sonner", () => {
  render(<AppToaster />);
  act(() => void notify.success("Salvo"));
  expect(document.querySelector("[data-sonner-toast]")).not.toBeNull();
});
it("com destino, o aviso não aparece duas vezes", () => {
  const show = vi.fn(() => "g1");
  setToastSink({ show, dismiss: vi.fn(), owns: (id) => id === "g1" });
  notify.undoable("Agendamento cancelado", vi.fn(), undefined, "warning");
  expect(show).toHaveBeenCalledWith(expect.objectContaining({ kind: "warning", duration: 6000, action: expect.objectContaining({ label: "Desfazer" }) }));
  expect(document.querySelector("[data-sonner-toast]")).toBeNull();
});
it("carregando nascido no Sonner termina no Sonner", () => {
  render(<AppToaster />);
  setToastSink(null);
  let id: string | number;
  act(() => { id = notify.loading("Excluindo"); });
  const show = vi.fn(() => "g2");
  setToastSink({ show, dismiss: vi.fn(), owns: () => false });
  act(() => void notify.success("Excluído", undefined, id));
  expect(show).not.toHaveBeenCalled();
});
it("a pilha em vidro mostra a Bolha, o texto e o Desfazer que funciona", async () => {
  const undo = vi.fn();
  render(<GlassToasts />);
  act(() => void notify.undoable("Atendimento concluído", undo));
  await userEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
  expect(undo).toHaveBeenCalledOnce();
});
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/glass-toast.test.tsx` → FAIL
- [ ] **Step 3:** `pnpm add -E @ui-sdk/core@0.1.0-beta.13 @ui-sdk/react@0.1.0-beta.13` e copiar os 3 arquivos do kit.
- [ ] **Step 4:** Implementar `GlassToasts` com `createToaster()` próprio e `<GlassToaster side="top" align="center" offset={14} gather={false} title="Avisos" aria-label="Avisos" tint={0.8} optics={{ borderColor: "#8b78e6", borderAlpha: 0.55, borderWidth: 1 }} className="avisos-app">`. Conteúdo: `GlassToast` com a `Mascot` de 36 px no `icon`, título, descrição, botão de cancelar quando houver e `GlassToastAction`. Registra o destino ao montar e o retira ao desmontar. Duração padrão 4000 ms, a do Sonner; "carregando" não some sozinho.
- [ ] **Step 5:** `AppToaster` mantém o `Toaster` do Sonner e acrescenta o `GlassToasts` por `React.lazy` só com `useGlass()`.
- [ ] **Step 6:** CSS da prancha: `.avisos-app` com `color: var(--fg)` e `font-family: var(--font-sans)`; texto 13 px/1.45; `[data-glass-pick]` com `height: 36px`, `color: var(--primary-text)`, `padding-inline: 11px`, peso 700 e `::after` com `inset: -4px -2px` (área de toque de 44 px); o x de canto de cada aviso escondido; texto em linha própria e botões embaixo, à direita, quando não couberem.
- [ ] **Step 7:** Testes → PASS. No navegador, com uma folha aberta, tocar em Desfazer: a ação roda e a folha continua aberta.
- [ ] **Step 8:** Commit `feat(vidro): avisos em vidro com pilha que abre em lista`
