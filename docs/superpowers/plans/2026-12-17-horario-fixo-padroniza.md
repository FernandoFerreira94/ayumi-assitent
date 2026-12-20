# Horário fixo padronizado e agendar pela ficha — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O horário do horário fixo vira uma grade de horários livres para tocar, os cards das datas ganham ícones, e a ficha do cliente com pacote passa a oferecer "Horário fixo" ou "Dias avulsos".

**Architecture:** Uma função de servidor nova (`freeTimes`, em `core.ts`) calcula os horários livres de uma lista de datas com a mesma agenda do `previewDates` (expediente, ocupados com intervalo, bloqueios, profissional do cliente). Uma ação (`freeTimesAction`) e um hook (`useFreeTimes`) levam isso à tela. `DayTimeFields` troca o `<input type="time">` pela grade. Na ficha, o link "Criar horário fixo" vira o botão "Agendar sessões do pacote", que abre uma folha com as duas opções.

**Tech Stack:** Next.js (server actions), React, Drizzle/Postgres, Vitest + Testing Library, Tailwind.

**Spec:** proposta aprovada na thread em 17/12 ("pode seguir"), itens 1 a 5:
1. Ficha com pacote: botão "Agendar sessões do pacote" → **Horário fixo** ou **Dias avulsos**.
2. Nas duas, horário = botões com os horários livres daquele dia; ocupado não aparece.
3. Dias avulsos: lista dos próximos dias livres; toca nos que quer, até as sessões que faltam.
4. Cards dos "Próximos": ícone de calendário e de relógio, dia e horário em destaque, selo de situação.
5. Card do horário fixo existente: dia e horário com ícones, mantém "Editar" e "Encerrar".

## Global Constraints

- Textos em português do Brasil, no tom do app ("Livre", "Fechado", "Marcar as N").
- Cor só por token do tema (`bg-surface`, `text-muted`, `bg-ok-bg`…), sem `dark:`; ícones só de `@/components/ui/Icon` (`calendar`, `clock`, `refresh` existem).
- Alvos de toque com `min-h-11`; grupos de botões com `role="group"` e `aria-label`.
- Sem dependência nova, sem migration.
- `bookAllAction` e `createFixedSlotAction` não mudam de contrato.

## Review Focus

1. Dia da semana sem expediente (ex.: domingo): a grade mostra "Sem horário livre nesse dia." e o botão de fixar fica desligado, em vez de grade vazia muda.
2. Mudando um horário fixo existente: o horário atual da série tem que aparecer na grade (os horários da própria série não contam como ocupados, `slotId`).
3. Horário escolhido que deixa de existir ao trocar o dia: seleciona o primeiro horário livre do novo dia, nunca envia um horário fora da grade.
4. Dias avulsos com pacote quase no fim (1 sessão): só deixa marcar 1; com 0 sessões o botão nem aparece.
5. Falha de rede ao buscar horários: mostra "Tentar de novo" (mesmo `PreviewState`), sem travar a folha.

---

### Task 1: `freeTimes` no servidor e `freeTimesAction`

**Files:**
- Modify: `src/features/fixed-slots/core.ts`
- Modify: `src/features/fixed-slots/actions.ts`
- Test: `tests/db/fixed-slots.test.ts`

**Interfaces:**
- Produces: `freeTimes(tx: Tx, input: { clientId: string; serviceIds: string[]; dates: string[]; slotId?: string; professionalId?: string }): Promise<{ date: string; times: string[] }[]>` — uma entrada por data pedida, na ordem pedida; `times` vazio quando o dia está fechado ou cheio.
- Produces: `freeTimesAction(input: unknown): Promise<ActionResult<{ date: string; times: string[] }[]>>` — zod `{ clientId: id, serviceIds, dates: z.array(dateStr).min(1).max(31), slotId: id.optional() }`, mesmo escopo/permissão de `previewFixedAction`.

- [ ] **Step 1: Teste que falha** em `tests/db/fixed-slots.test.ts`: `it("freeTimes: horários livres do dia, sem o ocupado e vazio no dia fechado")` — com o expediente padrão do tenant de teste e um agendamento numa sexta às 18:00 (duração do serviço do teste), `freeTimes(tx, { clientId: C, serviceIds: [S], dates: [FRIDAY, SUNDAY] })` devolve `[{ date: FRIDAY, times: expect.not.arrayContaining(["18:00"]) }, { date: SUNDAY, times: [] }]` e `times` da sexta contém `"09:00"`. Segundo caso: com `slotId` da série que ocupa 18:00, `"18:00"` volta a aparecer.
- [ ] **Step 2:** `npx vitest run tests/db/fixed-slots.test.ts -t freeTimes` → FAIL (`freeTimes` não existe).
- [ ] **Step 3:** Implementar `freeTimes` reaproveitando `bookable`, `slotProfessional` e `loadAgenda(tx, primeira, última, svc.bufferMin, who, slotId)`; para cada data, `freeSlots({ date, day: agenda.week[weekdayOf(date)] ?? null, durationMin: svc.durationMin, busy: [...agenda.busy, ...agenda.blocks], notBefore: new Date() })`. Serviço inválido → `dates.map(date => ({ date, times: [] }))`. Depois a ação, copiando o formato de `previewFixedAction`.
- [ ] **Step 4:** Rodar o teste → PASS.
- [ ] **Step 5:** Commit `feat(horario-fixo): horários livres por data no servidor`.

