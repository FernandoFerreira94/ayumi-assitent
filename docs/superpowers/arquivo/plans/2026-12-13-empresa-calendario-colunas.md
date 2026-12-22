# Empresa: Calendário e Painel por profissional · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (um Sonnet só, sem segundo revisor; você mesmo roda typecheck/lint/testes). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** dia da agenda em colunas por profissional (tablet/desktop), cor da profissional nos cards e pontinhos, lista no celular, bloquear por profissional, arrastar entre colunas e agendar na ordem cliente → profissional → serviços dela → horários dela.

**Architecture:** o `AgendaDay` ganha um "modo equipe" (2+ escolhas, filtro "Todas", tela ≥768 px) em que a posição de cada bloco vem de uma função pura nova `professionalColumns` em `agenda-grid.ts`. A cor da profissional entra no `ProfessionalOption`. O celular em "Todas" usa um componente de lista novo. Nada de migration.

**Tech Stack:** Next.js (App Router, server actions), React, Drizzle/Postgres, Tailwind v4, vitest, Playwright.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-13-empresa-calendario-colunas-design.md` + prancha `Projetos\bubbly\empresa-calendario\prancha-calendario-colunas.html`.

## Global Constraints
- Branch de trabalho `claude/project-thread-pq394v` (sai de `claude/empresa`); PR rascunho para `claude/empresa`. Nunca main. Rodar no worktree próprio no PC (`Projetos\ayumi-cal-colunas`), banco só `_test`, nunca `.env.local`.
- Sem migration. Sem segundo revisor: ao fim de cada task rode `pnpm typecheck`, `pnpm lint` e os testes da task.
- Individual (1 profissional ativa) e login de profissional: nada muda na tela.
- Coluna mínima 220 px; 1 = largura de hoje; 2 = até 900 px; 3+ = largura toda, rolagem lateral com a hora fixa; Painel com >3 profissionais: lateral desce.
- Cor sem valor salvo, pela posição: `lav, rosa, verde, azul, mel, lilas` (repete depois da 6ª).
- Textos: "Estabelecimento todo", "Atende ela", "N hoje", "Passar para {Nome}?", "Quem vai atender?". Fonte de campo ≥16 px, ação em folha/diálogo.
- Ao terminar: atualizar `docs/modulos/agenda.md` e rodar `graphify update .`.

## Review Focus
1. Bloqueio do estabelecimento todo (`professional_id` null) e pausa precisam aparecer em TODAS as colunas, não só na primeira → teste em Task 1.
2. Profissional desativada com atendimento antigo no dia: o card não pode sumir → coluna extra no fim com o nome dela (Task 1 teste).
3. Arrastar para a coluna de quem já tem horário ali: servidor recusa com `SLOT_TAKEN` e o card volta → teste db em Task 5.
4. Gerente/dona trocando a profissional para alguém de outro salão ou inativa: recusar → teste db em Task 5.
5. Cliente cujo histórico é com profissional hoje inativa: sugestão ignora inativas → teste db em Task 7.

---

### Task 1: Cor da profissional e colunas (regras puras)

**Files:**
- Create: `src/features/team/colors.ts`
- Modify: `src/features/team/agenda-scope.ts` (`ProfessionalOption` ganha `color: ServiceColor`), `src/features/team/agenda-scope-server.ts` (`loadAgendaScope` preenche `color`)
- Modify: `src/features/appointments/agenda-grid.ts`
- Test: `tests/unit/team-colors.test.ts`, `tests/unit/agenda-grid.test.ts` (acrescentar)

**Interfaces:**
- Produces: `proColor(color: string | null, index: number): ServiceColor`; `ProfessionalOption = { id; label; color: ServiceColor; week?: Day[] }`; `professionalColumns(spans: (Placed & { professionalId?: string | null })[], proIds: string[]): { cols: string[]; place: Map<string, { pro: number; col: number; cols: number; all?: true }> }` (`cols` = ids das colunas na ordem: `proIds` + inativas que aparecem no dia; `all` = ocupa todas as colunas; `col/cols` = subcoluna dentro da coluna dela, reaproveitando `layoutColumns`).

- [ ] **Step 1: testes que falham**
```ts
expect(proColor("rosa", 0)).toBe("rosa");
expect(proColor(null, 0)).toBe("lav");
expect(proColor("xpto", 2)).toBe("verde");
expect(proColor(null, 6)).toBe("lav");
const { cols, place } = professionalColumns(
  [{ id: "a", start: 600, end: 645, professionalId: "p1" },
   { id: "b", start: 600, end: 660, professionalId: "p2" },
   { id: "c", start: 610, end: 640, professionalId: "p2" },
   { id: "feriado", start: 720, end: 780, professionalId: null },
   { id: "velha", start: 900, end: 930, professionalId: "inativa" }], ["p1", "p2"]);
