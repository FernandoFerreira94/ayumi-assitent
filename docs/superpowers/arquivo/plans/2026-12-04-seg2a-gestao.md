# Segmento 2A (menu por intenção, Gestão, Meus números, Exportar) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reorganizar o menu por intenção (Ajustes = configurar; Gestão = acompanhar), criar a página Gestão (dona e gerente) e Meus números (profissional), com Exportar em PDF (impressão) e planilha (CSV).

**Architecture:** Módulo novo `src/features/management/` com regras puras (`core.ts`, testadas sem banco), consultas agregadas (`queries.ts`, sempre dentro de `withTenant`) e loaders por papel (`load.ts`) que nunca calculam dinheiro para quem não pode ver. Equipe e Recursos mudam de rota (as antigas redirecionam). Nenhuma tabela nova no 2A.

**Tech Stack:** Next.js 16 (App Router, server components/actions), React 19, Drizzle + Postgres (RLS), Tailwind v4, Vitest, Playwright.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-04-gestao-fechamento-design.md` (§1–8, 10). Prancha: `Projetos\bubbly-auditoria\prancha-gestao-v2.html` (cópia `/mnt/project-files/gestao-empresa/seg2/prancha-gestao-v2.html`). O 2B (fechamento, §9) tem plano próprio depois.

## Global Constraints
- Base: branch `claude/empresa` (5d65759). Trabalhar em worktree nova `Projetos\ayumi-seg2a`, branch `claude/empresa-seg2a`; PR para `claude/empresa` em **rascunho**. **Nunca** para `main`.
- **Nunca** usar `.env.local` (é produção). Testes: `DATABASE_URL=postgres://postgres:postgres@localhost:55440/assist_test` (docker `bubbly-e2e-pg`); testes de banco usam os bancos `_test` do projeto.
- Sem migration no 2A. Sem dependência nova (PDF = página de impressão + `window.print()`; planilha = CSV).
- Ler antes: `AGENTS.md` → `docs/modulos/README.md` → `docs/modulos/equipe.md`, `financeiro.md`, `marca-ui.md`, `perfil-ajustes.md`.
- Textos neutros: "o cliente", "a profissional", "estabelecimento", "Financeiro". Fonte ≥ 16px em campos. Ações em folha/diálogo, nunca página. Toast Sonner no topo para loading/erro/sucesso.
- Regra de leveza: um número grande por tela, cartão sem conteúdo não aparece, componentes de vidro como os existentes.
- Dinheiro: o servidor **não calcula nem envia** R$ para gerente; profissional só recebe o próprio. Nunca aceitar `professionalId` do cliente para a profissional (usar `ownAgendaId(me)`).
- Datas no fuso America/Sao_Paulo (`finance/period.monthRange`, `lib/dates`).
- Ao terminar: atualizar fichas `docs/modulos/` (novo `gestao.md` + README, `equipe.md`, `perfil-ajustes.md`).

## Review Focus
1. **Gerente abrindo `/gestao` ou chamando o loader**: nenhum campo com centavos chega preenchido (todos `null`) → teste de banco em Task 4.
2. **Profissional que digita `/gestao`, `/equipe` ou `/recursos`**: `/gestao` redireciona para `/meus-numeros`; `/equipe` e `/recursos` vão para `/agenda` (via `requireTenantFor`, como as demais telas bloqueadas; comportamento aceito na revisão final); dona/gerente em `/meus-numeros` vão para `/gestao` → teste unit (Task 2) + e2e (Task 8).
3. **Salão que desativa a 2ª profissional**: Gestão some do menu e o selo Admin some (contagem atual de ativas, não `tenants.plan`) → teste unit em Task 2.
4. **Período sem expediente** (profissional sem `working_hours` ou dia todo bloqueado): ocupação = `null` ("—"), nunca divisão por zero/NaN/100% → teste em Task 3.
5. **Links antigos** (`/ajustes/equipe`, `/ajustes/recursos`, cards do passo a passo, push antigos): redirecionam para `/equipe` e `/recursos` preservando a query → teste em Task 1.

---

### Task 1: Rotas novas de Equipe e Recursos + redirecionamentos

