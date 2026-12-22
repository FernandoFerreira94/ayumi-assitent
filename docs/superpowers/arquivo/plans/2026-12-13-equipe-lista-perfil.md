# Equipe: lista com resumo + perfil — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (execução nativa por UM Sonnet; **sem revisor separado**, ordem do usuário 13/12: quem executa roda tsc, lint e testes). Steps usam checkbox (`- [ ]`).

**Goal:** trocar a lista/tabela da Equipe pela variação B: linhas com resumo (agora, mês, ocupação) e perfil com números, gráfico de 6 meses, posição e cadastro em seções.

**Architecture:** regras puras novas em `features/team/overview.ts`; uma leitura `features/team/overview-server.ts` reaproveita `management/queries.proStats` e `management/core` (ocupação); a página `/equipe` passa o resumo à `TeamList`, que vira mestre-detalhe (desktop) / lista + folha (celular). Edição continua na `ProfessionalSheet` existente, aberta numa seção.

**Tech Stack:** Next.js (App Router), React, Tailwind v4, vaul, drizzle (`sql`), vitest, Playwright. Sem dependência nova.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-13-equipe-lista-perfil-design.md` (cópia em `/mnt/project-files/equipe-perfil/`). Prancha: `Projetos\bubbly\prancha-equipe-perfil.html`, **variação B**.

## Global Constraints
- Base `claude/empresa`; worktree novo `Projetos\ayumi-equipe-perfil`, branch `claude/equipe-lista-perfil`; PR para `claude/empresa`, **nunca main**.
- **Sem migration.** Nunca usar `.env.local` (produção); testes de banco só em Postgres local `_test` (docker, ver `docs/`/AGENTS.md).
- Gerente (`viewer === "admin"`) nunca recebe centavos do servidor.
- Posição = colocação no mês por atendimentos `done`, só profissionais ativos; empate = mesma posição.
- Textos neutros (masculino genérico), termos do glossário ("estabelecimento", "profissional").
- SVG nativo no gráfico; fonte de campos ≥16px; loading/erro/sucesso visíveis.
- Ao final: `graphify update .` e atualizar `docs/modulos/equipe.md`.

## Review Focus
1. Profissional novo sem nenhum atendimento: gráfico com zeros, Atendimentos sem ▲/▼ ("novo"), posição mostrada só se `done > 0`.
2. Salão com um só profissional ativo: média da equipe = a própria linha; sem "1º" (posição só com 2+ ativos).
3. Agora fora do expediente / dia de folga / bloqueio de dia inteiro: "Folga hoje", nunca "livre às".
4. Gerente abrindo `/equipe?p=<id>`: nenhum R$ no HTML (checar props).
5. Profissional desativado: linha esmaecida "Desativado", fora do ranking e da média.

---

### Task 1: Regras puras do resumo

**Files:** Create `src/features/team/overview.ts` · Test `tests/unit/team-overview.test.ts`

**Interfaces — Produces:**
```ts
export type NowStatus =
  | { kind: "busy"; client: string; until: string }      // "Atendendo · Ana até 15h"
  | { kind: "free"; today: number; freeAt: string | null } // "7 hoje · livre às 17h" | "7 hoje"
  | { kind: "off" } | { kind: "invite" } | { kind: "inactive" };
export function nowStatus(input: { active: boolean; hasAccess: boolean; working: boolean;
  today: { startsAt: Date; endsAt: Date; client: string }[]; now: Date }): NowStatus;
