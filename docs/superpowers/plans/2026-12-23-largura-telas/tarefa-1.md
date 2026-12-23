# Tarefa 1 · Moldura de 1280 px

**Files:** `src/components/ui/page-main.ts`, `src/app/globals.css`, `src/features/appointments/DepositAgenda.tsx`, `src/app/(app)/ajustes/page.tsx`, `docs/modulos/marca-ui.md`. Teste: `tests/unit/page-shell.test.ts`.

**Interfaces:** `pageMainClass(wide?: boolean): string` sem mudança de assinatura. Novo atributo `data-full-width` libera o `<main>` que o contém (tablet para cima).

- [ ] Teste: `pageMainClass(true)` contém `md:max-w-[1280px]` e não contém `md:max-w-none` nem `md:max-w-[720px]`. Rodar `pnpm vitest run tests/unit/page-shell.test.ts`: falha.
- [ ] `page-main.ts`: variante `wide` vira `md:max-w-[1280px] lg:px-8`. Rodar: passa.
- [ ] `globals.css`: `@media (min-width: 48rem) { main:has([data-full-width]) { max-width: none; } }` junto das regras de `data-agenda-cols`.
- [ ] `DepositAgenda.tsx`: a visão em colunas fica dentro de um elemento com `data-full-width`.
- [ ] `ajustes/page.tsx`: `lg:max-w-[1100px]` vira `lg:max-w-none`.
- [ ] `marca-ui.md`: uma linha com a regra de largura.
- [ ] `pnpm typecheck && pnpm lint && pnpm test`, conferir telas em 3440, 1440 e 390 px, commit.
