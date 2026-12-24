# Gaveta "Próximos": linha do dia · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** trocar o conteúdo da gaveta dos Próximos pela opção A da prancha, no tema atual para todos e em vidro só na conta com a chave.

**Architecture:** o servidor monta dois dias iguais (`DrawerDay`: aberto e seguinte), cada um com próxima, depois e linha do dia. Regras de barra e horários livres ficam puras em `day-line.ts`. A gaveta vira casca (abrir, arrastar, abas, chips) e as peças novas ficam em arquivos próprios. O vidro entra por cima do mesmo HTML.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, Vitest, Playwright. Sem dependência nova, sem migration.

**Spec:** [desenho](../specs/2026-12-24-proximos-do-dia-design.md) · Prancha: `/mnt/project-files/proximos-do-dia/prancha-proximos-do-dia.html`, com `fonte/app.js` e `fonte/app.css` (medidas e textos exatos; opção "A")

## Global Constraints

- Execução em Sonnet, branch `claude/project-thread-njcthr`. Merge só com OK do Fernando.
- `NextClient` (computador) não muda de aparência. Leia `docs/regras-ui.md`.
- Toque de 44 px ou mais; textos pt-BR neutros; ícones só de `Icon.tsx`; dinheiro some com o olhinho (`useValuesHidden() !== false` = escondido).
- `spentCents === null` (gerente, profissional): nada de "já gastou".
- Nome acessível do diálogo continua "Próximos de hoje" / "Próximos do dia" (`aria-label`); chips continuam `role=tab` no tablist "Profissional".
- Horário livre: 30 min ou mais (`freeGaps`). Datas e minutos no fuso do estúdio (`lib/dates`, `minuteOf`).
- Testes de banco só em Postgres local `_test`.

## Review Focus

1. Pausa, bloqueio de horário, férias e evento do Google no meio do dia: não podem virar "livre" (Tarefa 1).
2. Atendimento fora do expediente ou dia fechado com cliente marcado: a barra estica e não quebra (Tarefa 1).
3. Atendimento que passou do horário sem concluir: nunca mostra tempo negativo (Tarefa 3).
4. Dia fechado ou de férias, sem ninguém: não oferece "Ver horários vagos" (Tarefa 3).
5. Folha aberta de dentro da gaveta (Agendar, Remarcar): a gaveta fecha antes, senão a folha não responde (Tarefa 4).

## Files

| Arquivo | Papel |
|---|---|
| `src/features/dashboard/day-line.ts` (novo) | Regras puras: barra, livres, trilho, textos de tempo |
| `src/features/dashboard/drawer.ts` | Dados dos dois dias |
| `src/features/dashboard/DayBar.tsx`, `NextHero.tsx`, `DayTrail.tsx`, `EmptyDay.tsx` (novos) | Peças da tela |
| `src/features/dashboard/NextDrawer.tsx`, `TeamNext.tsx`, `ui.ts` | Casca, equipe, situação única (`NEXT_STATUS`) |
| `src/app/(app)/agenda/page.tsx`, `src/app/globals.css` | Entrada e estilo |

---

### Task 1: Regras da linha do dia

**Files:** Create `src/features/dashboard/day-line.ts`; Test `tests/unit/day-line.test.ts`

**Interfaces:**
- Consumes: `Span`, `minuteOf`, `freeGaps`, `timelineWindow` de `appointments/timeline`; `clipToDay` de `blocks/days`; `Day` de `hours/slots`.
- Produces:
```ts
type LineRow = { id: string; startsAt: Date; endsAt: Date; blockedUntil: Date; status: Status; serviceColor: string | null };
type DayLine = { closed: boolean; window: Span; items: { id: string; start: number; end: number; color: string; done: boolean }[]; gaps: Span[] };
dayLine(a: { date: string; rows: LineRow[]; blocks: { startsAt: Date; endsAt: Date }[]; hours: Day; now: Date }): DayLine
type TrailEntry<T> = { kind: "appt"; item: T } | { kind: "free"; gap: Span };
trail<T extends { startsAt: Date }>(later: T[], gaps: Span[], after: Date): TrailEntry<T>[]
leftLabel(end: Date, now: Date): string            // "faltam 50 min" | "agora"
progressPct(start: Date, end: Date, now: Date): number // 0 a 100
shortDay(date: string): string                      // "Sáb 26"
```