export function nowLabel(s: NowStatus): string;
export function positions(rows: { id: string; done: number; active: boolean }[]): Map<string, number>;
export function teamAverage(series: number[][]): number[];
export function delta(cur: number, prev: number): number | null; // % inteiro; null se prev = 0
```
Regras, nesta ordem: `inactive` se `!active`; `busy` se algum atendimento tem `startsAt <= now < endsAt`; `invite` se `!hasAccess`; `off` se `!working` e nenhum atendimento hoje; senão `free` (`today` = atendimentos de hoje, `freeAt` = fim do último atendimento de hoje se for depois de `now`, senão null). Horas em America/Sao_Paulo, formato "15h"/"15h30" (use o formatador de `lib/dates` se houver; senão `Intl` com timeZone). `positions` ignora inativos e `done = 0`, e retorna vazio se < 2 ativos. `teamAverage` = média por índice, arredondada.

- [ ] Step 1: testes `nowStatus` (busy com cliente e "até 15h"; free com freeAt; free sem restantes; off; invite; inactive), `positions` (empate 1,1,3; inativo fora; <2 ativos = vazio), `teamAverage`, `delta` (prev 0 = null, 38 vs 34 = 12).
- [ ] Step 2: `pnpm vitest run tests/unit/team-overview.test.ts` → FAIL.
- [ ] Step 3: implementar.
- [ ] Step 4: mesmo comando → PASS.
- [ ] Step 5: commit `feat(equipe): regras do resumo da equipe (agora, posição, média)`.

### Task 2: Leitura do resumo (servidor)

**Files:** Create `src/features/team/overview-server.ts` · Modify `src/app/(app)/equipe/page.tsx` · Test `tests/db/team-overview.test.ts`

**Interfaces:**
- Consumes: Task 1; `proStats` (`features/management/queries.ts`), `openMinutes`/`occupancy` (`features/management/core.ts`), `blocksIn`, `getHours`, `monthRange` (`finance/period`).
- Produces:
```ts
export type ProOverview = { professionalId: string; now: NowStatus; done: number;
  donePrev: number; occupancyPct: number | null; position: number | null;
  months: number[] /* 6, mais antigo → atual */; };
export async function loadTeamOverview(tx: Tx, now: Date, ym: string,
  pros: { id: string; active: boolean; hasAccess: boolean }[]):
  Promise<{ byId: Map<string, ProOverview>; teamMonths: number[] }>;