### Task 2: Grade de horários no lugar do campo digitado

**Files:**
- Modify: `src/features/fixed-slots/FixedSlotForm.tsx` (`DayTimeFields`, novo `useFreeTimes`, `FixedSlotForm`)
- Modify: `src/features/fixed-slots/BookAllList.tsx`
- Test: `tests/unit/fixed-slots-ui.test.tsx`, `tests/unit/fixed-slots-card.test.tsx`

**Interfaces:**
- Consumes: `freeTimesAction` (Task 1).
- Produces: `useFreeTimes(input: { clientId: string; serviceIds: string[]; dates: string[]; slotId?: string }): { times: string[] | null; error: ErrorCode | null; retry: () => void }` — `times` é a união ordenada dos horários das datas pedidas; `null` enquanto carrega (mesmo padrão de `usePreview`: chave JSON, debounce 250 ms, descarta resposta velha).
- Produces: `DayTimeFields` ganha `times: string[] | null; error: ErrorCode | null; retry: () => void; keep?: string` (`keep` = horário atual da série, sempre na grade). O horário vira `role="group" aria-label="Horário"` com um `choiceChip` por horário (`aria-pressed`).

- [ ] **Step 1: Testes que falham.** Nos mocks de `@/features/fixed-slots/actions` dos dois testes, adicionar `freeTimesAction: ({ dates }) => ok(dates.map(date => ({ date, times: ["09:00", "17:00", "18:00", "18:30"] })))`. Trocar `fireEvent.change(getByLabelText("Horário"), …)` por `fireEvent.click(await within(getByRole("group", { name: "Horário" })).findByRole("button", { name: "18:00" }))`. Novos casos em `fixed-slots-ui.test.tsx`:
  - `it("horário: só os livres, e o dia fechado avisa")` — com o mock devolvendo `times: []` para domingo, clicar "domingo" mostra `"Sem horário livre nesse dia."` e o botão `/^Fixar/` fica `disabled`.
  - `it("trocar o dia sem o horário escolhido seleciona o primeiro livre")` — escolher 18:30, trocar para um dia cujo mock devolve `["10:00"]`, esperar botão `"Fixar toda <dia>, 10:00"`.
  - `it("falha ao buscar horários mostra Tentar de novo")` — mock rejeita uma vez; aparece o botão "Tentar de novo".
- [ ] **Step 2:** `npx vitest run tests/unit/fixed-slots-ui.test.tsx tests/unit/fixed-slots-card.test.tsx` → FAIL.
- [ ] **Step 3:** Implementar. Datas pedidas: em `FixedSlotForm`, as 2 próximas ocorrências do dia da semana a partir de hoje (`firstDates({ weekday, time, everyWeeks: 1, startsOn: todayStr() }, todayStr(), 2)`); em `BookAllList`, as mesmas. Quando `times` chega e não contém `time` (nem é `keep`), `onTime(times[0])` num `useEffect`. Grade vazia → texto "Sem horário livre nesse dia." e o botão de envio `disabled`. Carregando ou erro → `PreviewState`. Valor inicial de `time` continua `"18:00"`/`initial.time` até a grade chegar.
- [ ] **Step 4:** Rodar os dois testes → PASS.
- [ ] **Step 5:** Commit `feat(horario-fixo): horário escolhido entre os livres`.

### Task 3: Cards das datas com ícones

**Files:**
- Modify: `src/features/fixed-slots/FixedSlotForm.tsx` (`DateRow`)
- Test: `tests/unit/fixed-slots-ui.test.tsx`

**Interfaces:**
- Produces: `DateRow` mantém as props; a linha passa a ser: bloco do dia (semana + número), depois `<Icon name="calendar">` + `dd/mm` e `<Icon name="clock">` + horário em `font-bold`, detalhe embaixo em `text-muted`, selo à direita.