**Files:**
- Create: `src/app/(app)/equipe/page.tsx` (conteúdo da atual `ajustes/equipe/page.tsx`, `requireTenantFor("/equipe")`, `PageShell` sem `backHref="/ajustes"`), `src/app/(app)/recursos/page.tsx` (idem de `ajustes/recursos`).
- Modify: `src/app/(app)/ajustes/equipe/page.tsx` e `ajustes/recursos/page.tsx` → só `permanentRedirect` para a rota nova mantendo `searchParams`.
- Modify: `src/features/team/actions.ts:197,211,247,260` (`revalidatePath("/equipe")`), `src/features/team/ProfessionalSheet.tsx:640` (`/recursos`), `src/features/team/TeamSetupCard.tsx:12-16` (`/equipe`, `/recursos`), `src/features/team/access.ts` (listas trocam `/ajustes/equipe`→`/equipe`, `/ajustes/recursos`→`/recursos`; profissional também não abre `/gestao`).
- Modify: `src/features/settings/sections.ts:12-13` e `summary.tsx`: remover seções `equipe` e `recursos` de Ajustes; grupos viram **Conexões** (WhatsApp, Calendários, Notificações), **Regras do atendimento** (Mensagens, Expediente, Pagamentos), **Ajuda** (Suporte). Tirar os passos dessas linhas do tour de Ajustes (`SettingsList.tsx`).
- Test: `tests/unit/team-access.test.ts` (ampliar), `tests/unit/settings-summary.test.ts` (criar se não houver teste equivalente).

**Interfaces:**
- Produces: rotas `/equipe`, `/recursos`; `canOpenPath(role, path)` com as listas novas.

- [ ] **Step 1: Testes que falham**
  - `canOpenPath("professional", "/equipe") === false`, `canOpenPath("professional", "/recursos") === false`, `canOpenPath("professional", "/gestao") === false`, `canOpenPath("admin", "/recursos") === false`, `canOpenPath("admin", "/equipe") === true`, `canOpenPath("owner", "/gestao") === true`.
  - Resumo de Ajustes da dona: títulos `["Conexões", "Regras do atendimento", "Ajuda"]` e nenhuma linha `equipe`/`recursos`.
- [ ] **Step 2:** `pnpm vitest run tests/unit/team-access.test.ts tests/unit/settings-summary.test.ts` → FAIL.
- [ ] **Step 3:** Implementar as mudanças acima. Redirecionamento: `permanentRedirect(\`/equipe${qs}\`)` com a query original.
- [ ] **Step 4:** Mesmos testes → PASS; `pnpm tsc --noEmit` limpo; `rg "/ajustes/(equipe|recursos)" src` só nas páginas de redirecionamento.
- [ ] **Step 5:** Commit `feat(nav): Equipe e Recursos saem de Ajustes (/equipe, /recursos, links antigos redirecionam)`. Neste primeiro commit, incluir também o desenho e este plano em `docs/superpowers/arquivo/specs/2026-12-04-gestao-fechamento-design.md` e `docs/superpowers/arquivo/plans/2026-12-04-seg2a-gestao.md` (copiar de `/mnt/project-files/gestao-empresa/seg2/` ou do PC `Projetos\bubbly-auditoria`, conforme o que a sessão alcançar).

### Task 2: Menu por intenção (grupos, Meu trabalho, selo Admin, Gestão só com equipe)

**Files:**
- Modify: `src/components/nav/nav-items.ts`, `src/components/nav/nav-icons.tsx` (ícones `gestao`, `equipe`, `recursos`, `meusNumeros` do mesmo traço dos atuais), `src/components/nav/SideNav.tsx`, `src/components/nav/AppMenu.tsx` (hoje lista plana `ITEMS`: passar a usar `navFor`), `src/components/nav/menu-data.ts` (devolver `activePros: number`).
- Test: `tests/unit/nav-items.test.ts` (criar).

**Interfaces:**
- Produces: `navFor(role: Role, activePros: number): { group: NavGroup; label: string; items: (NavItem & { admin?: true })[] }[]` (pura, em `nav-items.ts`). `getMenuData()` passa a retornar também `activePros: number` (contagem de `professionals.active = true` no salão, mesma `Promise.all`, um `count(*)`).

