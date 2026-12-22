# Planos por profissional (Empresa) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (Native: um Sonnet executa tudo; SEM revisor extra, decisão do usuário 13/12). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pacotes e promoções do Empresa podem valer só para profissionais escolhidas, e a profissional cria as próprias se a chave do contrato permitir.

**Architecture:** O escopo é uma coluna `professional_ids uuid[]` (null = salão todo) em modelo, promoção e pacote vendido. Uma regra pura, `offer-scope.ts`, decide uso e permissão. O uso entra nos dois pontos que já escolhem sessão e promoção (`chooseSession`, `pickPromotion`), recebendo a profissional do atendimento. A UI reaproveita as folhas atuais (`PackageTemplates`, `DiscountPromos`, `BookingSteps`, `ProfessionalSheet`).

**Tech Stack:** Next.js (App Router, server actions), Drizzle + Postgres (RLS), Vitest, Playwright, Tailwind.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-13-planos-por-profissional-design.md` (ler junto; regras numeradas citadas como R1..R14). Prancha: `/mnt/project-files/planos-profissional/prancha-planos-profissional.html`.

## Global Constraints
- Base e PRs: branch `claude/empresa`. NUNCA a main. Nunca banco de produção (`.env.local` = produção); testes só em bancos `_test`.
- A migration usa o próximo número livre (≥ 0136; conferir `src/db/migrations` na main e na `claude/empresa`). É idempotente, sem apagar nada, e só roda com liberação do usuário (`.claude\liberar-migrations`). Não burlar a trava.
- Textos fixos: "Para quem é este pacote?", "Salão todo", "Profissionais escolhidas", "Só com {nome}", "{a} e {b}" (3+: "{a} e mais {n}"), "criado pela {nome}", "+ Criar oferta", "Pode criar os próprios pacotes e promoções", "Só para ela. Você vê e pode pausar.", "Este pacote vale só com a {nome}. Com a {outra} o serviço é cobrado normal e a sessão fica guardada.", "Trocar para a {nome}".
- UX: só folha/diálogo, fonte ≥ 16px nos campos, toast Sonner, regra de leveza, e a bolinha `Dot` (team/Dot.tsx) para a profissional.
- Salão com 1 profissional ativa: nenhuma tela nova aparece (R12).
- Checagem própria ao fim de cada task: `npm run typecheck`, `npm run lint` e os testes da task. Ao final: `graphify update .` e atualizar as fichas `docs/modulos/carteira.md` e `docs/modulos/equipe.md`.

## Review Focus
- Pacote "Salão todo" já vendido antes da migration (null) continua valendo com qualquer profissional. Teste na Task 2.
- Remarcar ou editar um atendimento com sessão para outra profissional fora do escopo: a sessão volta e o serviço passa a ser cobrado (mesma regra de "trocar serviço tira desconto"). Teste na Task 2.
- Uma profissional tentando, via action, criar ou editar uma oferta com o escopo de outra ou do salão recebe `FORBIDDEN`. Teste na Task 3.
- Desligar a chave não pausa as ofertas que a dona criou para aquela profissional, só as que a profissional criou (R7). Teste na Task 4.
- Promoção com escopo e "as N primeiras": a vaga só conta para atendimentos com profissional do escopo, porque é aplicada só nesses. Teste na Task 2.

---

### Task 1: Migration, schema e regra pura do escopo

**Files:**
- Create: `src/db/migrations/0NNN_offer_scope.sql`
- Modify: `src/db/schema.ts` (colunas abaixo)
- Create: `src/features/wallet/offer-scope.ts`
- Test: `tests/unit/offer-scope.test.ts`, `tests/db/migration-offer-scope.test.ts` (banco descartável `assist_mig0NNN_test`, no padrão de `tests/db/migration-0079.test.ts`)

**Interfaces:**
- Produces (`offer-scope.ts`, puro):
  - `type Scope = string[] | null`
  - `inScope(scope: Scope, professionalId: string): boolean`: null significa sempre verdadeiro.
  - `canOwnOffers(bond: Bond, flag: boolean | null): boolean`: flag null segue o vínculo (`partner`/`rent` dão verdadeiro, `employee` dá falso).
  - `scopeLabel(scope: Scope, names: Record<string, string>): string`: devolve "Salão todo", "Só com Bia", "Bia e Ana" ou "Bia e mais 2".
  - `normalizeScope(raw: string[] | null | undefined, activeIds: readonly string[]): ActionResult<Scope>`: vazio ou null dá null; um id fora de `activeIds` dá `VALIDATION "professionalIds"`; remove duplicados e ordena.
- Produces (schema): `packageTemplates.professionalIds`, `promotions.professionalIds`, `clientPackages.professionalIds` (`uuid[]`, nullable); `packageTemplates.createdByProfessionalId`, `promotions.createdByProfessionalId`; `professionals.canOwnOffers` (boolean, nullable).

- [ ] **Step 1: Teste unitário que falha:** `inScope(null,"a")===true`; `inScope(["b"],"a")===false`; `canOwnOffers("employee",null)===false`; `canOwnOffers("rent",null)===true`; `canOwnOffers("partner",false)===false`; `scopeLabel(["a","b","c"],{a:"Bia",b:"Ana",c:"Carla"})==="Bia e mais 2"`; `normalizeScope([],["a"])` dá ok null; `normalizeScope(["x"],["a"])` dá fail VALIDATION.
- [ ] **Step 2:** `npx vitest run tests/unit/offer-scope.test.ts`. Esperado: FAIL (módulo não existe).
- [ ] **Step 3:** Implementar `offer-scope.ts`. Escrever a migration (colunas, FKs compostas `(tenant_id, created_by_professional_id)` → `professionals(tenant_id, id)` no padrão da 0073/0074, GRANT UPDATE (`professional_ids`) em `package_templates`, `promotions`, `client_packages` e (`can_own_offers`) em `professionals`) e o schema Drizzle.
- [ ] **Step 4:** Teste de migration: depois de aplicar, um modelo antigo tem `professional_ids IS NULL`; rodar a migration 2x não dá erro. Rodar `npx vitest run tests/unit/offer-scope.test.ts tests/db/migration-offer-scope.test.ts`. Esperado: PASS. **Antes de aplicar no banco de teste, pedir a liberação ao usuário se a trava bloquear.**
- [ ] **Step 5:** Commit `feat(planos): escopo por profissional em pacotes e promoções (migration)`.

### Task 2: Uso respeita o escopo (agendar, vender, remarcar)

**Files:**
- Modify: `src/features/wallet/session-use.ts`, `src/features/wallet/packages.ts`, `src/features/wallet/promotions.ts`, `src/features/appointments/core.ts`
- Test: `tests/unit/client-packages.test.tsx` (chooseSession), `tests/db/offer-scope-use.test.ts`

**Interfaces:**
- Consumes: `inScope`, `Scope` (Task 1).
- Produces:
  - `PackageOnHand.professionalIds: Scope`. `clientPackageList` passa a preencher esse campo.
  - `chooseSession(pkgs, serviceIds, day, professionalId: string)`: ignora pacote fora do escopo.
  - `outOfScopePackage(pkgs, serviceIds, day, professionalId): PackageOnHand | null`: o pacote que valeria se não fosse o escopo, usado no aviso da Task 7.
  - `pickSession(tx, clientId, serviceIds, today, professionalId)`.
  - `pickPromotion(tx, { clientId, booked, today, professionalId })`: filtra por `inScope`.
  - `sellPackage` copia `professional_ids` do modelo para `client_packages`.
  - `RunningPromotion` ganha `professionalIds: Scope`.

- [ ] **Step 1: Testes que falham:**
  - (unit) Pacote com `professionalIds:["bia"]`: `chooseSession(..., "ana")` dá null e `outOfScopePackage(..., "ana")` devolve o pacote. Pacote null funciona com qualquer id.
  - (db) Agendar com a Ana, com a cliente tendo pacote "Só com Bia": sem `session_reserve`, preço cheio.
  - (db) Agendar com a Bia: a sessão é reservada.
  - (db) Promoção `["bia"]` com 1 vaga: um atendimento com a Ana não consome a vaga.
  - (db) Remarcar um atendimento com sessão da Bia para a Ana: `session_return` e o preço volta ao cheio.
  - (db) Pacote vendido antes da migration (null) vale com a Ana.
- [ ] **Step 2:** `npx vitest run tests/unit/client-packages.test.tsx tests/db/offer-scope-use.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Passar `professionalId` (o do atendimento, já resolvido no `insertAppointment`) até `pickSession`/`pickPromotion`. Na remarcação ou edição que troca de profissional, conferir de novo o escopo da sessão e da promoção do atendimento. Fora do escopo, aplicar o mesmo caminho que hoje roda quando o serviço muda: anular a reserva e tirar a promoção.
- [ ] **Step 4:** Rodar os testes acima mais `tests/db/promotions.test.ts tests/db/wallet.test.ts`. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(planos): sessão e promoção só valem com a profissional do escopo`.

### Task 3: Quem pode criar (dona x profissional com a chave)

**Files:**
- Create: `src/features/wallet/offer-actor.ts`
- Modify: `src/features/wallet/actions.ts`, `src/features/wallet/packages.ts` (`createTemplate`/`updateTemplate` gravam o escopo e quem criou), `src/features/wallet/promotions.ts` (idem), `src/features/team/access.ts`, `src/lib/tenant.ts` (ou onde está `requireTenantFor`), menu (`menu-data.ts`, TabBar/SideNav/AppMenu já leem o `canOpenPath`)
- Test: `tests/db/offer-actor.test.ts`, `tests/unit/team-access.test.ts`

**Interfaces:**
- Consumes: `canOwnOffers`, `normalizeScope` (Task 1).
- Produces:
  - `type OfferActor = { mode: "salon" } | { mode: "own"; professionalId: string } | null`
  - `offerActorOf(tx, me: { role; professionalId }): Promise<OfferActor>`: dona dá `salon`; profissional com `canOwnOffers` dá `own`; os demais dão null.
  - `canEditOffer(actor: OfferActor, offer: { professionalIds: Scope; createdByProfessionalId: string | null }): boolean`: `own` só edita quando o escopo é exatamente `[ela]` e foi ela quem criou.
  - `canOpenPlans(role: Role, ownsOffers: boolean): boolean`: dona dá verdadeiro, profissional depende de `ownsOffers`, admin dá falso.
  - As actions de criar/editar/pausar/encerrar/vender passam a aceitar `professionalIds?: string[]`. No modo `own`, o escopo é sempre forçado a `[ela]` (o valor recebido é ignorado) e grava `created_by_professional_id`.
  - `loadPackageTemplates`/`loadPromotions` no modo `own` devolvem as dela mais as do salão (null) sem `priceCents`.

- [ ] **Step 1: Testes que falham (db):**
  - Uma funcionária (chave null) chamando `createPackageTemplateAction` recebe `FORBIDDEN`.
  - Uma parceira cria a oferta, e o escopo gravado é `[ela]` mesmo mandando `["outra"]`.
  - A parceira editando uma oferta do salão recebe `FORBIDDEN`.
  - A parceira vendendo um pacote do salão recebe `FORBIDDEN`.
  - A dona cria com `["bia","ana"]` e isso é gravado.
  - (unit) `canOpenPlans("professional", true)===true`, `canOpenPlans("admin", true)===false`.
- [ ] **Step 2:** `npx vitest run tests/db/offer-actor.test.ts tests/unit/team-access.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Trocar o `canAs(me,"finance.salon")` dessas actions por `offerActorOf` + `canEditOffer`. Tirar `/planos` de `HIDDEN_FOR_PROFESSIONAL` e fazer a página e o menu decidirem com `canOpenPlans`. Profissional sem a chave que abre `/planos` é redirecionada para `/agenda`, como hoje.
- [ ] **Step 4:** Rodar os testes da task mais `tests/unit/wallet-permissions.test.ts`. Esperado: PASS (ajustar esse teste ao novo modo, mantendo `FORBIDDEN` para a gerente).
- [ ] **Step 5:** Commit `feat(planos): profissional com a chave do contrato cria as próprias ofertas`.