- [ ] **Step 1:** Teste `it("cada data mostra dia e horário com ícones")`: na lista "Próximas", o 1º item contém `getByText("18:00")` e dois `svg` com `aria-hidden="true"`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Ajustar `DateRow` (ícones `size={14}`, `aria-hidden`).
- [ ] **Step 4:** Rodar → PASS.
- [ ] **Step 5:** Commit `feat(horario-fixo): cards das datas com dia e horário em destaque`.

### Task 4: "Agendar sessões do pacote" na ficha (Horário fixo ou Dias avulsos)

**Files:**
- Create: `src/features/fixed-slots/PickDaysList.tsx`
- Modify: `src/features/fixed-slots/FixedSheets.tsx` (nova `PackageScheduleSheet`)
- Modify: `src/features/fixed-slots/ClientFixedCard.tsx`
- Test: `tests/unit/fixed-slots-card.test.tsx`

**Interfaces:**
- Consumes: `useFreeTimes` (Task 2), `DateRow` (Task 3), `bookAllAction`, `FixedSlotForm`.
- Produces: `PickDaysList({ clientId, serviceIds, count, pending, onSubmit }: { clientId: string; serviceIds: string[]; count: number; pending: boolean; onSubmit: (items: { date: string; time: string }[]) => void })` — pede `useFreeTimes` por dia para os próximos 28 dias (`dates` = hoje..hoje+27), mostra só os dias com horário (`DateRow` com selo "Livre"); tocar num dia abre a grade de horários dele (`role="group" aria-label="Horários de dd/mm"`); escolher marca o dia (selo vira o horário, `aria-pressed`); tocar de novo desmarca. Bloqueia novos dias quando `escolhidos === count` (texto "Já escolheu as N"). Botão `Marcar N` (N = escolhidos), desligado com 0. Precisa de um `useFreeTimesByDate` ou o hook devolvendo também `byDate: { date: string; times: string[] }[]` — decidir pelo segundo (um hook só).
- Produces: `PackageScheduleSheet(props: SheetProps & { clientId: string; pkg: FixablePackage; onDone: () => void })` — passo 1: radiogroup "Como agendar" com **Horário fixo** ("Mesmo dia e hora sempre.") e **Dias avulsos** ("Escolha cada sessão."), seletor de serviço se houver mais de um, botão "Continuar"; passo 2: `FixedSlotForm` (salva com `createFixedSlotAction`, igual `FixedSlotSheet`) ou `PickDaysList` com `count = min(total - used, 30)` (salva com `bookAllAction({ clientId, clientPackageId: pkg.id, serviceIds, items })`, toast "Sessões marcadas"). Botão Voltar no passo 2.
- `ClientFixedCard`: sem horário fixo e com pacote, o link vira botão `btn-tint` "Agendar sessões do pacote" (ícone `calendar`) que abre `PackageScheduleSheet`. Com horário fixo, o subtítulo do card mostra `<Icon calendar> Toda sexta` e `<Icon clock> 18:00` (de `slot.rule`), mantendo "Editar" e "Encerrar horário fixo".

- [ ] **Step 1: Testes que falham** em `fixed-slots-card.test.tsx`:
  - `it("ficha com pacote oferece Horário fixo ou Dias avulsos")` — botão "Agendar sessões do pacote" → radios `/Horário fixo/` e `/Dias avulsos/`.
  - `it("dias avulsos: marca até as sessões que faltam e envia")` — pacote com 2 restantes; escolher dia 1 às 09:00 e dia 2 às 17:00; o 3º dia fica `disabled`; "Marcar 2" chama `bookAll` com `items` `[{date: d1, time: "09:00"}, {date: d2, time: "17:00"}]` e `clientPackageId`.
  - `it("pacote sem sessão sobrando não mostra o botão")`.
  - `it("card do horário fixo mostra dia e horário com ícones")` — com `fixed.slot` existente, aparecem "18:00", "Editar" e "Encerrar horário fixo".
- [ ] **Step 2:** `npx vitest run tests/unit/fixed-slots-card.test.tsx` → FAIL.
- [ ] **Step 3:** Implementar `PickDaysList`, `PackageScheduleSheet` e as mudanças no card.
- [ ] **Step 4:** Rodar → PASS.
- [ ] **Step 5:** Commit `feat(horario-fixo): agendar sessões do pacote pela ficha do cliente`.

### Task 5: Conferir e abrir o PR

- [ ] `npx tsc --noEmit`, `npm run lint`, `npx vitest run tests/unit` → tudo verde (testes de banco rodam no CI).
- [ ] Ver na tela (dev server local, ficha de cliente com pacote): grade, dias avulsos e card; prints em `docs/evidencias/`.
- [ ] Push da branch `claude/horario-fixo-padroniza`, PR rascunho com prints, acompanhar o CI.