- [ ] **Step 1: Testes que falham** (`nav-items.test.ts`)
  - Dona com 3 ativas: grupos `Início[Painel,Pendências]`, `Agenda[Calendário,Agendamentos,Vagas]`, `Gestão[Gestão,Equipe,Recursos,Clientes,Serviços,Financeiro]`, `Conta[Ajustes,Planos]`; `admin: true` exatamente em Recursos, Financeiro e Planos.
  - Dona com 1 ativa: sem item Gestão; Equipe presente; nenhum `admin: true`.
  - Gerente com 3 ativas: `Gestão[Gestão,Equipe,Clientes,Serviços]`, sem Recursos/Financeiro/Planos, sem `admin`.
  - Profissional: grupo com label **"Meu trabalho"** = `[Meus números, Clientes]`; Agenda só `[Calendário]`; Conta `[Ajustes]`.
  - Dona que desativa a 2ª (activePros 1): igual ao caso de 1 ativa.
- [ ] **Step 2:** `pnpm vitest run tests/unit/nav-items.test.ts` → FAIL.
- [ ] **Step 3:** Implementar `navFor` (usa `canOpenPath`; item Gestão exige `activePros >= 2` e papel ≠ profissional; `/meus-numeros` só profissional; selo Admin quando `role === "owner" && activePros >= 2` e item em `["/recursos","/financeiro","/planos"]`). SideNav e AppMenu renderizam os grupos de `navFor` (AppMenu em blocos de 3 cartões por grupo, como a prancha tela 1; selo "Admin" pequeno, âmbar, no canto do cartão / à direita do item no SideNav). Remover a lista `ITEMS` duplicada do AppMenu. TabBar não muda.
- [ ] **Step 4:** Teste → PASS; `pnpm vitest run tests/unit` sem regressão nos testes de menu existentes (atualizar asserções antigas de ordem que mudaram, citando a prancha).
- [ ] **Step 5:** Commit `feat(nav): menu por intenção, Meu trabalho e selo Admin`.

### Task 3: Regras puras da Gestão (período, ocupação, sobra de horário, faltas)

**Files:**
- Create: `src/features/management/core.ts`
- Test: `tests/unit/management-core.test.ts`

**Interfaces:**
- Produces:
  - `type Shift = "manha" | "tarde" | "noite"` (manhã < 12h, tarde 12h–18h, noite ≥ 18h, hora local).
  - `type Interval = { start: Date; end: Date }`.
  - `openMinutes(hours: Day[], blocks: Interval[], [from, to]: [Date, Date], now: Date): number` — minutos de expediente (com pausa descontada) dentro de `[from, min(to, now))`, menos bloqueios (sobreposição contada uma vez). `Day` é o tipo de `features/hours/core`.
  - `occupancy(bookedMinutes: number, openMinutes: number): number | null` — `null` se `openMinutes <= 0`; senão `Math.min(100, Math.round(booked*100/open))`.
  - `noShowRate(done: number, noShow: number): number | null` — `null` se ambos 0; senão `Math.round(noShow*100/(done+noShow))`.
  - `freeSlotsTip(cells: { weekday: number; shift: Shift; open: number; booked: number }[]): { weekdays: number[]; shift: Shift } | null` — as **duas** células de menor ocupação com `open > 0`; dica só se a pior < 50%; se as duas têm o mesmo turno, devolve os dois dias; senão só a pior.
  - `tipLabel(tip): string` — ex.: `"ter e qua de manhã"`.

- [ ] **Step 1: Testes que falham** (valores exatos)
  - `occupancy(0, 0) === null`; `occupancy(390, 500) === 78`; `occupancy(600, 500) === 100`.
  - `noShowRate(0,0) === null`; `noShowRate(94, 6) === 6`.
  - `openMinutes`: terça 09:00–18:00 com pausa 12:00–13:00, sem bloqueios, um dia → 480; mesmo dia com bloqueio 14:00–16:00 → 360; bloqueio sobreposto 15:00–17:00 junto → 300; `now` às 11:00 do mesmo dia → 120; profissional sem expediente → 0.
  - `freeSlotsTip`: ter-manhã 20%, qua-manhã 30%, resto 80% → `{ weekdays:[2,3], shift:"manha" }` e `tipLabel` = `"ter e qua de manhã"`; tudo ≥ 50% → `null`.