expect(cols).toEqual(["p1", "p2", "inativa"]);
expect(place.get("a")).toEqual({ pro: 0, col: 0, cols: 1 });
expect(place.get("b")).toMatchObject({ pro: 1, cols: 2 });
expect(place.get("feriado")).toMatchObject({ all: true });
```
- [ ] **Step 2:** `pnpm test tests/unit/team-colors.test.ts tests/unit/agenda-grid.test.ts` → FAIL.
- [ ] **Step 3:** implementar `proColor` (usa `isServiceColor` de `services/catalog.ts`) e `professionalColumns` (agrupa por profissional e chama `layoutColumns` em cada grupo; `professionalId` null/ausente = `all`). Em `loadAgendaScope`, `color: proColor(p.color, i)` com `i` = índice entre as ativas.
- [ ] **Step 4:** testes passam; `pnpm typecheck` (corrigir quem monta `ProfessionalOption` sem `color`).
- [ ] **Step 5:** commit `feat(agenda): cor da profissional e colunas por profissional (regras)`.

### Task 2: Grade em colunas no desktop + cor no card

**Files:**
- Modify: `src/features/appointments/AgendaDay.tsx`, `src/features/appointments/DaySchedule.tsx`, `src/app/globals.css` (bloco da agenda)
- Test: `tests/unit/agenda-day-team.test.tsx` (novo), e2e `tests/e2e/calendario-colunas.spec.ts` (novo)

**Interfaces:**
- Consumes: Task 1.
- Produces: prop `team?: { columns: { id: string; label: string; color: ServiceColor; count: number; shift: Span | null }[] }` no `AgendaDay` (DaySchedule monta só quando `!prof && team.choices.length >= 2`); `AgendaAppointment.proColor?: ServiceColor`.

- [ ] **Step 1: teste unit (Testing Library, `matchMedia` ≥768)** com 3 colunas: renderiza 3 cabeçalhos (`role="columnheader"`, texto "Bia" e "3 hoje"); card da Bia tem `data-color="rosa"`; bloqueio com `professionalId: null` tem largura das 3 colunas (`style.left` começa em `LEFT` e `width` = 100% − LEFT). Com `matchMedia` <768 não há `columnheader`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** no modo equipe (`team && useIsWide()`): `place()` usa `professionalColumns`; `left = LEFT + (pro + col/cols) * colW`, `width = colW/cols − GAP`, com `colW = (100% − LEFT)/n`; `all` = largura toda. Cabeçalho sticky acima da grade (avatar com iniciais em `var(--svc-<cor>-soft/-ink)`, nome, "N hoje"). Hachura (`.ag-col-off`) por coluna onde `shift` é null ou fora dele. `data-color` do card = `proColor` no modo equipe (também no celular), senão `color` do serviço. `tapEmpty`: no modo equipe descobre a coluna pelo `clientX` e abre o agendar com `professionalId` dela.
- [ ] **Step 4:** unit passa. e2e (dona com 3 profissionais seed, viewport 1440): 3 cabeçalhos visíveis; clicar vazio na coluna "Bia" abre a folha com "Bia" marcada.
- [ ] **Step 5:** commit `feat(agenda): dia em colunas por profissional no desktop`.

### Task 3: Largura (Calendário e Painel)

**Files:**
- Modify: `src/app/(app)/calendario/layout.tsx`, `src/app/(app)/agenda/page.tsx`, `src/features/appointments/AgendaDay.tsx`, `src/app/globals.css`
- Test: e2e em `tests/e2e/calendario-colunas.spec.ts`

**Interfaces:** Consumes: `team.columns.length` (Task 2).

- [ ] **Step 1: e2e que falha:** viewport 1440 com 3 profissionais: largura da grade > 1000 px; com 2: ≤ 900 px; com 6 em 1280: cada coluna ≥ 220 px e a grade rola de lado (`scrollWidth > clientWidth`) com a coluna de horas visível depois de rolar.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** grade em contêiner `overflow-x-auto` com `min-width: calc(48px + n * 220px)`, coluna de horas `position: sticky; left: 0`. `PageShell` do Calendário recebe `wide` quando há 3+ colunas (o layout já carrega o escopo; repassar a contagem). Wrapper com `max-w-[900px] mx-auto` para 2. Painel: `lg:grid-cols-[minmax(0,1fr)_340px]` vira uma coluna quando `scope.choices.length > 3` (aside abaixo, em 2 colunas).
- [ ] **Step 4:** e2e passa.
- [ ] **Step 5:** commit `feat(agenda): largura da agenda cresce com a equipe`.

### Task 4: Pontinhos por cor + lista do celular

**Files:**
- Modify: `src/features/appointments/WeekStrip.tsx` (`WeekDay` ganha `dots?: ServiceColor[]`), `src/features/appointments/DaySchedule.tsx`, `src/features/dashboard/MiniMonth.tsx` (+ seus dados em `dashboard/data.ts`)
- Create: `src/features/appointments/TeamDayList.tsx`
- Test: `tests/unit/week-dots.test.ts` (regra pura `dayDots(rows, colorOf, max=4)` em `agenda-grid.ts`), `tests/unit/team-day-list.test.tsx`

**Interfaces:**
- Produces: `dayDots(rows: { professionalId: string }[], colorOf: Map<string, ServiceColor>): ServiceColor[]` (cores únicas na ordem das colunas, máx 4); `TeamDayList({ appointments, columns, onOpen(id) })`.

- [ ] **Step 1: testes:** `dayDots` com 5 profissionais → 4 cores na ordem da equipe; sem linhas → `[]`. `TeamDayList` com 3 itens: em ordem de horário, cada linha tem "● Bia" e `aria-label` com hora, cliente e profissional; clicar chama `onOpen`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** WeekStrip desenha até 4 bolinhas (`data-dots`) quando `dots` vem; sem `dots` segue o pontinho de hoje (Individual). MiniMonth idem. No `AgendaDay`, modo equipe e `!useIsWide()` → renderiza `TeamDayList` no lugar da grade (folha de detalhe é a mesma).
- [ ] **Step 4:** testes passam.
- [ ] **Step 5:** commit `feat(agenda): pontinhos por profissional e lista do dia no celular`.

### Task 5: Arrastar para outra coluna troca a profissional

**Files:**
- Modify: `src/features/appointments/core.ts` (`moveAppointment` ganha `professionalId?: string`), `src/features/appointments/actions.ts` (`rescheduleAppointment` ganha `professionalId?: string | null` no fim), `src/features/appointments/AgendaDay.tsx`
- Test: `tests/db/move-professional.test.ts`

**Interfaces:** Produces: `moveAppointment(tx, tenantId, id, startsAt, endsAt, notice?, professionalId?)`.

- [ ] **Step 1: testes db:** mover para p2 livre → `professional_id` = p2; mover para p2 ocupada no horário → `SLOT_TAKEN`; ação com profissional inativa ou de outro salão → `FORBIDDEN`/`INVALID` sem mudar nada; login de profissional nunca troca (`FORBIDDEN`).
- [ ] **Step 2:** rodar `pnpm test tests/db/move-professional.test.ts` (banco `_test`) → FAIL.
- [ ] **Step 3:** core atualiza `professional_id` junto do horário (a exclusão por profissional do banco já barra conflito; `overlapsBlock` com a nova). Ação valida com `bookingProfessionalId(scope, id)` igual ao agendar e `canAs(me, "agenda.edit", novo)`. Cliente: no modo equipe o arraste também acompanha `clientX`; soltou em outra coluna → diálogo "Passar para {Nome}?" (Passar / Voltar) antes da pergunta de avisar a cliente que já existe.
- [ ] **Step 4:** testes passam; teste manual de arrastar no e2e não é obrigatório.
- [ ] **Step 5:** commit `feat(agenda): arrastar entre colunas troca a profissional`.

### Task 6: Bloquear só ela ou o estabelecimento todo

**Files:**
- Modify: `src/features/blocks/NewBlockSheet.tsx`, `src/features/blocks/actions.ts`, `src/features/appointments/DaySchedule.tsx` (passa `choices` e `defaultId`)
- Test: `tests/db/block-professional.test.ts`

- [ ] **Step 1: testes db:** dona cria com `professionalId=""` → bloco com `professional_id` null; com p2 → p2; profissional logada sempre na própria, ignorando o campo.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** folha mostra chips "Estabelecimento todo" + uma por profissional (bolinha na cor), marcada a do filtro (ou "Estabelecimento todo" em "Todas"); só com 2+ escolhas. Ação: dona/gerente usa o campo (validado contra as ativas); profissional segue `ownAgendaId(me)`.
- [ ] **Step 4:** testes passam.
- [ ] **Step 5:** commit `feat(bloqueios): bloquear por profissional ou o estabelecimento todo`.

### Task 7: Agendar com passo "Quem vai atender?"

**Files:**
- Modify: `src/features/appointments/BookingSteps.tsx`, `src/features/appointments/actions.ts`
- Create: `src/features/appointments/suggest-professional.ts`
- Test: `tests/db/suggest-professional.test.ts`, `tests/unit/booking-steps-pro.test.tsx`

**Interfaces:**
- Produces: `suggestProfessional(tx, clientId: string, activeIds: string[]): Promise<string | null>` (mais frequente nos últimos 10 atendimentos não cancelados da cliente entre as ativas; empate = a do mais recente); action `bookingProfessionalHint(clientId: string): Promise<ActionResult<{ suggestedId: string | null; nextFree: Record<string, string | null> }>>` (`nextFree` = primeiro horário livre de hoje de cada uma, via `bookingSlots(today, [], 30, id)`).
- Consumes (depende da thread Serviços): `servicesForProfessional(tx, professionalId)`; action `bookingServicesFor(professionalId: string): Promise<ActionResult<ServiceOption[]>>`.

- [ ] **Step 1: testes:** db: cliente com 3 visitas na Bia e 1 na Dona → Bia; Bia inativa → Dona; sem histórico → null; empate 1×1 → a do atendimento mais recente. Unit: com 2+ `professionals`, `STEPS` = `["Cliente","Profissional","Serviço","Quando","Conferir"]`; a sugerida aparece marcada com "Atende ela"; com 1 profissional o passo não existe; vindo da coluna (`professionalId` + `time`) o passo é pulado; os chips de profissional saem do "Quando?" (fica a pílula "● Bia").
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** passo novo entre Cliente e Serviço (refatorar `StepIx`/`nextAfter`/`skip` para 5 passos). Ao escolher a profissional, o passo Serviço carrega `bookingServicesFor(id)` e mostra só esses, com preço/tempo deles; serviços já escolhidos que ela não faz saem. **Se `servicesForProfessional` ainda não estiver na `claude/empresa` quando chegar aqui, faça o resto da task com a lista de hoje (`p.services`) e deixe `bookingServicesFor` devolvendo ela, com um `// TODO thread Serviços` e avise no PR.** Pacote/plano da cliente segue como hoje (a thread de Planos filtra por profissional).
- [ ] **Step 4:** testes passam; e2e existentes do agendar (`tests/e2e/agendar*.spec.ts`) continuam verdes: rodar só eles.
- [ ] **Step 5:** commit `feat(agendar): passo Quem vai atender com sugestão pelo histórico`.

### Task 8: Ficha, índice e PR

- [ ] Atualizar `docs/modulos/agenda.md` (seção "Colunas por profissional (13/12)": modo equipe, `professionalColumns`, `proColor`, `dayDots`, `TeamDayList`, mover profissional, bloquear por profissional, passo Profissional, testes).
- [ ] `pnpm typecheck && pnpm lint && pnpm test` (unit) verdes; `graphify update .`.
- [ ] Commit `docs(agenda): colunas por profissional`, push, marcar o PR rascunho para `claude/empresa` como pronto e avisar a thread com prints (1440 e iPhone 15) em `/mnt/project-files/empresa-calendario/prints/`.