- [ ] **Step 1: Testes que falham** (dia 2030-06-12, expediente 09:00–19:00, pausa 12:00–13:00; `m(h, min=0) = h*60+min`)
  - "livres pulam atendimento com intervalo, pausa e bloqueio": 10:00–11:00 com `blockedUntil` 11:15 e bloqueio 15:00–16:00, `now` do dia anterior → `gaps` = `[9–10, 11:15–12, 13–15, 16–19]`
  - "hoje, o que já passou não é livre": sem linhas, `now` 14:10 → `gaps` = `[14:10–19:00]`
  - "bloqueio do dia inteiro zera os livres" → `gaps` = `[]`, `closed` = `false`
  - "dia fechado com cliente às 20:00": `hours: null` → `closed` = `true`, `gaps` = `[]`, `window` cobre 20:00–21:00, 1 item
  - "falta não ocupa nem aparece": `no_show` → fora de `items` e o horário volta a ser livre; `done` → `done: true`
  - "cor vazia vira lav"
  - "trail": `later` às 16:00 e 18:00, livres 13–14, 15:30–16 e 17–18, `after` 15:30 → livre 15:30, 16:00, livre 17:00, 18:00 (o das 13:00 fica de fora)
  - "leftLabel": 50 min → `"faltam 50 min"`, 1 min → `"falta 1 min"`, 65 min → `"faltam 1h05"`, fim no passado → `"agora"`
  - "progressPct" fica entre 0 e 100 antes do começo e depois do fim
  - "shortDay": `"2026-12-26"` → `"Sáb 26"`
- [ ] **Step 2:** `pnpm vitest run tests/unit/day-line.test.ts` → FAIL, módulo não existe
- [ ] **Step 3:** Implementar. `busy` = linhas (até `blockedUntil`), bloqueios recortados, pausa e, se `date` é hoje, `{ start: 0, end: agora }`.
- [ ] **Step 4:** Mesmo comando → PASS
- [ ] **Step 5:** Commit `feat(painel): regras da linha do dia`

### Task 2: Dados dos dois dias

**Files:** Modify `src/features/dashboard/drawer.ts`, `rules.ts`, `src/app/(app)/agenda/page.tsx`; Test `tests/db/next-drawer-team.test.ts`, `tests/unit/dashboard-rules.test.ts`

**Interfaces:**
- Consumes: `dayLine`, `DayLine`.
- Produces:
```ts
type DayView = { next: NextInfo | null; later: LaterItem[]; count: number; line: DayLine };
type TeamGroup = DayView & { professionalId: string; label: string; color: string | null };
type DrawerDay = DayView & { date: string; groups?: TeamGroup[] };
type DrawerData = { days: [DrawerDay, DrawerDay]; count: number; initial?: string }; // initial só com equipe
```
`later` até 20 (o `max` padrão de `upcoming`, `groupUpcoming` passa a 20; o corte em 3 de Todas vai para `TeamAll`). `openOfDay` sai se ficar sem uso. O dia seguinte passa pelo mesmo caminho do aberto. Com equipe e sem filtro, `DrawerDay.next` é `null`, `later` é `[]` e `count` soma os grupos. Expediente: `getHoursOfEach` na equipe, `getHours(tx, professionalId)` nos outros casos; bloqueios por `listBlocks` com a mesma profissional.

- [ ] **Step 1: Testes que falham** no arquivo de banco, adaptando os atuais ao formato novo e somando: "o dia seguinte traz próxima, contagem e livres por profissional"; "bloqueio só da Bia tira o horário livre dela e não o da Ana"; "gerente recebe `spentCents` null nos dois dias"; "login de profissional: sem `groups` e com os livres do expediente dela".
- [ ] **Step 2:** `pnpm vitest run tests/db/next-drawer-team.test.ts tests/unit/dashboard-rules.test.ts` → FAIL
- [ ] **Step 3:** Implementar `loadDrawer` com um `loadDay` interno chamado duas vezes; ajustar a página.
- [ ] **Step 4:** Mesmo comando → PASS
- [ ] **Step 5:** Commit `feat(painel): gaveta carrega o dia seguinte completo`

### Task 3: Peças da tela

**Files:** Create `DayBar.tsx`, `NextHero.tsx`, `DayTrail.tsx`, `EmptyDay.tsx` em `src/features/dashboard/`; Modify `ui.ts` (`NEXT_STATUS`, usado também por `NextClient` e `TeamNext`), `globals.css`; Test `tests/unit/next-day-parts.test.tsx`

**Interfaces:**
- Consumes: Tarefas 1 e 2.
- Produces: `<DayBar line count isToday />`, `<NextHero next isToday />`, `<DayTrail later gaps after date professionalId? />`, `<EmptyDay date isToday line professionalId? />`