```
Uma consulta agrupada `doneByMonth` (por profissional e mês, `date_trunc('month', starts_at at time zone 'America/Sao_Paulo')`, status `done`, últimos 6 meses) e uma de "hoje" (atendimentos de hoje com `clients.name`, status de agenda ativa, mesmo `BOOKED` da Gestão). `working` = dia da semana de hoje tem expediente (`getHours`) e não há bloqueio de dia inteiro. Ocupação do mês até agora pela mesma regra da Gestão. Nada de centavos aqui (o dinheiro continua em `loadCommissions`, só dona).
- Page: chamar dentro do `withTenant` existente e anexar `overview` a cada `TeamMember` (novo campo opcional `overview?: ProOverview`) e passar `teamMonths` à `TeamList`.

- [ ] Step 1: teste de banco com 2 profissionais (A: 3 done no mês, 1 done mês passado, um atendimento agora com cliente "Ana"; B: 1 done) → A posição 1, B 2; `months` de A termina em 3; A `now.kind === "busy"` com `client: "Ana"`; `teamMonths` = média; outro salão não aparece (RLS).
- [ ] Step 2: rodar contra o Postgres `_test` → FAIL.
- [ ] Step 3: implementar + ligar na página.
- [ ] Step 4: PASS; `pnpm tsc --noEmit` limpo.
- [ ] Step 5: commit `feat(equipe): resumo por profissional (agora, mês, ocupação, 6 meses)`.

### Task 3: Lista com resumo + perfil (UI variação B)

**Files:** Modify `src/features/team/TeamList.tsx` · Create `src/features/team/TeamRow.tsx`, `src/features/team/TeamProfile.tsx`, `src/features/team/TeamChart.tsx` · Test `tests/unit/team-list-overview.test.tsx` (ajustar `tests/unit/team-list-open.test.tsx` se quebrar)

**Interfaces:**
- Consumes: `TeamMember.overview`, `teamMonths`, `nowLabel`, `RoleBadge`, `Dot`, `bondLine`, `payoutLine`, `formatBRL`, `useSheetSide`.
- Produces: `TeamRow({ t, viewer, selected, onSelect })`, `TeamProfile({ t, viewer, teamMonths, monthLabel, onEdit(section), onDeactivate })`, `TeamChart({ values: number[], average: number[], color: string, labels: string[] })`, `type EditSection = "name" | "hours" | "role" | "terms" | "payout"`.

Layout como a prancha B: desktop `md:grid md:grid-cols-[410px_1fr]` com o perfil fixo (`selectedId` = `openId` ?? primeiro ativo); celular lista + `Drawer` com `TeamProfile`. Valor da linha: dona com comissão e saldo ≠ 0 → "a pagar"/"a receber" (cores atuais de `MonthCell`); dona sem saldo → recebido; gerente → só "N atend." e ocupação. Perfil: KPI grande, Atendimentos com ▲/▼ (`delta`), Recebido (só dona), Ocupação com barra; gráfico; seções do cadastro (Papel/Vínculo/Como recebe só dona e fora da própria dona, como hoje); "Ver na Gestão ›" → `/gestao`; botão "Agendar" desktop abre o agendar já com o profissional (usar o mesmo gatilho do "Novo agendamento" com `professionalId`; se não existir parâmetro, deixar o botão fora e anotar no PR). Gerentes sem agenda: linha "Recepção · não atende"; convites de gerente como linhas com "Cancelar"; "+ Convidar gerente" link.

- [ ] Step 1: testes: (a) dona vê "R$ 588" e "a pagar" na linha da Bia e "2º em atendimentos" no perfil; (b) viewer `admin` não renderiza nenhum "R$"; (c) `openId` seleciona o perfil; (d) clique em outra linha troca o perfil no desktop; (e) gráfico renderiza 6 pontos e a linha tracejada; (f) inativo mostra "Desativado".
- [ ] Step 2: FAIL.
- [ ] Step 3: implementar.
- [ ] Step 4: PASS + `pnpm lint`.
- [ ] Step 5: commit `feat(equipe): lista com resumo e perfil do profissional (variação B)`.

### Task 4: "Editar" abre a folha na seção

**Files:** Modify `src/features/team/ProfessionalSheet.tsx`, `TeamList.tsx` · Test `tests/unit/professional-sheet.test.tsx`

**Interfaces:** `ProfessionalSheet` ganha `focus?: EditSection`; cada seção recebe `id={`sec-${section}`}` e, ao montar com `focus`, `scrollIntoView({ block: "start" })` e foco no primeiro campo. "Desativar" abre a folha em `ActiveSection`. Salvar/fechar volta ao perfil com `router.refresh()` e toast (já existente).

- [ ] Step 1: teste: com `focus="terms"` a seção Vínculo recebe foco.
- [ ] Step 2: FAIL. Step 3: implementar. Step 4: PASS.
- [ ] Step 5: commit `feat(equipe): editar abre a folha na seção certa`.

### Task 5: e2e, docs e entrega

**Files:** Modify `tests/e2e/equipe.spec.ts` (e `tests/e2e/salao.ts` se os seletores mudarem), `docs/modulos/equipe.md`; adicionar spec e plano em `docs/superpowers/specs/` e `docs/superpowers/plans/`.

- [ ] Step 1: ajustar o e2e: dona abre `/equipe`, vê a linha da profissional com "atend.", clica e vê o perfil com "Atendimentos nos últimos 6 meses"; gerente sem "R$".
- [ ] Step 2: rodar `pnpm tsc --noEmit`, `pnpm lint`, `pnpm vitest run` (unit + db no `_test`) e o e2e da equipe na porta 3100 com Postgres docker; tudo verde (se o Docker Desktop estiver desligado, avisar em vez de pular).
- [ ] Step 3: prints celular (390) e desktop (1440) do `/equipe` em `/mnt/project-files/equipe-perfil/telas/` (via Remote Control/PC).
- [ ] Step 4: seção "Lista com resumo e perfil (13/12)" em `docs/modulos/equipe.md`; `graphify update .`.
- [ ] Step 5: commit, push, PR rascunho para `claude/empresa` com os prints; mergear em `claude/empresa` com CI verde e avisar (nunca main).