### Task 4: Chave no contrato, desligar e desativar

**Files:**
- Modify: `src/features/team/terms.ts` (`Terms.canOwnOffers: boolean | null`), `src/features/team/actions.ts` (`saveTerms`, `removeProfessional`), `src/features/team/core.ts`, `src/features/team/ProfessionalSheet.tsx`
- Test: `tests/db/offer-owner-flag.test.ts`

**Interfaces:**
- Consumes: `canOwnOffers` (Task 1), `offerActorOf` (Task 3).
- Produces: `saveTerms(professionalId, terms)` grava `can_own_offers`. Quando a chave passa a valer falso, roda `pauseOwnOffers(tx, professionalId)`, que põe `paused=true` nas ofertas com escopo `[ela]` e `created_by_professional_id = ela`. `removeProfessional` pausa as ofertas com escopo exatamente `[ela]`. Quando o destino é "passar para outra", acrescenta essa outra ao `client_packages.professional_ids` dos pacotes que tinham só ela.

- [ ] **Step 1: Testes que falham (db):**
  - Desligar a chave pausa a oferta criada pela Bia e não pausa a oferta `["bia"]` criada pela dona.
  - Desativar a Bia passando para a Ana: o pacote vendido `["bia"]` vira `["bia","ana"]`, e as ofertas `["bia"]` ficam pausadas.
  - Trocar o vínculo de `employee` para `rent` com a chave null: `canOwnOffers` passa a dar verdadeiro.