- [ ] **Step 1: Testes que falham** (folhas simuladas como em `next-client.test.tsx`; `useNow` simulado)
  - DayBar: hoje com 3 → "Faltam 3"; com 1 → "Falta 1"; outro dia → "1 atendimento"; "termina às 19:00"; `role="img"`
  - NextHero hoje, 25 min antes → "Próximo cliente", "em 25 min", "14:00 às 15:30"; outro dia → "Primeiro do dia", o horário uma vez só e "até 15:30"
  - NextHero em atendimento → "Atendendo agora", "faltam 50 min", `progressbar`, link "Concluir" com `appointmentHref`; passou do fim → "agora", sem número negativo
  - NextHero com `spentCents: null` → sem "já gastou"; com valores escondidos → "R$ •••••"; `noShows: 2` → "2 faltas"; `visits: 0` → "Primeira visita" e sem "Última em"
  - DayTrail: tocar em "Agendar" chama `openNewAppointment({ date, time: "15:30", professionalId })`; linha do cliente é link com a situação
  - EmptyDay: "Ninguém mais para hoje"; "Domingo está livre"; `closed` → "Fechado no domingo"; sem livres → não há "Ver horários vagos"
- [ ] **Step 2:** `pnpm vitest run tests/unit/next-day-parts.test.tsx` → FAIL
- [ ] **Step 3:** Implementar com as medidas de `fonte/app.css` (classes `np-*`; no app, prefixo `next-`). Mascote pelo componente `Mascot` do app, que já segue a escolha do salão.
- [ ] **Step 4:** Mesmo comando e `tests/unit/next-client.test.tsx` → PASS
- [ ] **Step 5:** Commit `feat(painel): peças da linha do dia`

### Task 4: Gaveta

**Files:** Modify `NextDrawer.tsx`, `TeamNext.tsx`, `globals.css`, `docs/modulos/agenda/paineis.md`; Test `tests/unit/next-drawer.test.tsx`, `tests/e2e/shell.spec.ts`, `tests/e2e/gaveta-empresa.spec.ts`

**Interfaces:** Consumes tudo acima. Produces `<NextDrawer data={DrawerData} isToday={boolean} />`.

- [ ] **Step 1: Testes que falham.** Adaptar os atuais ao novo `data` e somar: abas "Hoje · 3" e "Amanhã"; em outro dia "Sáb 26 · 1" e "Dom 27"; trocar de aba muda a data do topo e mostra só aquele dia; chip escolhido continua ao trocar de aba; reabrir a gaveta volta à primeira aba; "Agendar" de um horário livre fecha a gaveta; abas e chips não fecham.
- [ ] **Step 2:** `pnpm vitest run tests/unit/next-drawer.test.tsx` → FAIL
- [ ] **Step 3:** Implementar. Topo fixo e só o corpo rola; `padding-top` do topo `max(16px, calc(env(safe-area-inset-top) - 2px))`; rodapé respeita `safe-area-inset-bottom`. Abas `role=tablist` "Dia" com setas do teclado. Arrastar para fechar igual a hoje. Remover `LaterSection` se ficar sem uso.
- [ ] **Step 4:** Unitário → PASS; `pnpm test:e2e tests/e2e/shell.spec.ts tests/e2e/gaveta-empresa.spec.ts --trace off` → PASS
- [ ] **Step 5:** Atualizar a ficha do módulo; `pnpm typecheck && pnpm lint && pnpm test` → sem erro
- [ ] **Step 6:** Commit `feat(painel): gaveta dos Próximos com a linha do dia`

### Task 5: Vidro (depois das Tarefas 1 e 2 do PR 532 estarem na main)

**Files:** Create `src/components/ui/GlassFill.tsx`; Modify as peças acima, `globals.css`; Test `tests/unit/next-drawer-glass.test.tsx`

**Interfaces:**
- Consumes: `useGlass()`, `TabsLens`, `TabMark`, `GlassLayer` (PR 532).
- Produces: `<GlassFill kind="clear" | "action" />`, por `React.lazy`; nada sem a chave, com transparência reduzida ou mais contraste. `clear` = `<GlassLayer material="clear" tint={0.85} optics={{ shadow: .35, inner: .2, reflection: .2, caustic: .2, mirror: .25, outlineColor: "#8b78e6", outlineAlpha: .75, outlineWidth: 1 }} />`; `action` = `<GlassLayer material="tinted" />` sobre fundo `#8468ff`.

- [ ] **Step 1: Testes que falham** (motor simulado): sem a chave, nenhum `data-glass-host` na gaveta; com a chave, abas, X, grupo de ações e chips têm vidro, e todos os botões e links continuam com os mesmos nomes.
- [ ] **Step 2:** `pnpm vitest run tests/unit/next-drawer-glass.test.tsx` → FAIL
- [ ] **Step 3:** Implementar. Com a chave, Conversa, Remarcar e Ficha viram um corpo só com divisórias, e o chip marcado ganha o visto.
- [ ] **Step 4:** Mesmo comando e os testes da Tarefa 4 → PASS
- [ ] **Step 5:** Commit `feat(vidro): gaveta dos Próximos em vidro`
