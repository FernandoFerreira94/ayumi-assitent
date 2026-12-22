# Agendamentos por profissional Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Separar /agendamentos por profissional (chips no celular, colunas no desktop) e criar o `SummaryCard` padrão.

**Architecture:** Servidor passa `professionalId` em cada linha e a lista de profissionais ativos; filtro e agrupamento são funções puras em `deposit-list.ts`, usadas pelo `DepositAgenda` (cliente). `SummaryCard` é componente de UI genérico em `src/components/ui/`.

**Tech Stack:** Next.js (app router), React, Tailwind v4, drizzle, vitest + testing-library, Playwright.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-13-agendamentos-profissional-design.md` + prancha `C:\Users\ferna\Desktop\WebCode\Projetos\bubbly\prancha-agendamentos-profissional.html` (fonte visual: copie medidas, sombras e textos dela).

## Global Constraints
- Base: worktree novo `C:\Users\ferna\Desktop\WebCode\Projetos\ayumi-agendamentos-pro` a partir de `origin/claude/empresa-merge-main`, branch `claude/agendamentos-profissional`. PR rascunho para `claude/empresa-merge-main`. NUNCA para main, NUNCA mergear.
- Sem migration. Nunca usar `.env.local` (produção); testes de banco só em Postgres `_test` local.
- Git/pnpm/testes pelo PowerShell do PC (desktop-commander do device). `pnpm install` no worktree novo.
- Não alterar `src/features/appointments/AppointmentCard.tsx`.
- Parâmetro de URL do filtro: `quem` (não `profissional`, que já é do Ver atendimentos).
- Textos pt-BR exatos: "Todos", "Lista", "Por profissional", "Agenda livre", "Nada marcado nesse período.", "N atendimento(s)", "R$ X de sinal", "R$ X pedido".
- Fonte ≥16 px em inputs; alvos de toque ≥44 px; regra de leveza (nada extra no Individual).
- Ao final: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `graphify update .`, atualizar a ficha do módulo em `docs/modulos/` (Agendamentos). Sem segundo revisor: o executor se autochecа.

## Review Focus
- Salão com 1 profissional ativo: sem chips, sem toggle, sem Dot nas linhas (igual hoje, só o card novo).
- `?profissional=&de=&ate=` (Ver atendimentos): sem chips/colunas; `?quem=` ignorado.
- Profissional inativo com agendamento futuro: linha aparece em "Todos"; não ganha coluna nem chip (fica fora do agrupamento, e o filtro por id ativo não a mostra).
- `?quem=` com id que não está na lista: tratado como "Todos".
- `hideMoney`: colunas sem R$ no topo.

---

### Task 1: Dados por profissional

**Files:**
- Modify: `src/features/appointments/pendencias.ts` (`appointmentRows` ganha `professionalId: appointments.professionalId`)
- Modify: `src/features/appointments/deposit-list.ts`
- Modify: `src/app/(app)/agendamentos/page.tsx`
- Test: `tests/unit/deposit-list.test.ts`

**Interfaces:**
- Produces (em `deposit-list.ts`):
  - `DepositItem` ganha `professionalId: string`.
  - `export type ProOption = { id: string; name: string; color: string | null }`
  - `export function inProfessional<T extends DepositItem>(items: T[], id: string | null): T[]` (null = todos)
  - `export type ProColumn<T> = { pro: ProOption; items: T[]; count: number; cents: number; depositCents: number; requestedCents: number }`
  - `export function byProfessional<T extends DepositItem>(items: T[], pros: ProOption[]): ProColumn<T>[]` — uma coluna por pro na ordem recebida (inclusive vazias); `cents` = soma de `payment.paidCents + payment.remainingCents` (total do atendimento); `depositCents` = soma de `paidCents` dos itens do grupo `deposit`; `requestedCents` = soma de `requestedCents` do grupo `requested`.
  - `export const isProParam = (v: unknown, pros: ProOption[]): v is string`
- Page: `DepositAgenda` recebe nova prop `pros: ProOption[]` = profissionais ativos (`listProfessionals(tx)` filtrado `active`) quando houver 2+, senão `[]`; sempre `[]` no modo `one` (intervalo fixo). E `initialPro: string | null` de `sp.quem` validado com `isProParam`.

- [ ] **Step 1: testes falhando** em `tests/unit/deposit-list.test.ts`: `inProfessional` com null devolve tudo e com id devolve só os dela; `byProfessional` mantém ordem, cria coluna vazia (count 0, cents 0), ignora item de id fora da lista, soma `depositCents`/`requestedCents` certos; `isProParam` false para id desconhecido e para não-string.
- [ ] **Step 2:** `pnpm vitest run tests/unit/deposit-list.test.ts` → FAIL.
- [ ] **Step 3:** implementar as funções, o campo em `appointmentRows`, `professionalId` no map da página e as props novas (DepositAgenda só aceita e ignora por enquanto).
- [ ] **Step 4:** teste → PASS; `pnpm typecheck` → sem erros (corrija usos de `appointmentRows`/`DepositItem` que quebrarem, ex.: `tests/unit/deposit-agenda-range.test.tsx`).
- [ ] **Step 5:** commit `feat(agendamentos): linhas com profissional e agrupamento por profissional`.

### Task 2: SummaryCard

**Files:**
- Create: `src/components/ui/SummaryCard.tsx`
- Modify: `src/app/globals.css` (tokens `--card-shadow` e `--card-shadow-hover`, valores da prancha)
- Modify: `src/features/appointments/DepositAgenda.tsx` (os 4 cards passam a usar `SummaryCard`; tira `border-[1.5px]` e `TONE.card`)
- Test: `tests/unit/summary-card.test.tsx`

**Interfaces:**
- Produces:
```ts
export type SummaryTone = "ok" | "wait" | "primary" | "rose" | "blue";
export function SummaryCard(props: {
  tone: SummaryTone; icon: IconName; label: string; value: string; hint?: string;
  count?: number; zero?: boolean;            // zero = valor em cinza
  pressed?: boolean; onClick?: () => void;   // com onClick vira <button aria-pressed>, senão <div>
  className?: string;
}): JSX.Element
```
  Tons: ok = texto `--ok`, círculo `#23a26d`, fundo selecionado `--ok-bg`; wait = `--wait`/`#e0a21a`/`--wait-bg`; primary = `--primary-text`/`--primary`/`--soft`; rose = `--svc-rosa-ink`/`#d6457a`/`--svc-rosa-soft`; blue = `--svc-azul-ink`/`#2f6fd6`/`--svc-azul-soft`. Use o tipo de nome de ícone que `Icon` já exporta.