- [ ] **Step 2:** `npx vitest run tests/db/offer-owner-flag.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar. Na `ProfessionalSheet`, criar o grupo "PLANOS" abaixo do contrato, com o interruptor e o subtexto da prancha (tela 5). O valor inicial mostrado é `canOwnOffers(bond, flag)`. Mexer no interruptor grava o boolean.
- [ ] **Step 4:** Rodar os testes da task mais `tests/db/team-sheet-actions.test.ts tests/db/commission.test.ts`. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(equipe): chave "Pode criar os próprios pacotes e promoções" no contrato`.

### Task 5: Telas da dona (filtro, selo, passo "Para quem?")

**Files:**
- Modify: `src/app/(app)/planos/page.tsx`, `src/features/wallet/PackageSheets.tsx`, `src/features/wallet/DiscountPromos.tsx`, `src/features/wallet/views.ts` (`templateView`/`promotionView` com `scope`, `scopeLabel`, `createdByName`), `src/features/wallet/SoldPackages.tsx`
- Create: `src/features/wallet/ScopeStep.tsx`, `src/features/wallet/ScopeFilter.tsx`
- Test: `tests/unit/scope-step.test.tsx`, `tests/e2e/planos-profissional.spec.ts`

**Interfaces:**
- Consumes: `scopeLabel` (Task 1); actions com `professionalIds` (Task 3); `servicesForProfessional(tx, id)` da thread Serviços. Se ela não existir na base, criar `offerServices(tx, ids: string[] | null)` em `packages.ts`, que devolve os `services` ativos, e trocar depois.
- Produces: `ScopeStep({ professionals: {id,name,color}[], value: Scope, onChange })` e `ScopeFilter({ professionals, value: "all" | "salon" | string, onChange })`.