- [ ] **Step 2:** `pnpm vitest run tests/unit/management-core.test.ts` → FAIL.
- [ ] **Step 3:** Implementar em `core.ts` (só funções puras; datas locais com os helpers de `lib/dates`).
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(gestao): regras de ocupação, faltas e sobra de horário`.

### Task 4: Consultas e loaders por papel

**Files:**
- Create: `src/features/management/queries.ts`, `src/features/management/load.ts`
- Test: `tests/db/management.test.ts` (Postgres `_test`, seguir o padrão de `tests/db/commission.test.ts` e `tests/db/dashboard-professional.test.ts`)

**Interfaces:**
- Consumes: Task 3 (`openMinutes`, `occupancy`, `noShowRate`, `freeSlotsTip`); `commissionsInRange(tx, [from,to], professionalId?, ownerProfessionalId?)` e `CommissionRow` (`team/commission.ts`); `ownerProfessionalOf(tenantId)` (`team/commission-server.ts`); `getHours(tx, professionalId)`; `canSeeMoney(role)`; `listDueReturns(tx, from, to, now, undefined, professionalId)` (6º parâmetro!).
- Produces:
  - `type ProRow = { professionalId: string; name: string; color: string; bond: Bond; isOwner: boolean; appointments: number; occupancyPct: number | null; noShowPct: number | null; receivedCents: number | null; shareCents: number | null; ticketCents: number | null; balanceCents: number | null; direction: "pay_professional" | "receive_from_professional" | null; topServices: { name: string; count: number }[] }`
  - `type ManagementView = { period: { from: string; to: string; label: string }; seeMoney: boolean; commissionEnabled: boolean; totals: { toPayCents: number | null; occupancyPct: number | null; appointments: number; noShowPct: number | null; newClients: number }; pros: ProRow[]; tip: { label: string } | null; heat: { weekday: number; shift: Shift; pct: number | null }[] }`
  - `loadManagement(me: Actor, range: [Date, Date], label: string): Promise<ManagementView>` — `seeMoney = canSeeMoney(me.role) && commissionEnabled`; se `!seeMoney`, todos os campos de centavos `null` **e** a função de comissão não é chamada.
  - `type MyNumbers = { period: {...}; showMoney: boolean; bond: Bond; shareCents: number | null; rentCents: number | null; prevShareCents: number | null; appointments: number; occupancyPct: number | null; noShowPct: number | null; hoursSummary: string; nextOff: string | null; dueReturns: number }`
  - `loadMyNumbers(me: Actor, range, prevRange, label): Promise<MyNumbers>` — usa só `ownAgendaId(me)`; lança `FORBIDDEN` se não for profissional com agenda.
  - Ocupação: `booked` = soma de minutos de `appointments` com status `done | confirmed | no_show | pending_confirmation` da profissional no intervalo; `open` = `openMinutes(getHours(tx, id), blocks da profissional + blocks com professional_id null, range, now)`.
  - `newClients` = clientes cujo primeiro atendimento `done` no salão cai no intervalo.
  - `toPayCents` = soma de `balanceCents` com `direction = "pay_professional"` (aluguel a receber não entra).

- [ ] **Step 1: Testes que falham** (`tests/db/management.test.ts`, salão com dona + Bia parceira 40% + Lu aluguel mensal; atendimentos concluídos, uma falta, um bloqueio)
  - dona: `seeMoney === true`, `pros` tem Bia com `shareCents` = 40% do recebido dela, Lu com `direction === "receive_from_professional"`, a dona com `isOwner: true` e `balanceCents === null`; `totals.toPayCents` = só a parte da Bia.
  - gerente: mesmos `appointments`/`occupancyPct`, **todos** `receivedCents/shareCents/ticketCents/balanceCents/toPayCents === null`; espiar `commissionsInRange` (vi.spyOn) e conferir que **não** foi chamado.
  - comissão desligada (`commission_enabled=false`): dona com `seeMoney === false` e centavos `null`.
  - profissional: `loadManagement` lança `FORBIDDEN`; `loadMyNumbers` da Bia traz só os números dela (`appointments` = os dela) e outro salão não aparece (RLS).
  - profissional sem expediente: `occupancyPct === null`.
- [ ] **Step 2:** `pnpm vitest run tests/db/management.test.ts` → FAIL.
- [ ] **Step 3:** Implementar. Uma consulta agregada por bloco (contagens por profissional; minutos por profissional e por dia/turno; top serviços com `row_number()` limitado a 3); nada de N+1 por atendimento. Se `/gestao` precisar de nova chave de permissão, não criar: usar `canAs(me, "team.manage")`.
- [ ] **Step 4:** → PASS. Rodar `EXPLAIN ANALYZE` das consultas num banco `_test` com ~3 mil atendimentos (seed local no próprio teste ou script em `scripts/`) e anotar no relatório do PR o tempo (meta < 150 ms cada).
- [ ] **Step 5:** Commit `feat(gestao): consultas e loaders por papel, sem dinheiro para a gerente`.

### Task 5: Página Gestão (celular e desktop) e folha da profissional

**Files:**
- Create: `src/app/(app)/gestao/page.tsx`, `src/features/management/ui/ManagementView.tsx`, `ui/PeriodChips.tsx`, `ui/ProList.tsx`, `ui/ProSheet.tsx` (usar `AdaptiveSheet` como a `ProfessionalSheet`), `ui/FreeHeat.tsx` (só `md+`).
- Test: `tests/unit/management-view.test.tsx` (Testing Library).

**Interfaces:**
- Consumes: `loadManagement`, `ManagementView` (Task 4). Período pela query `?p=atual|anterior|AAAA-MM-DD_AAAA-MM-DD` (no 2A, "atual" = mês corrente via `monthRange`; "Escolher…" abre folha com duas datas).
- Produces: rota `/gestao` (dona e gerente; profissional → `redirect("/meus-numeros")`; Individual com 1 ativa → `redirect("/financeiro")` para dona).

- [ ] **Step 1: Testes que falham** (render com `ManagementView` fixo)
  - dona: texto "A pagar à equipe em dezembro" e o valor formatado `R$ 6.082`; linha da Lu com "a receber"; linha "Você" sem valor; botão "Exportar".
  - gerente (centavos null): título do cartão "Ocupação do salão em dezembro", nenhum texto com `R$`, sem "Exportar".
  - comissão desligada: sem "A pagar", com o link "Ligue a comissão em Recursos para fechar o pagamento da equipe" apontando para `/recursos`.
  - `tip === null` → nenhum cartão de dica; `occupancyPct === null` → "—".
  - tocar numa linha abre a folha com recebido, parte dela, ticket, atendimentos, ocupação, faltas e os 3 serviços; botão "Ver atendimentos" com href `/agendamentos?profissional=<id>&de=<from>&ate=<to>` (conferir os nomes reais dos filtros de `/agendamentos` e usar os que existem); "Vínculo e comissão" abre `/equipe?p=<id>` (a `TeamList` deve abrir a folha da profissional quando receber `?p=`; acrescentar se não existir).
- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** Implementar seguindo a prancha (telas 2 e 4): celular = cabeçalho + chips + cartão de vidro com 1 número grande + 3 mini números + "Por profissional" + dica; desktop = 4 KPIs + tabela (Profissional, Atend., Ocupação, Recebido, Vínculo, Acerto; gerente sem as 3 de dinheiro) ao lado do mapa "Onde sobra horário"; tablet 1024 empilha. Skeleton de loading (`loading.tsx`) e `error.tsx` no padrão do app.
- [ ] **Step 4:** → PASS; `pnpm tsc --noEmit`; `pnpm lint`.
- [ ] **Step 5:** Commit `feat(gestao): página Gestão com folha da profissional`.

### Task 6: Meus números (profissional)

**Files:**
- Create: `src/app/(app)/meus-numeros/page.tsx`, `src/features/management/ui/MyNumbersView.tsx`
- Test: `tests/unit/my-numbers-view.test.tsx`

**Interfaces:**
- Consumes: `loadMyNumbers`, `MyNumbers` (Task 4). Dona/gerente → `redirect("/gestao")`.

- [ ] **Step 1: Testes que falham**
  - parceira: aviso "Você vê só o seu. O caixa do salão fica com a dona."; "Sua parte em dezembro" com valor verde; variação "▲ R$ 310 sobre novembro" quando `prevShareCents` existe.
  - aluguel: "Seu aluguel em dezembro" (âmbar).
  - `showMoney === false`: sem `R$`, mostra atendimentos/ocupação/faltas.
  - "Meus horários" com `hoursSummary` e link "Editar" para `/ajustes/expediente`.
  - `dueReturns === 0` → sem dica; `12` → "12 clientes seus estão na hora de voltar" com link para a lista de retornos existente.
- [ ] **Step 2:** → FAIL. **Step 3:** implementar (prancha tela 3, celular; desktop centraliza em coluna `max-w-2xl`). **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(gestao): Meus números da profissional`.

