# Empresa: Serviços por profissional Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (one Sonnet, sem segundo revisor: decisão do usuário 13/12). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada serviço do estabelecimento diz quem faz (Todas ou escolhidas, com preço/tempo opcionais por profissional) e quem aluga o espaço tem serviços próprios em "Meus serviços".

**Architecture:** Catálogo único (`services`) ganha `assign_all` e `owner_professional_id`; nova tabela `service_professionals` guarda quem faz e o preço/tempo dela. Regra pura em `features/services/by-professional.ts`; leituras em `features/services/team-core.ts` (inclui `servicesForProfessional`, contrato das threads Calendário e Planos). Telas: `/servicos` (dona/gerente) e `/meus-servicos` (profissional).

**Tech Stack:** Next.js (app router, server actions), Drizzle + Postgres com RLS, zod, Vitest (unit + `tests/db` com `DATABASE_URL`), Playwright.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-13-servicos-por-profissional-design.md` + prancha `Projetos\bubbly-auditoria\empresa-servicos\prancha-servicos-profissional.html`.

## Global Constraints
- Base: branch `claude/project-thread-dbg70c` (sai de `claude/empresa-merge-main`, PR 433). Nada vai para a `main`. PR rascunho para `claude/empresa-merge-main` (ou `claude/empresa` depois que o 433 juntar).
- Rodar LOCAL no PC (worktree em `C:\Users\ferna\Desktop\WebCode\Projetos\`), só bancos `*_test`. `.env.local` = PRODUÇÃO: nunca usar.
- Migration: próximo número livre (`ls src/db/migrations`, hoje o último é `0135`; outras threads do Empresa também criam, confira antes). Só adiciona, nunca apaga. Aplicar exige o usuário criar `.claude\liberar-migrations` no worktree: peça o comando pronto (`New-Item .claude\liberar-migrations` na pasta). Não burlar a trava.
- Salão com 1 profissional ativa: tela igual a hoje (nenhum chip, coluna ou seção nova).
- Textos pt-BR neutros, como na prancha: "Quem faz", "Todas", "Escolher", "Ajustar", "Preço dela", "Tempo dela", "Vazio = igual ao serviço", "Voltar ao do serviço", "Aluga o espaço: tem serviços próprios", "Da <nome> · aluguel", "ela gerencia", "Meus serviços", "Você aluga o espaço. Os serviços e preços são seus: crie, edite e pause quando quiser.", "Os serviços são do estabelecimento. Aqui ficam os que você faz, com o seu preço. Para mudar, fale com a <dona>.", "Passar para o estabelecimento".
- Fonte ≥16px em campos; folha (sheet) no celular, painel à direita no desktop (`AdaptiveSheet`), toast no topo; loading/erro/sucesso visíveis.
- Sem segundo Sonnet revisor: ao fim de cada task rode `npm run typecheck`, `npm run lint`, os testes da task. Ao fim do plano: `npx vitest run`, e2e de serviços/equipe, `graphify update .`.

## Review Focus
- Profissional de Aluguel com serviço do estabelecimento marcado em "Escolher" (linha antiga em `service_professionals`): a leitura deve ignorar a linha enquanto ela for Aluguel (teste na Task 3).
- "Escolher" sem ninguém marcado, ou só com profissional inativa/de Aluguel: recusar com `VALIDATION` campo `assign` (Task 4).
- Preço dela vazio vs `0` (cortesia): vazio = do serviço, `0` vale como R$ 0 (Task 2).
- Gerente ou dona tentando editar serviço próprio de Aluguel pela action (sem a tela): `FORBIDDEN` (Task 4).
- Profissional de outro salão no `assign` (id forjado): `NOT_ALLOWED`, nada gravado (Task 4).

---

### Task 1: Migration e schema

**Files:**
- Create: `src/db/migrations/0137_service_professionals.sql` (número = próximo livre)
- Modify: `src/db/schema.ts` (tabela `services` e nova `serviceProfessionals`)
- Test: `tests/db/migration-0137.test.ts` (banco descartável `assist_mig0137_test`, como `tests/db/migration-0080.test.ts`)

**Interfaces:**
- Produces: colunas `services.assign_all boolean not null default true` (`assignAll`), `services.owner_professional_id uuid null references professionals(id) on delete restrict` (`ownerProfessionalId`); tabela `service_professionals(tenant_id uuid not null references tenants on delete cascade, service_id uuid not null references services on delete cascade, professional_id uuid not null references professionals on delete cascade, price_cents integer null check (price_cents >= 0 and price_cents < 10000000), duration_min integer null check (duration_min between 15 and 480 and duration_min % 15 = 0), primary key (service_id, professional_id))`, índice `(tenant_id, professional_id)`, `GRANT SELECT, INSERT, UPDATE, DELETE ... TO app_user`, RLS `tenant_isolation` + FORCE (mesmo texto de `0010_service_catalog.sql`). Drizzle: `serviceProfessionals` com `priceCents`, `durationMin`.

- [ ] **Step 1: Teste da migration**: aplica tudo até a anterior, insere salão + serviço, aplica a nova e confere: `assign_all = true` no serviço antigo, `owner_professional_id is null`; `app_user` de outro salão não lê linha de `service_professionals` (RLS); `duration_min = 20` falha no check.
- [ ] **Step 2: Rodar** `npx vitest run tests/db/migration-0137.test.ts` → FAIL (tabela não existe).
- [ ] **Step 3: Escrever a migration e o schema Drizzle.**
- [ ] **Step 4: Rodar de novo** → PASS (precisa da liberação de migrations do usuário).
- [ ] **Step 5: Commit** `feat(servicos): quem faz e serviço próprio no banco`.

### Task 2: Regra pura

**Files:**
- Create: `src/features/services/by-professional.ts`
- Test: `tests/unit/services-by-professional.test.ts`

**Interfaces:**
- Produces:
  - `type ProLite = { id: string; name: string; color: string; bond: "employee" | "partner" | "rent"; active: boolean }`
  - `type ServiceLink = { serviceId: string; professionalId: string; priceCents: number | null; durationMin: number | null }`
  - `type ServiceLite = { id: string; priceCents: number; durationMin: number; assignAll: boolean; ownerProfessionalId: string | null }`
  - `whoDoes(s: ServiceLite, links: ServiceLink[], pros: ProLite[]): ProLite[]` — próprio: `[dono]` (se existir na lista); do estabelecimento: ativas e não-Aluguel; `assignAll` = todas essas, senão só as com link.
  - `effectiveFor(s: ServiceLite, link?: ServiceLink): { priceCents: number; durationMin: number }` — `link.priceCents ?? s.priceCents` (0 vale).
  - `priceRange(s, links, pros): { minCents; maxCents; minDur; maxDur }` sobre `whoDoes`; sem ninguém = valores do serviço.

- [ ] **Step 1: Testes** com Ana (employee), Bia (partner), Carla (rent), Zé (inativo): `assignAll` → [Ana, Bia]; escolher com links Bia+Carla → [Bia]; próprio da Carla → [Carla]; `effectiveFor` com link `priceCents: 0` → 0 e com `null` → do serviço; `priceRange` Ana 4000/30 e Bia 5500/40 → `{4000,5500,30,40}`.
- [ ] **Step 2: Rodar** `npx vitest run tests/unit/services-by-professional.test.ts` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat(servicos): regra de quem faz e preço dela`.

