# Tarefa 1: bloco, indicadores, fundo e menu

**Files:** Create `src/features/admin/ui/AdminBlock.tsx`, `tests/unit/admin-block.test.tsx`. Modify `ui/KpiCard.tsx`, `ui/MonthNav.tsx`, `ui/AdminNav.tsx`, `app/admin/layout.tsx`, `app/globals.css`.

**Interfaces, produz:**
- `AdminBlock({ id, title, icon, tint, hint?, aside?, footer?, className?, children })`: `<section id={id} aria-labelledby={`${id}-titulo`}>`, `h2` com id `${id}-titulo`.
- `AdminBlockBody({ className?, children })`: corpo com `p-4`, `grid gap-3` e traço em cima quando não é o primeiro.
- `AdminCount({ n, tone? })`: contagem em pílula; `tone: "soft" | "ok" | "wait"`, padrão `soft`.
- `adminRows` (string): classe de `<ul>` com `divide-y divide-line`; `adminRow`: linha `min-h-14 px-4 py-3`.
- `KpiGrid({ className?, children })`; `KpiCard` perde `icon` e `tint` e vira célula.
- `MonthNav`: mesmas props, sem margem, nome do mês em `<p aria-live>`.

- [ ] Teste: `AdminBlock` com título "Chamados" responde a `getByRole("region", { name: "Chamados" })`, mostra dica, `aside` e rodapé quando passados e omite os elementos quando não.
- [ ] Teste: `AdminNav` em `/admin/seguranca` (mock de `usePathname`) centraliza o item: com `offsetLeft` 900, `offsetWidth` 100 e `clientWidth` 300 simulados, `scrollLeft` da faixa vira 800; `scrollIntoView` não é chamado.
- [ ] Rodar `pnpm vitest run tests/unit/admin-block.test.tsx`: falha por módulo ausente.
- [ ] Implementar. Bloco: `rounded-3xl border border-[#d9d2ee] bg-surface overflow-hidden [box-shadow:var(--card-shadow)]`; cabeçalho `min-h-14 bg-[#f8f6fe] border-b border-line px-4 py-3`. `KpiGrid`: linhas por borda esquerda e de cima das células, com a grade puxada 1 px para fora (não usar `gap-px` com fundo cinza).
- [ ] `.admin-bg { min-height: 100dvh; background: var(--page); }` no `div` do layout do admin.
- [ ] Menu do celular: voltar fora da área que rola, só ícone, `aria-label="Voltar ao Painel"`; a faixa ajusta o próprio `scrollLeft` ao montar e ao trocar de rota.
- [ ] Testes passam; commit.