- [ ] **Step 1: Teste que falha (unit):** `ScopeStep` com 3 profissionais. Marcar "Profissionais escolhidas" sem ninguém deixa "Continuar" desabilitado. Marcar a Bia chama `onChange(["bia"])`. Com 1 profissional ativa o componente não renderiza nada.
- [ ] **Step 2:** `npx vitest run tests/unit/scope-step.test.tsx`. Esperado: FAIL.
- [ ] **Step 3:** Inserir `ScopeStep` como 2º passo do criar pacote (os passos seguintes viram 3 e 4) e do criar promoção. A lista de serviços do passo seguinte usa a união dos serviços das escolhidas. Na lista, o filtro `ScopeFilter` fica acima dos cartões das abas Pacotes e Promoções. Selo no topo de cada cartão, "criado pela X" no rodapé, e o botão do topo com o texto "+ Criar oferta", que abre a escolha Pacote ou Promoção (seguindo a tela 1 da prancha).
- [ ] **Step 4:** Rodar o unit, mais o e2e (porta 3100, banco de teste do worktree) em que a dona cria o pacote "Só com Bia" e o cartão mostra o selo. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(planos): filtro por profissional e passo "Para quem?"`.

### Task 6: Planos na visão da profissional

**Files:**
- Modify: `src/app/(app)/planos/page.tsx` (modo `own`), `src/features/wallet/PlansTabs.tsx` (abas "Ofertas" | "Minhas clientes" no modo `own`), `src/features/wallet/SoldPackages.tsx` (filtrar pelas dela)
- Test: `tests/e2e/planos-profissional.spec.ts` (acrescentar o caso)

**Interfaces:**
- Consumes: `offerActorOf`, loaders no modo `own` (Task 3).

- [ ] **Step 1: Caso e2e que falha:** a parceira entra, abre Planos, vê a seção "Minhas" com a oferta dela e "Do salão" sem preço, cria uma oferta sem o passo "Para quem?" e não vê a oferta da Ana.
- [ ] **Step 2:** Rodar o e2e. Esperado: FAIL.
- [ ] **Step 3:** Implementar seguindo a tela 6 da prancha. "Do salão" fica só para consulta, sem botões. O passo de serviços mostra o selo "Só com você". Os números do topo contam só os dela.
- [ ] **Step 4:** Rodar o e2e. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(planos): página Planos da profissional`.

