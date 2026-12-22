# Pendências por profissional Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (native, sem subagente revisor: o usuário pediu economia). Steps use checkbox (`- [ ]`) syntax.

**Goal:** `/pendencias` agrupada por profissional (Empresa), cards de meia largura e data/hora grandes, conforme a prancha aprovada.

**Architecture:** `appointmentRows` passa a trazer `professionalId`. Uma função pura agrupa as pendências por profissional. A página (server) renderiza os cards e entrega os blocos prontos a um componente cliente que só cuida do filtro por chips. O `AppointmentCard` ganha duas props opcionais (`dateBadge`, `tag`) usadas só aqui.

**Tech Stack:** Next.js App Router, Drizzle, Tailwind v4, Vitest, Playwright.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-13-pendencias-por-profissional-design.md` (prancha em `docs/superpowers/arquivo/specs/assets/prancha-pendencias-profissional.html`)

## Global Constraints
- Base e destino do PR: branch `claude/empresa`. NUNCA main. Sem migration.
- Nunca usar `.env.local` (é produção). Testes de banco só no Postgres de teste (docker 55440).
- Textos pt-BR neutros; fonte ≥16px em campos; alvos de toque ≥44px (chips ≥40px como o `ProfessionalFilter`).
- Reaproveitar `Dot` (`features/team/Dot.tsx`) e as cores `--svc-*`; nada de dependência nova.
- Ao terminar: atualizar `docs/modulos/agenda.md` (Pendências por profissional) e rodar `graphify update .`.
- Checagem final do executor (sem revisor): `npm run typecheck`, `npm run lint`, `npx vitest run tests/unit/pendencias-groups.test.ts tests/unit/dates.test.ts tests/db/pendencias-professional.test.ts`, `npx playwright test tests/e2e/pendencias.spec.ts --trace off`.

## Review Focus
- Atendimento de profissional **inativa** com pendência: o bloco dela aparece (senão a pendência some da tela). Teste em Task 2.
- Mesmo atendimento em dois tipos (ex.: Confirmar e Google): aparece nas duas etiquetas, como hoje; a contagem do bloco usa a mesma regra de `countPendencias`. Teste em Task 2.
- Salão com 1 profissional ativa e dona logada: sem blocos nem chips. Teste em Task 2 (`grouped: false`).
- Virada de dia no fuso de São Paulo (23:30 UTC-3 = dia seguinte em UTC): "Hoje"/"Amanhã" certos. Teste em Task 1.
- Filtro escolhido e o card some (Confirmar): bloco fica com "Tudo em dia com a <nome>." sem quebrar. Coberto pelo render de bloco vazio (Task 3).

---

### Task 1: Dia relativo

**Files:** Modify `src/lib/dates.ts`; Test `tests/unit/dates.test.ts`

**Interfaces:** Produces `relativeDayLabel(d: Date, now?: Date): string` → `"Hoje" | "Amanhã" | "Ontem" | "Seg".."Dom"` (fuso `TZ`), e `formatDayMonth(d: Date): string` → `"14/12"`.

- [ ] Step 1: testes falhando
```ts
const now = new Date("2026-12-13T15:00:00-03:00");
expect(relativeDayLabel(new Date("2026-12-13T23:30:00-03:00"), now)).toBe("Hoje");
expect(relativeDayLabel(new Date("2026-12-14T09:00:00-03:00"), now)).toBe("Amanhã");
expect(relativeDayLabel(new Date("2026-12-12T16:30:00-03:00"), now)).toBe("Ontem");
expect(relativeDayLabel(new Date("2026-12-15T14:00:00-03:00"), now)).toBe("Ter");
expect(formatDayMonth(new Date("2026-12-14T09:00:00-03:00"))).toBe("14/12");
```
- [ ] Step 2: `npx vitest run tests/unit/dates.test.ts` → FAIL
- [ ] Step 3: implementar com `todayStr`/`addDays` (comparar strings de dia) e `Intl.DateTimeFormat("pt-BR",{timeZone:TZ,weekday:"short"})` capitalizado e sem ponto.
- [ ] Step 4: rodar de novo → PASS; commit `feat(pendencias): dia relativo e dd/mm`.

### Task 2: Agrupar por profissional

**Files:** Modify `src/features/appointments/pendencias.ts` (adicionar `professionalId: appointments.professionalId` em `appointmentRows`; é aditivo, `agendamentos.ts` não muda); Create `src/features/appointments/pendencias-groups.ts`; Test `tests/unit/pendencias-groups.test.ts`.

**Interfaces:**
- Consumes: `Pendencias` (agora com `professionalId` em cada linha), `listProfessionals` (`{id,name,color,active,position}`).
- Produces:
```ts
export type PendKind = "remarcar" | "fechar" | "confirmar" | "google";
export type PendItem = { kind: PendKind; row: Pendencias["toClose"][number] };
export type PendGroup = { id: string; name: string; color: string | null; items: PendItem[]; toClose: number };
export function flattenPendencias(p: Pendencias): PendItem[]; // ordem: remarcar, fechar, confirmar, google; dentro, startsAt asc
export function groupPendencias(p: Pendencias, pros: {id:string;name:string;color:string|null;active:boolean}[], grouped: boolean):
  { grouped: boolean; items: PendItem[]; groups: PendGroup[] };