- [ ] **Step 1: teste falhando**: com `onClick` renderiza `button` com `aria-pressed` igual a `pressed` e chama `onClick` ao clicar; sem `onClick` não há `button`; `zero` aplica a classe de valor cinza (`data-zero="true"` no valor); `count` aparece quando definido.
- [ ] **Step 2:** `pnpm vitest run tests/unit/summary-card.test.tsx` → FAIL.
- [ ] **Step 3:** implementar conforme prancha (seção 4) e trocar no `DepositAgenda` (deposit/paid = ok, requested = wait, none = primary; `zero` quando `cents === 0`).
- [ ] **Step 4:** teste → PASS; `pnpm vitest run tests/unit/deposit-agenda-range.test.tsx` → PASS.
- [ ] **Step 5:** commit `feat(ui): SummaryCard padrão nos cards de Agendamentos`.

### Task 3: Chips e Dot na lista

**Files:**
- Modify: `src/features/appointments/DepositAgenda.tsx`
- Test: `tests/unit/deposit-agenda-pros.test.tsx`

**Interfaces:**
- Consumes: `inProfessional`, `ProOption` (Task 1); `Dot` de `@/features/team/Dot` (`size="sm"`).

Regras: com `pros.length >= 2` mostra a fileira de chips logo abaixo dos cards (todas as larguras; no md+ só quando a visão é "Lista"); chip = `Dot sm` + `nome · N` (N = itens do período/busca daquela pessoa); "Todos" primeiro; tocar filtra (`inProfessional`) antes de `summarize`, então os cards refletem o filtro; tocar no escolhido volta a "Todos"; `syncUrl` grava/apaga `quem`. Em "Todos" e com 2+ pros, cada linha mostra `Dot sm` + nome entre a hora e o cliente (no celular só o `Dot`).