### Task 7: Agendar mostra o porquê e oferece trocar

**Files:**
- Modify: `src/features/appointments/BookingSteps.tsx`, `src/features/wallet/actions.ts` (`loadClientPackages` com `professionalIds`)
- Test: `tests/unit/booking-package-scope.test.tsx`

**Interfaces:**
- Consumes: `chooseSession`, `outOfScopePackage` (Task 2); `scopeLabel` (Task 1).

- [ ] **Step 1: Teste que falha (unit):**
  - Com o pacote "Só com Bia" e a profissional Ana escolhida, aparece o texto do aviso (Global Constraints), aparece o botão "Trocar para a Bia" e não aparece o interruptor "Usar sessão do pacote".
  - Clicar em "Trocar para a Bia" troca a profissional do formulário.
  - Uma promoção `["ana"]` não aparece quando a profissional é a Bia.
- [ ] **Step 2:** `npx vitest run tests/unit/booking-package-scope.test.tsx`. Esperado: FAIL.
- [ ] **Step 3:** Implementar no grupo "Pacote da cliente" seguindo a tela 4 da prancha. O botão troca a profissional e mantém o horário quando ela está livre nele. Se não estiver, volta ao passo "Quando" com a Bia já selecionada.
- [ ] **Step 4:** Rodar o teste. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(agendar): aviso de pacote só com outra profissional`.

### Task 8: Fichas, graphify e PR

- [ ] Atualizar `docs/modulos/carteira.md`, criando a seção "Escopo por profissional (Empresa)" com as regras R1..R10 em uma linha cada e os nomes das funções. Atualizar `docs/modulos/equipe.md` com a chave do contrato e com a mudança em `/planos` para a profissional.
- [ ] `graphify update .`
- [ ] `npm run typecheck && npm run lint && npx vitest run`. Esperado: tudo verde.
- [ ] Abrir o PR rascunho para `claude/empresa`. A migration só é aplicada com a liberação do usuário. NÃO mergear na main.