```
`grouped=false` → `groups: []`. `grouped=true` → um grupo por profissional na ordem recebida; ativa sempre entra (mesmo vazia), inativa só com itens; `toClose` = itens `fechar`.

- [ ] Step 1: testes (`pendencias-groups.test.ts`) com linhas fake mínimas:
  - `flattenPendencias` ordena remarcar < fechar < confirmar < google.
  - grupo da Ana com 2 itens, Bia ativa vazia presente com `items: []`, Carla inativa sem itens ausente, Duda inativa com 1 item presente.
  - linha em `toConfirm` e `unsynced` gera 2 itens (kinds diferentes) no mesmo grupo.
  - `grouped=false` → `groups` vazio e `items` com tudo.
  - `toClose` conta só `fechar`.
- [ ] Step 2: rodar → FAIL. Step 3: implementar. Step 4: rodar → PASS. Também `npx vitest run tests/db/pendencias-professional.test.ts` continua PASS.
- [ ] Step 5: commit `feat(pendencias): agrupar por profissional`.

### Task 3: Card com data grande + página por profissional

**Files:** Modify `src/features/appointments/AppointmentCard.tsx`, `src/app/(app)/pendencias/page.tsx`; Create `src/features/appointments/PendenciasBoard.tsx` (client); Modify `tests/e2e/pendencias.spec.ts`.

**Interfaces:**
- `AppointmentCard` props novas opcionais:
  `dateBadge?: { day: string; time: string; date: string; late?: boolean }` → bloco à esquerda (w-[84px], rounded-2xl, `bg-soft text-primary-text`; `late` = `--svc-rosa-soft/ink`; hora `font-black text-[28px]`, Nunito como o logo) e some o `{time} ·` do título;
  `tag?: { label: string; tone: "wait" | "rosa" | "lav" | "azul" }` → pílula antes do serviço.
  Sem as props, o card fica idêntico ao de hoje (Agenda e Agendamentos).
- `PendenciasBoard({ total, blocks }: { total: number; blocks: { id: string; name: string; color: string | null; count: number; head?: ReactNode; content: ReactNode }[] })`: chips "Todos {total}" + um por bloco (Dot sm + nome + count), estado local `useState<string|null>`; renderiza os blocos filtrados (cabeçalho: Dot md + h2 nome + "N pendência(s)" + `head` à direita). Bloco com count 0 mostra "Tudo em dia com a {name}." com ícone check.
- Página: `grouped = !ownAgendaId(me) && profissionais ativas >= 2`. Itens via `groupPendencias`. Cada item vira `AppointmentCard` (`past` quando `fechar`; `dateBadge` com `relativeDayLabel`, `formatTime`, `formatDayMonth`; `tag`: remarcar→{Remarcar,wait}, fechar→{Fechar,rosa}, confirmar→{Confirmar,lav}) ou, para `google`, o `li` atual com o mesmo bloco de data + etiqueta Google (azul) + `RetrySyncButton`. Grade: `grid gap-3 lg:grid-cols-2 lg:items-start`. `head` = `CloseAllButton` com os `fechar` do bloco quando ≥2 (texto: "Concluir os N que já passaram" se o componente aceitar label; senão manter o texto atual). Sem agrupamento: só a grade, com `CloseAllButton` acima quando ≥2 `fechar`. Empty state e subtítulo como hoje.
- `key` dos cards: `${kind}-${row.id}` (o mesmo atendimento pode aparecer em 2 tipos).

- [ ] Step 1: e2e falhando em `pendencias.spec.ts`: com o salão de teste de 1 profissional e um atendimento aguardando confirmação amanhã, a página mostra "Amanhã", a hora em destaque e a etiqueta "Confirmar"; não mostra o grupo "Pendências de qual profissional". (Seguir as fixtures existentes do arquivo para criar o atendimento.)
- [ ] Step 2: rodar → FAIL. Step 3: implementar card, board e página conforme acima e a prancha. Step 4: e2e → PASS; `npm run typecheck && npm run lint` limpos.
- [ ] Step 5: conferir no navegador (porta 3100, banco de teste) com 2 profissionais: blocos, chips filtrando, 2 cards por linha no desktop, 1 no celular (390px). Print dos dois tamanhos em `/mnt/project-files/empresa-pendencias/`.
- [ ] Step 6: atualizar `docs/modulos/agenda.md`, `graphify update .`, commit `feat(pendencias): blocos por profissional e data em destaque`.
- [ ] Step 7: push e PR rascunho para `claude/empresa`.
