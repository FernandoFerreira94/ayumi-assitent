# Gaveta dos Próximos + selo ☰ no avatar · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** No celular, o Painel de hoje ganha uma lingueta pequena na borda direita que abre uma gaveta flutuante com a próxima cliente e quem vem depois; o avatar do topo ganha o selo ☰.

**Architecture:** A próxima cliente sai de `loadDashboard` para `loadNext` (server, reaproveitado pelo desktop e pelo celular). Uma regra pura `upcoming()` monta a lista "Depois". `NextDrawer` (client) desenha lingueta + `<dialog>` e reaproveita `NextClient`. O Painel só monta a gaveta no celular e em hoje.

**Tech Stack:** Next.js (App Router, cacheComponents), React, Tailwind v4, Drizzle, Vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-04-gaveta-proximos-design.md`

## Global Constraints
- Ler `AGENTS.md` e as fichas `docs/modulos/agenda.md` e `docs/modulos/marca-ui.md` antes de codar; atualizar a ficha ao fim.
- Tema claro, tokens de `globals.css` (`--glass-body`, `--glass-blur`, `--glass-rim`, `--primary`, `--primary-text`, `--soft`); nunca hex novo.
- `<dialog>` com `showModal()` chama `useCloseOnHide(ref)` (`lib/use-close-on-hide.ts`).
- Animações desligadas com `prefers-reduced-motion`.
- Textos: "Próximos de hoje", "Depois", "Abrir próximos de hoje (N)" (aria da lingueta), "Fechar", situações iguais às de `NextClient` (`Confirmou`, `Sem resposta ainda`, `Pediu para remarcar`).
- Nunca usar `.env.local` (é produção). Testes de banco só no Postgres de teste.
- Base: `main`. Branch `claude/gaveta-proximos`. Nada da Empresa aqui.

## Review Focus
1. Dia sem mais ninguém (todos concluídos/falta) → lingueta não aparece. Teste em Task 2 e Task 3.
2. Atendimento em andamento (começou, não acabou) → conta e aparece como "Atendendo agora" (o `NextClient` já trata `current`). Teste em Task 2.
3. Dia que não é hoje (`?d=`) → nada de lingueta. Teste em Task 4 (condição no page, coberta pela prop `show`).
4. Teclado/foco: Esc fecha e o foco volta para a lingueta; lingueta tem `aria-label` com o número. Teste em Task 3.
5. Valores escondidos (olhinho) continuam escondidos dentro da gaveta → `NextClient` já usa `useValuesHidden`; conferir no e2e/print.

---

### Task 1: `loadNext` extraído de `loadDashboard`

**Files:**
- Create: `src/features/dashboard/next.ts`
- Modify: `src/features/dashboard/data.ts` (bloco "Próxima cliente do dia escolhido")
- Test: `tests/db/dashboard-next.test.ts` (Postgres de teste, padrão dos outros `tests/db/*`)

**Interfaces:**
- Produces: `export type NextInfo = NonNullable<Dashboard["next"]>`-compatível; `export async function loadNext(tx: Tx, dayRows: DayRow[], date: string, now: Date): Promise<NextInfo | null>` onde `DayRow` = item de `listDay`. Mesmo objeto que `loadDashboard` monta hoje (appointmentId, clientId, clientName, phone, serviceId, serviceName, serviceColor, priceCents, status, startsAt, endsAt, current, after, visits, spentCents, noShows, lastVisit, clientNotes, appointmentNotes).

- [ ] Step 1: teste `loadNext devolve a próxima aberta com visitas e after` (2 atendimentos hoje, o 1º concluído) e `loadNext devolve null sem abertos`.
- [ ] Step 2: rodar `pnpm vitest run tests/db/dashboard-next.test.ts` → FAIL (módulo não existe).
- [ ] Step 3: mover o bloco para `loadNext`; `loadDashboard` passa a chamar `loadNext(tx, dayRows, date, date === today ? now : dayRange(date)[0])` com o mesmo resultado.
- [ ] Step 4: rodar o teste novo + `tests/db/*dashboard*` → PASS.
- [ ] Step 5: commit `refactor(painel): loadNext separado do loadDashboard`.

### Task 2: regra `upcoming()`

**Files:**
- Modify: `src/features/dashboard/rules.ts`
- Test: `tests/unit/dashboard-rules.test.ts`

**Interfaces:**
- Produces: `export function upcoming<T extends Row & { id: string }>(rows: T[], now: Date, nextId: string | null, max = 5): { count: number; later: T[] }` — `count` = abertos (`OPEN`) com `endsAt > now`; `later` = esses abertos sem o `nextId`, na ordem, até `max`.

- [ ] Step 1: testes: (a) 3 abertos futuros + 1 concluído → `count 3`, `later` 2 sem o next; (b) um em andamento conta; (c) só concluídos/falta → `count 0`, `later []`; (d) 8 abertos → `later.length 5`.
- [ ] Step 2: `pnpm vitest run tests/unit/dashboard-rules.test.ts` → FAIL.
- [ ] Step 3: implementar reaproveitando `OPEN`.
- [ ] Step 4: mesmo comando → PASS.
- [ ] Step 5: commit `feat(painel): regra dos próximos do dia`.

### Task 3: `NextDrawer` (lingueta + gaveta)

**Files:**
- Create: `src/features/dashboard/NextDrawer.tsx`
- Modify: `src/app/globals.css` (bloco novo "Gaveta dos Próximos": `.next-tab`, `.next-drawer`, animação de entrada pela direita, `@media (prefers-reduced-motion)`)
- Test: `tests/unit/next-drawer.test.tsx`

**Interfaces:**
- Consumes: `NextClient` (`features/dashboard/NextClient.tsx`, props `{ next, isToday }`), `NextInfo` (Task 1).
- Produces: `export function NextDrawer(props: { next: NextInfo | null; later: LaterItem[]; count: number }): JSX.Element | null` com `type LaterItem = { id: string; startsAt: Date; clientName: string; serviceName: string; serviceColor: string | null; status: Status }`.

Comportamento: `count === 0` → `null`. Lingueta `button.next-tab` (`md:hidden`, fixa à direita, 22×56, vidro, número em pílula `--primary` + `‹`), `aria-label="Abrir próximos de hoje (N)"`, `aria-haspopup="dialog"`. Abre por clique ou `pointerdown`→`pointermove` com dx < −40. `<dialog class="next-drawer">` com `useCloseOnHide`; fecha no X (`aria-label="Fechar"`), clique no fundo, Esc, arrasto para a direita > 60 px. Conteúdo: `h2 "Próximos de hoje"`, `<NextClient next={next} isToday />`, seção "Depois" (lista `ul`; hora `formatTime`, barra `var(--svc-<cor>)`, nome, serviço, chip da situação). Visual igual à prancha C.

- [ ] Step 1: testes: (a) `count 0` não renderiza nada; (b) lingueta mostra "3" e `aria-label` "Abrir próximos de hoje (3)"; (c) clicar abre o dialog com "Próximos de hoje" e os nomes de `later`; (d) botão Fechar fecha. (jsdom: mockar `HTMLDialogElement.prototype.showModal/close` como nos testes de `app-menu`.)
- [ ] Step 2: `pnpm vitest run tests/unit/next-drawer.test.tsx` → FAIL.
- [ ] Step 3: implementar componente + CSS.
- [ ] Step 4: mesmo comando → PASS; `pnpm typecheck && pnpm lint` limpos.
- [ ] Step 5: commit `feat(painel): gaveta dos próximos no celular`.

### Task 4: ligar no Painel (celular, hoje)

**Files:**
- Modify: `src/app/(app)/agenda/page.tsx`

**Interfaces:**
- Consumes: `loadNext` (Task 1), `upcoming` (Task 2), `NextDrawer` (Task 3).

Só quando `!desk && date === today`: dentro do `withTenant` já usado, `next = await loadNext(tx, rows, date, now)`; `{count, later} = upcoming(rows, now, next?.appointmentId ?? null)`; renderizar `<NextDrawer next={next} later={later} count={count} />` no fim do `PageShell`. Desktop não consulta nada novo.

- [ ] Step 1: `pnpm typecheck` e `pnpm vitest run` (suíte unit) → PASS.
- [ ] Step 2: e2e: em `tests/e2e/shell.spec.ts` (projeto celular), caso "lingueta abre os próximos de hoje": criar atendimento hoje +2h pelo helper que os outros e2e usam, abrir `/agenda`, clicar `Abrir próximos de hoje`, ver "Próximos de hoje" e o nome; Esc fecha. Rodar só esse teste → PASS.
- [ ] Step 3: commit `feat(painel): próximos de hoje no Painel do celular`.

### Task 5: selo ☰ no avatar + ficha

**Files:**
- Modify: `src/components/nav/AppMenu.tsx` (botão do avatar)
- Modify: `docs/modulos/marca-ui.md`, `docs/modulos/agenda.md`
- Test: `tests/unit/app-menu.test.tsx`

Selo: `span` `aria-hidden`, 18 px, branco, sombra leve, ícone de 3 linhas (`M4 7h16M4 12h16M4 17h10`, `strokeWidth 2.6`, cor `--primary-text`), em `-right-1 -bottom-1`. Ponto de atenção (canto de cima) continua. `aria-label` do botão não muda.

- [ ] Step 1: teste `mostra o selo de menu no avatar` (`data-testid="menu-selo"` presente).
- [ ] Step 2: rodar → FAIL; implementar; rodar → PASS.
- [ ] Step 3: atualizar fichas (gaveta: arquivos, regras, Empresa pendente; selo do avatar).
- [ ] Step 4: `pnpm typecheck && pnpm lint && pnpm vitest run` → PASS. Prints celular (iPhone 15, deviceScaleFactor 2): Painel com lingueta e gaveta aberta, salvos em `Projetos\bubbly\headers-mobile\prints\`.
- [ ] Step 5: commit `feat(nav): selo de menu no avatar`; push, PR (draft → pronto), CI verde, merge squash, apagar branch.