### Task 7: Exportar (PDF por impressão e planilha CSV)

**Files:**
- Create: `src/app/(app)/gestao/imprimir/page.tsx` (layout de impressão, sem menu, `@media print`, chama `window.print()` ao montar num componente cliente pequeno), `src/app/api/gestao/planilha/route.ts` (GET, CSV), `src/features/management/csv.ts`, `src/features/management/ui/ExportSheet.tsx`.
- Test: `tests/unit/management-csv.test.ts`, `tests/db/management-export.test.ts`.

**Interfaces:**
- Consumes: `loadManagement` (Task 4).
- Produces: `toCsv(view: ManagementView, professionalId?: string): string`.

- [ ] **Step 1: Testes que falham**
  - CSV: separador `;`, BOM UTF-8, cabeçalho exato `Profissional;Vínculo;Atendimentos;Ocupação (%);Faltas (%);Recebido (R$);Parte da profissional (R$);Acerto (R$);Situação`; valores com vírgula decimal (`2848,00`); "Situação" = `a pagar` | `a receber` | vazio; filtro por profissional devolve só a linha dela; nomes com `;` ou `"` escapados.
  - rota: gerente e profissional recebem 403 (`FORBIDDEN`); dona recebe `text/csv` com `Content-Disposition: attachment; filename="gestao-AAAA-MM.csv"`.