### Task 3: Leituras (contrato das outras threads)

**Files:**
- Create: `src/features/services/team-core.ts`
- Test: `tests/db/services-team.test.ts`

**Interfaces:**
- Consumes: Task 1 (tabelas), Task 2 (`whoDoes`, `effectiveFor`, `priceRange`, tipos).
- Produces:
  - `type ServiceForPro = { id: string; name: string; priceCents: number; durationMin: number; bufferMin: number; color: string; priceFrom: boolean; ownedByProfessional: boolean }`
  - `servicesForProfessional(tx: Tx, professionalId: string): Promise<ServiceForPro[]>` — ativos (`active`) e `bookable`, ordem do catálogo (`position`, `name`), estabelecimento que ela faz + próprios dela, preço/tempo efetivos. Profissional inexistente/inativa → `[]`. **Contrato:** threads "Calendário e Painel" e "Planos e promoções" usam este nome e esta forma; avisar ao coordenador se mudar.
  - `loadServiceTeam(tx: Tx): Promise<{ pros: ProLite[]; links: ServiceLink[] }>` — profissionais do salão (todas, com `bond`, `active`, `color`, `display_name`) e todas as ligações.

- [ ] **Step 1: Testes** (Postgres real, como `tests/db/tenant-features.test.ts`): salão com Ana/Bia/Carla; "Sobrancelha" escolher Ana+Bia com Bia 5500/40; "Corte" Todas; "Manicure" própria da Carla; "Cílios" escolher Carla (linha antiga). Esperado: Ana → [Sobrancelha 4000/30, Corte]; Bia → [Sobrancelha 5500/40, Corte]; Carla → [Manicure (ownedByProfessional true)] (sem Corte nem Cílios); serviço pausado some; outro salão não vê nada.
- [ ] **Step 2: Rodar** `npx vitest run tests/db/services-team.test.ts` → FAIL.
- [ ] **Step 3: Implementar** (2 consultas + regra pura; sem N+1).
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat(servicos): servicesForProfessional`.

### Task 4: Gravação e permissões

**Files:**
- Modify: `src/features/services/schema.ts` (campo `assign`), `src/features/services/core.ts` (`insertService` com `ownerProfessionalId`, `setServiceProfessionals`), `src/features/services/actions.ts` (`saveService`, `setServiceActive`, `duplicateService`, `reorderServices`, nova `transferToSalon`), `src/features/services/catalog.ts` (`nameTaken` por escopo)
- Test: `tests/db/services-team-actions.test.ts`, `tests/unit/services-assign-schema.test.ts`

**Interfaces:**
- Consumes: Task 2, Task 3 (`loadServiceTeam`).
- Produces:
  - zod `assignInput = z.object({ all: z.boolean(), pros: z.array(z.object({ id: z.string().uuid(), priceCents: z.number().int().min(0).max(9999999).nullable(), durationMin: z.number().int().min(15).max(480).multipleOf(15).nullable() })).max(50) })`, lido do campo de formulário `assign` (JSON). Ausente = `{ all: true, pros: [] }` (formulário de hoje continua funcionando).
  - `setServiceProfessionals(tx: Tx, tenantId: string, serviceId: string, assign: AssignInput): Promise<void>` — troca todas as linhas do serviço; com `all: true` grava só quem tem preço ou tempo próprio.
  - Regra de quem edita (função pura exportada `mayEditService(actor: { role; professionalId }, actorBond: Bond | null, s: { ownerProfessionalId: string | null }): boolean`): serviço do estabelecimento = `services.manage` (dona e gerente); serviço próprio = só a profissional dona dele e só se `bond = 'rent'`. Criar como profissional de Aluguel grava `ownerProfessionalId` = a dela e ignora `assign`.
  - `transferToSalon(serviceId: string): Promise<ActionResult>` — só a dona (`team.terms`), só serviço próprio cuja dona não é mais Aluguel; vira `ownerProfessionalId = null`, `assignAll = false`, link com a ex-dona.
- Erros: `FORBIDDEN` (sem permissão), `VALIDATION` campo `assign` (escolher vazio ou só inativas/Aluguel), `NOT_ALLOWED` (profissional de outro salão no assign; nada gravado).

- [ ] **Step 1: Testes unit** do schema (`assign` ausente → todas; JSON inválido → erro; durationMin 20 → erro) e de `mayEditService` (matriz dona/gerente/Ana CLT/Carla Aluguel × serviço do estabelecimento/próprio da Carla/próprio da Carla depois de virar CLT).
- [ ] **Step 2: Testes db** das actions: dona salva "Escolher Ana+Bia, Bia 5500/40" e `servicesForProfessional(Bia)` reflete; escolher vazio → `VALIDATION`; gerente edita próprio da Carla → `FORBIDDEN`; Carla cria "Pedicure" → dono = Carla; Ana (CLT) cria → `FORBIDDEN`; id de profissional de outro salão → `NOT_ALLOWED` sem linhas; `transferToSalon` com Carla ainda Aluguel → `FORBIDDEN`, depois de virar CLT → ok.
- [ ] **Step 3: Rodar** os dois arquivos → FAIL.
- [ ] **Step 4: Implementar** (tudo dentro do `withTenant` já usado; a profissional e o bond do ator lidos no banco, nunca do input).
- [ ] **Step 5: Rodar** → PASS; rodar também `tests/db/reprice.test.ts` e `tests/e2e/servicos.spec.ts` (não podem quebrar).
- [ ] **Step 6: Commit** `feat(servicos): salvar quem faz e serviço próprio`.

### Task 5: Tela da dona e da gerente (`/servicos`)

**Files:**
- Modify: `src/app/(app)/servicos/page.tsx` (carrega `loadServiceTeam` quando há 2+ ativas), `src/features/services/ServicesCatalog.tsx`, `src/features/services/ServiceForm.tsx`
- Create: `src/features/services/WhoDoesSection.tsx`, `src/features/services/WhoDots.tsx`
- Test: `tests/unit/services-who-does.test.tsx`

**Interfaces:**
- Consumes: Task 2 (`whoDoes`, `priceRange`), Task 3 (`loadServiceTeam`), Task 4 (campo `assign`, `transferToSalon`). Bolinhas = `features/team/Dot.tsx` com `professionals.color`.
- Produces: `ServicesCatalog` recebe `team?: { pros: ProLite[]; links: ServiceLink[] }` (ausente = tela de hoje).

- [ ] **Step 1: Testes tsx**: sem `team` não há chips nem coluna "Quem faz"; com team: chips "Todos · Estabelecimento · <nomes ativos>", filtro "Bia" mostra só os dela com preço dela; Sobrancelha mostra "R$ 40 a 55"; serviços da Carla em grupo "Da Carla · aluguel" com "ela gerencia" e sem botão de editar; `WhoDoesSection` em "Escolher" lista Carla desabilitada com "Aluga o espaço: tem serviços próprios"; "Ajustar" abre "Preço dela"/"Tempo dela" e o JSON do campo `assign` sai certo; gerente não vê receita (como hoje).
- [ ] **Step 2: Rodar** → FAIL.
- [ ] **Step 3: Implementar** seguindo a prancha (seções 1 e 3): celular = cards com bolinhas, desktop (`lg`) = coluna "Quem faz" depois de Serviço; serviço próprio cuja dona não é mais Aluguel mostra "Passar para o estabelecimento" para a dona. Máscara de dinheiro existente no "Preço dela".
- [ ] **Step 4: Rodar** → PASS; `npm run typecheck && npm run lint`.
- [ ] **Step 5: Commit** `feat(servicos): quem faz na tela de serviços`.

### Task 6: Meus serviços da profissional

**Files:**
- Create: `src/app/(app)/meus-servicos/page.tsx`, `src/app/(app)/meus-servicos/loading.tsx`
- Modify: `src/features/team/access.ts` (`/meus-servicos` escondido para owner e admin; profissional abre), menu do grupo "Meu trabalho" (mesmo lugar de "Meus números": TabBar/SideNav/AppMenu)
- Test: `tests/unit/team-access.test.ts` (acrescentar), `tests/e2e/servicos.spec.ts` (acrescentar caso)

**Interfaces:**
- Consumes: Task 3 (`servicesForProfessional`), Task 4 (actions com serviço próprio), Task 5 (`ServicesCatalog` / `ServiceForm` sem `WhoDoesSection`).

- [ ] **Step 1: Testes**: `canOpenPath("professional", "/meus-servicos") === true`, owner/admin `false`; e2e: profissional de Aluguel cria "Pedicure" em Meus serviços e o vê; dona vê "Pedicure" em "Da <nome> · aluguel" sem editar.
- [ ] **Step 2: Rodar** → FAIL.
- [ ] **Step 3: Implementar**: Aluguel = `ServicesCatalog` com só os próprios, criar/editar/pausar, banner verde da prancha; CLT/Parceria = lista só leitura de `servicesForProfessional` com banner lilás (nome da dona do salão no texto). Sem receita.
- [ ] **Step 4: Rodar** unit + e2e (banco de teste, porta 3100) → PASS.
- [ ] **Step 5: Commit** `feat(servicos): meus serviços da profissional`.

### Task 7: Fichas, índice e PR

**Files:**
- Modify: `docs/modulos/servicos.md` (seção "Por profissional (Empresa)": tabelas, regra, `servicesForProfessional`, testes), `docs/modulos/equipe.md` (matriz: Serviços), `docs/modulos/plano-empresa.md` (linha do Aluguel)

- [ ] **Step 1:** Atualizar as fichas.
- [ ] **Step 2:** `npx vitest run` completo + `npm run typecheck` + `npm run lint` → tudo verde (anotar falhas antigas fora do escopo, sem pular teste).
- [ ] **Step 3:** `graphify update .`
- [ ] **Step 4:** Commit `docs(servicos): ficha por profissional`, push e atualizar o PR rascunho com prints celular/desktop (dona, gerente, Aluguel, CLT).