- [ ] **Step 1: teste falhando**: com 2 pros, chips "Todos", "Ana · 2", "Bia · 1" aparecem; clicar "Bia · 1" deixa só a linha da Bia e o card do grupo dela com o valor dela; com 1 pro não há grupo "Quem atende"; com `fixedRange` não há chips.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar (grupo com `role="group" aria-label="Quem atende"`, chips `aria-pressed`, min-h-11). **Step 4:** rodar → PASS.
- [ ] **Step 5:** commit `feat(agendamentos): filtro por profissional em chips`.

### Task 4: Colunas no desktop

**Files:**
- Create: `src/features/appointments/ProfessionalColumns.tsx`
- Modify: `src/features/appointments/DepositAgenda.tsx`
- Test: `tests/unit/deposit-agenda-pros.test.tsx` (mesmo arquivo)

**Interfaces:**
- Consumes: `byProfessional`, `ProColumn` (Task 1).
- Produces: `export function ProfessionalColumns<T extends AgendaItem>(p: { columns: ProColumn<T>[]; now: Date; hideMoney: boolean; onOpen: (id: string) => void; renderRow: (x: T) => ReactNode }): JSX.Element`. As linhas reaproveitam o mesmo markup de linha do `DepositAgenda` (extraia a linha atual para uma função local `AgendaRow` e passe-a como `renderRow`, sem Dot dentro da coluna).

Regras: toggle `role="group" aria-label="Visão"` com "Lista" e "Por profissional", só em md+ e só com 2+ pros; estado inicial "Lista", lido/salvo em `localStorage` `bubbly.agendamentos.view` (ler no `useEffect` para não quebrar a hidratação). Em "Por profissional": chips somem; colunas de 282 px, `overflow-x-auto`, gap 14 px; cabeçalho = `Dot`, nome, "N atendimento(s)" ou "Nenhum no período", total (`brl`) e sub-linha "R$ X de sinal" (verde) ou "R$ X pedido" (âmbar) ou nada; dentro, grupos por dia (`byDay` + `dayHeading`); coluna vazia = caixa tracejada "Agenda livre" + "Nada marcado nesse período.". Cards de grupo e busca continuam filtrando as colunas. `hideMoney` esconde total e sub-linha.

- [ ] **Step 1: teste falhando**: clicar "Por profissional" mostra 1 coluna por pro (heading com o nome), coluna sem itens mostra "Agenda livre", clicar numa linha chama a abertura da folha (a folha com o nome do cliente aparece), e grava `localStorage`.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** rodar → PASS.
- [ ] **Step 5:** commit `feat(agendamentos): visão por profissional em colunas`.

### Task 5: Verificação, docs e PR

- [ ] `pnpm typecheck && pnpm lint && pnpm test` → tudo verde (se algum falhar, rodar de novo só os que falharam após corrigir).
- [ ] e2e existente: subir Postgres `_test` local (ver memória/AGENTS.md) e rodar `npx playwright test tests/e2e/agendamentos.spec.ts --project=iphone-15 --trace off` → PASS (o card novo mantém os nomes acessíveis "Sinal pago" etc.; ajuste o seletor do teste só se ele dependia da borda).
- [ ] Print local (Playwright, deviceScaleFactor 2) de /agendamentos em 390 px e 1440 px com 3 profissionais no banco de teste, salvos em `C:\Users\ferna\Desktop\WebCode\Projetos\bubbly\prints-agendamentos-profissional\`.
- [ ] Atualizar a ficha do módulo de Agendamentos em `docs/modulos/` (prop `pros`, `?quem=`, `SummaryCard`) e copiar spec/plano para `docs/superpowers/{specs,plans}/`.
- [ ] `graphify update .`
- [ ] Commit, push `claude/agendamentos-profissional`, PR rascunho para `claude/empresa-merge-main` com o cabeçalho de atribuição pedido. Não mergear.