- [ ] **Step 2:** → FAIL. **Step 3:** implementar; `ExportSheet` = folha com "PDF" (abre `/gestao/imprimir?…` em nova aba) e "Planilha" (baixa a rota), chips de profissional dentro da folha (prancha tela 2c). **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(gestao): exportar em PDF e planilha`.

### Task 8: e2e, fichas e PR

**Files:**
- Create: `tests/e2e/gestao.spec.ts`
- Modify: `tests/e2e/equipe.spec.ts` (rotas novas, se navegar por `/ajustes/equipe`), `docs/modulos/gestao.md` (novo), `docs/modulos/README.md`, `docs/modulos/equipe.md`, `docs/modulos/perfil-ajustes.md`.

- [ ] **Step 1: e2e** (`--project=iphone-15`, mesmo padrão de `equipe.spec.ts`, `nomeUnico`):
  - dona com 2 profissionais: menu mostra Gestão, Equipe, Recursos no grupo Gestão e "Admin" em Recursos; Ajustes não tem Equipe nem Recursos; `/ajustes/equipe` cai em `/equipe`; `/gestao` mostra "A pagar à equipe" depois de ligar a comissão; tocar na profissional abre a folha.
  - gerente: `/gestao` sem "R$"; `/recursos` redireciona.
  - profissional: menu "Meu trabalho" com Meus números; `/gestao` vai para `/meus-numeros`; vê "Você vê só o seu".
- [ ] **Step 2:** `pnpm exec playwright test tests/e2e/gestao.spec.ts tests/e2e/equipe.spec.ts tests/e2e/ajustes.spec.ts --project=iphone-15 --trace off` (Postgres 55440) → PASS. Rodar a suíte unit + db completa uma vez no fim.
- [ ] **Step 3:** Fichas `docs/modulos/` atualizadas (finalidade, arquivos, ligações, papéis, testes).
- [ ] **Step 4:** Prints (iphone-15 e desktop 1440) de: menu da dona, Ajustes, Gestão dona, Gestão gerente, Meus números → `Projetos\bubbly-auditoria\seg2a-prints\`.
- [ ] **Step 5:** Commit `docs(gestao): fichas do segmento 2A`, push `claude/empresa-seg2a`, PR **rascunho** para `claude/empresa` com resumo, resultado dos testes e os tempos do EXPLAIN.
