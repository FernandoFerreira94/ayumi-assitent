# Segmento 1: Gerente, clientes por profissional, vínculo e comissão, Recursos do salão

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fechar o segmento 1 do plano Empresa:
- Gerente com acesso restrito.
- Profissional vê só as clientes dela.
- Vínculo de cada profissional (salário, parceria ou aluguel), com comissão calculada.
- Campo de plano no salão, sem trava.
- Tela Recursos do salão.
- Calendário do salão: o Google e o link do iPhone da dona recebem os atendimentos de todas as profissionais (Task 9).
- Primeiro acesso Empresa: um passo a passo que mostra à dona tudo o que ela pode configurar (Task 10).

**Architecture:**
- Papéis e telas continuam em funções puras (`team/permissions.ts`, `team/access.ts`). O recorte por profissional fica na camada de dados, com teste por papel, e a RLS continua só por salão.
- Dados novos entram em duas migrations:
  - **0078:** `tenant_features` (uma linha por salão, colunas tipadas), `tenants.plan` e `clients.created_by_professional_id`.
  - **0079:** termos do vínculo em `professionals`.
- Comissão é calculada por consulta agregada (sem tabela de resumo) a partir do valor recebido no extrato (`client_ledger`).
- As telas novas são a folha da profissional e Ajustes > Recursos, e só começam depois da prancha aprovada.

**Tech Stack:** Next.js (App Router), TypeScript, Drizzle + Postgres com RLS, Vitest, Playwright.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-02-salao-empresa-agendamento-online-design.md`, seções §5, §6, §8 e §11b. As marcações **[call]** do desenho seguem a recomendação, que o Fernando aceitou em 02/12.

**Pedido do Fernando (03/12):**\n- No Empresa, a dona adiciona a profissional e manda a ela o link de liberação; a profissional só entra depois de confirmar. Isso já existe desde a Parte B.\n- O calendário do salão tem todos os atendimentos.\n- O primeiro acesso Empresa leva a dona a ajustar e conhecer tudo o que ela tem para gerenciar.\n\n**Base:** branch `claude/empresa`. Os PRs apontam para ela; nada vai para a main nem para produção antes da validação local do Fernando.

## Global Constraints

- Português do Brasil na UI, nas mensagens e nos commits.
- Salão com uma pessoa só (só a dona) funciona **exatamente** como hoje:
  - mesmas telas e mesmas consultas;
  - as únicas novidades são a linha Recursos em Ajustes e o plano `individual`.
- Uma pessoa, um salão. Migration nunca apaga dados.
- As migrations seguem a numeração livre: **0078** e **0079**. Cada uma é testada em banco `_test` descartável com dados no formato da 0077 (`tests/db-guard.ts`). Nunca usar `.env.local`, que aponta para produção.
- A trava vale no servidor (actions e consultas), não só na tela.
- Ações em folha ou diálogo, nunca em página nova, exceto as linhas de Ajustes, que já são subpáginas. A UI só começa com a prancha aprovada.
- Dinheiro em centavos (`integer`); percentual em `numeric(5,2)` entre 0 e 100.
- Ao mudar tabela ou regra, atualizar `docs/modulos/equipe.md` (e `clientes.md` e `plataforma.md` quando tocar nelas).
- O executor roda `pnpm test`, `pnpm typecheck`, `pnpm lint` e `pnpm build`. O e2e é do Fernando.

## Review Focus

- **Salão individual:** a dona vê todas as clientes e todas as telas de antes, inclusive com `professional_sees_all_clients` desligado.
- **Cliente antiga, primeira vez com a profissional:** ela não aparece na lista da profissional. No agendar, digitar o telefone completo encontra a cliente (só nome e telefone) e permite marcar.
- **Cliente atendida por duas profissionais:** aparece para as duas, e o histórico de cada uma mostra só os atendimentos dela.
- **Falta com sinal retido:** o valor retido entra na base da comissão. Atendimento concluído com desconto ou sessão de pacote usa o valor recebido (`paidCentsOf`).
- **Atendimento passa da Bia para a Carla:** o evento sai do Google da Bia e entra no da Carla. No calendário do salão (Google da dona), o evento é o mesmo, só com o nome trocado.
- **Vínculo trocado no meio do mês:** o mês inteiro é calculado pelo vínculo atual, porque não há histórico no v1. A folha avisa isso antes de salvar.

---

### Task 1: Prancha do segmento 1 (feita pelo controlador; trava as Tasks 6 e 7)

**Files:**
- Create: `/mnt/project-files/gestao-empresa/prancha-segmento1.html` (telas 7 e 8: passo a passo Empresa e calendário do salão)

- [ ] Telas, no padrão das pranchas HTML (celular + desktop, Lavanda, Quicksand, vidro):
  1. Equipe com selos Dona, Gerente e Profissional.
  2. Folha da profissional com papel, vínculo (3 opções com os campos de cada uma), onde cai o dinheiro (conta da profissional desabilitada com "precisa do Mercado Pago") e resumo do mês.
  3. Ajustes > Recursos com plano (Individual/Empresa, "liberado para teste"), comissão automática, "profissional vê todas as clientes" e a lista "em breve".
  4. Lista de clientes da profissional e busca por telefone no agendar.
- [ ] Mandar ao Fernando e esperar o ok antes das Tasks 6 e 7.

### Task 2: Gerente com acesso restrito

**Files:**
- Modify:
  - `src/features/team/permissions.ts`
  - `src/features/team/access.ts`
  - `src/features/dashboard/data.ts` (caixas de dinheiro)
  - `src/features/team/core.ts`
  - `src/features/team/actions.ts`
- Test:
  - `tests/unit/permissions.test.ts`
  - `tests/unit/team-access.test.ts`
  - `tests/db/member-role.test.ts`

**Interfaces:**
- Produces:
  - `ACTIONS` ganha `"team.terms"` (vínculo, comissão e onde cai o dinheiro) e `"salon.features"` (Recursos).
  - `setMemberRole(userId: string, role: "admin" | "professional"): Promise<ActionResult>`, em `team/actions.ts`.
  - `canSeeMoney(role: Role): boolean`, em `team/access.ts`.

- [ ] **Step 1: testes da matriz.** Atualizar `permissions.test.ts`:
  - `admin` nega `finance.salon`, `salon.settings`, `team.terms`, `salon.features`, `billing.manage` e `salon.delete`;
  - `admin` permite `team.manage`, `agenda.edit` (qualquer alvo), `clients.manage` e `services.manage`;
  - `owner` permite tudo.
- [ ] **Step 2:** `team-access.test.ts`:
  - `canOpenPath("admin", p)` é falso para `/financeiro`, `/planos`, `/ajustes/whatsapp`, `/ajustes/mensagens`, `/ajustes/pagamentos` e `/ajustes/recursos`;
  - é verdadeiro para `/agendamentos`, `/servicos`, `/vagas`, `/ajustes/equipe` e `/ajustes/expediente`;
  - `canSeeMoney` é verdadeiro só para `owner`.
- [ ] **Step 3: rodar e ver falhar.** `pnpm vitest run tests/unit/permissions.test.ts tests/unit/team-access.test.ts`
- [ ] **Step 4: implementar.**
  - Em `can`, o admin passa só em `team.manage`, `agenda.edit`, `clients.manage`, `services.manage`, `finance.own` e `calendar.own`.
  - Em `access.ts`, criar `HIDDEN_FOR_ADMIN` com a lista do Step 2.
  - `loadDashboard` devolve `week`/`month` null quando `!canSeeMoney(role)`, o mesmo caminho que a profissional já usa.
  - A receita por serviço em `/servicos` só aparece com `canSeeMoney`.
- [ ] **Step 5: teste de banco `member-role.test.ts`.**
  - A dona troca Bia de profissional para gerente e de volta: ok.
  - Trocar a dona: `FORBIDDEN`.
  - A gerente chama `setMemberRole`: `FORBIDDEN`.
  - Gerente sem profissional ligada fica com `professional_id` null. Voltar a profissional exige um `professional_id` livre, senão dá `INVALID_INPUT`.
- [ ] **Step 6: implementar `setMemberRole`.** Só a dona (`team.terms`), dentro do `withTenant`, nunca no papel `owner`.
- [ ] **Step 7:** rodar os três testes, `pnpm typecheck` e commitar com a mensagem `Equipe: gerente sem dinheiro nem ajustes do salão; dona troca o papel`.

### Task 3: `tenant_features`, plano do salão e quem criou a cliente (migration 0078)

**Files:**
- Create:
  - `src/db/migrations/0078_tenant_features.sql`
  - `src/features/salon/features.ts`
- Modify:
  - `src/db/schema.ts`
  - `src/features/team/core.ts` (troca para Empresa)
  - `src/features/clients/core.ts` (`insertClient` grava quem criou)
  - lista do `/admin` (coluna Plano)
- Test:
  - `tests/db/tenant-features.test.ts`
  - `tests/db/migration-0078.test.ts`

**Interfaces:**
- Produces:
  - `type Features = { commissionEnabled: boolean; professionalSeesAllClients: boolean }`
  - `getFeatures(tx: Tx): Promise<Features>`. Sem linha, devolve os padrões `{ commissionEnabled: false, professionalSeesAllClients: false }`.
  - `setFeatures(tx: Tx, patch: Partial<Features>): Promise<void>` (upsert).
  - `tenants.plan: "individual" | "empresa"` e `tenants.addonAgendaAutomatica: boolean`.
  - `clients.createdByProfessionalId: string | null`.

- [ ] **Step 1: teste da migration.** Banco na 0077 com 2 salões e clientes. Aplicar a 0078 duas vezes, sem erro.
  - Todo salão fica `individual`, inclusive o que já tem 2+ profissionais ativas, que vira `empresa` pelo backfill.
  - Nenhuma linha muda além disso, e `created_by_professional_id` fica null.
- [ ] **Step 2: escrever a migration.**
  - `tenant_features (tenant_id uuid PK FK tenants ON DELETE CASCADE, commission_enabled bool not null default false, professional_sees_all_clients bool not null default false, updated_at timestamptz not null default now())`, com RLS `tenant_isolation` e FORCE, como a 0073.
  - `tenants.plan text not null default 'individual' check (plan in ('individual','empresa'))` e `tenants.addon_agenda_automatica bool not null default false`.
  - Backfill de `plan='empresa'` onde `count(professionals ativas) >= 2`.
  - `clients.created_by_professional_id uuid null references professionals(id) on delete set null`.
  - Usar `IF NOT EXISTS` e `ON CONFLICT` para poder rodar duas vezes.
- [ ] **Step 3: teste `tenant-features.test.ts`.**
  - Padrões sem linha.
  - `setFeatures` parcial preserva o outro campo.
  - O salão A não lê o B.
  - Criar ou reativar a 2ª profissional ativa muda `plan` para `empresa`. Desativar não volta para `individual`.
  - `insertClient` feito por uma profissional grava `created_by_professional_id`; feito pela dona ou gerente, null.
- [ ] **Step 4:** implementar `features.ts`, a troca de plano em `createProfessional`/`activateProfessional` e o `insertClient(tx, input, createdBy?: string | null)`.
- [ ] **Step 5:** coluna Plano na lista do `/admin`, só leitura.
- [ ] **Step 6:** rodar os testes e o typecheck, e commitar com a mensagem `Salão: recursos, plano sem trava e quem criou a cliente (0078)`.

### Task 4: Profissional vê só as clientes dela

**Files:**
- Create: `src/features/clients/scope.ts`
- Modify:
  - `src/features/clients/core.ts` (`searchClients`, `countClients`, `clientStats`, `clientSummary`)
  - `src/features/clients/history.ts`
  - `src/features/clients/actions.ts` (`loadClientCard`, `loadClientHistory`, `createClient`)
  - `src/app/(app)/clientes/page.tsx`
  - `src/features/appointments/actions.ts` (busca do agendar)
  - `src/features/messaging/actions.ts` (lista de conversas)
- Test: `tests/db/clients-professional.test.ts`

**Interfaces:**
- Consumes:
  - `getFeatures` (Task 3)
  - `ownAgendaId(actor)` (`team/permissions.ts`)
- Produces:
  - `clientScope(professionalId: string | undefined): SQL | undefined`, em `clients/scope.ts`. Devolve `undefined` para dona e gerente, ou quando `professionalSeesAllClients`. Caso contrário devolve `exists(appointment da cliente com professional_id = X) or created_by_professional_id = X`.
  - `scopeFor(tx: Tx, actor: Actor): Promise<string | undefined>`. Devolve a profissional a filtrar, ou `undefined`.
  - `searchClients(tx, q, scopeId?)`. Com `scopeId` e `q` de 10 ou 11 dígitos igual ao telefone de uma cliente fora do recorte, devolve também essa cliente com `outsideScope: true`, só id, nome e telefone.

- [ ] **Step 1: testes (`clients-professional.test.ts`).**
  - Salão com Ana e Bia, e as clientes C1 (atendida pela Ana), C2 (pelas duas) e C3 (criada pela Bia, sem atendimento).
  - A Ana lista C1 e C2. A Bia lista C2 e C3. A dona lista as três.
  - O `count` bate com a lista.
  - O histórico de C2 para a Ana mostra só os atendimentos dela.
  - `loadClientCard` de C3 pela Ana dá `NOT_ALLOWED`.
  - A Ana busca C3 pelo telefone completo e recebe `outsideScope: true`. Com nome parcial, não recebe.
  - Com `professionalSeesAllClients` ligado, a Ana lista as três.
  - A conversa do WhatsApp de C3 não aparece para a Ana.
- [ ] **Step 2:** rodar e ver falhar.
- [ ] **Step 3: implementar `scope.ts`.**
  - Aplicar `clientScope` em cada leitura listada em **Files**.
  - O card e o histórico de cliente fora do recorte respondem `NOT_ALLOWED`. Os campos de dinheiro do card (gasto total, saldo) ficam só com `canSeeMoney` ou `finance.own` do próprio atendimento.
  - `createClient` pela profissional grava `created_by_professional_id` (Task 3).
- [ ] **Step 4:** rodar o teste da dona: um salão individual devolve exatamente as mesmas linhas de antes (comparar com a consulta sem escopo).
- [ ] **Step 5:** rodar os testes, o typecheck e o build, e commitar com a mensagem `Clientes: profissional vê só as dela; busca por telefone completo no agendar`.

### Task 5: Vínculo e comissão (migration 0079 e cálculo)

**Files:**
- Create:
  - `src/db/migrations/0079_professional_terms.sql`
  - `src/features/team/terms.ts` (pura)
  - `src/features/team/commission.ts` (consulta)
- Modify:
  - `src/db/schema.ts`
  - `src/features/team/actions.ts` (`saveTerms`)
- Test:
  - `tests/unit/terms.test.ts`
  - `tests/db/commission.test.ts`
  - `tests/db/migration-0079.test.ts`

**Interfaces:**
- Produces:
  - `type Bond = "employee" | "partner" | "rent"`
  - `type Terms = { bond: Bond; commissionPct: number | null; salaryCents: number | null; salonPct: number | null; rentCents: number | null; rentPeriod: "day" | "week" | "month" | null; payoutTo: "salon" | "professional" }`
  - `validateTerms(t: Terms): ActionResult<Terms>`
  - `shareOf(t: Terms, receivedCents: number): { professionalCents: number; salonCents: number }`
  - `rentDue(t: Terms, workedDays: string[] /* YYYY-MM-DD */): number`
  - `type CommissionRow = { professionalId: string; name: string; bond: Bond; services: number; receivedCents: number; professionalCents: number; salonCents: number; rentCents: number; salaryCents: number | null; direction: "pay_professional" | "receive_from_professional"; balanceCents: number }`
  - `commissionsInRange(tx: Tx, [from, to]: [Date, Date], professionalId?: string): Promise<CommissionRow[]>`
  - `saveTerms(professionalId: string, terms: Terms): Promise<ActionResult>` exige `team.terms`.

- [ ] **Step 1: migration e teste.** Colunas em `professionals`:
  - `bond text not null default 'employee' check (bond in ('employee','partner','rent'))`
  - `commission_pct numeric(5,2)` e `salon_pct numeric(5,2)`, ambos `check between 0 and 100`
  - `salary_cents int check >= 0` e `rent_cents int check >= 0`
  - `rent_period text check in ('day','week','month')`
  - `payout_to text not null default 'salon' check in ('salon','professional')`, `terms_saved_at timestamptz` (gravado por `saveTerms`; usado na Task 10)

  O teste roda sobre a 0078 e confere que as profissionais existentes ficam `employee`, sem comissão, com `payout_to = 'salon'`. A migration roda duas vezes sem erro.
- [ ] **Step 2: testes puros (`terms.test.ts`).** Vínculo, entrada e resultado esperado:

  | Vínculo | Entrada | Esperado |
  |---|---|---|
  | `employee` 40% | recebido 10000 | `{ professionalCents: 4000, salonCents: 6000 }` |
  | `employee` sem % | 10000 | `{ 0, 10000 }` |
  | `partner` com `salonPct` 30 | 10000 | `{ 7000, 3000 }` |
  | `rent` | 10000 | `{ 10000, 0 }` |
  | arredondamento 33,33% | 1000 | profissional `Math.round` = 333, salão 667 (soma = recebido) |

  Mais os casos de `rentDue`:
  - `day` 5000 com 3 dias trabalhados = 15000;
  - `week` 20000 com dias em 2 semanas ISO = 40000;
  - `month` 80000 com dias em 1 mês = 80000.

  E os casos de `validateTerms`:
  - `partner` sem `salonPct` e `rent` sem valor ou período dão `INVALID_INPUT`;
  - `payoutTo: "professional"` dá `INVALID_INPUT` com o código `NEEDS_MERCADO_PAGO`, até o segmento 5.
- [ ] **Step 3: teste de banco (`commission.test.ts`).**
  - Novembro, a Ana `employee` 40% e a Bia `partner` com salão 30%.
  - Atendimentos:
    - concluído pago 10000;
    - concluído com desconto pago 8000;
    - sessão de pacote (o `paidCentsOf` da sessão);
    - falta com 2000 retido;
    - cancelado, que não entra;
    - de dezembro, que fica fora do período.
  - `receivedCents` é a soma de `paidCentsOf` dos concluídos mais `retained` das faltas.
  - `direction` é `pay_professional` quando `payout_to = 'salon'`. O `balanceCents` do aluguel é `-rentCents`, a receber da profissional.
  - Com `professionalId`, devolve só ela.
- [ ] **Step 4:** implementar.
  - `terms.ts` puro.
  - `commission.ts` com uma consulta agrupada por `professional_id`: `status in ('done','no_show')`, `starts_at` no período, valor por `paidCentsOf` (concluído) ou `sum(retained)` (falta) e dias trabalhados por `distinct date(starts_at at time zone 'America/Sao_Paulo')`.
  - `saveTerms` só para a dona.
- [ ] **Step 5:** rodar os testes, o typecheck e o lint, e commitar com a mensagem `Equipe: vínculo (salário, parceria, aluguel) e comissão pelo valor recebido (0079)`.

### Task 6: Folha da profissional (depois da prancha)

**Files:**
- Modify:
  - `src/features/team/TeamList.tsx`
  - componente novo da folha, ao lado: `src/features/team/ProfessionalSheet.tsx`
- Test: `tests/unit/professional-sheet.test.tsx`

**Interfaces:**
- Consumes:
  - `saveTerms`, `commissionsInRange`, `setMemberRole`
  - `getFeatures().commissionEnabled`

- [ ] **Step 1: testes de componente.**
  - A dona vê as seções Papel, Vínculo, Onde cai o dinheiro e "Este mês".
  - A gerente vê só nome, cor e horários, sem Vínculo, Papel ou valores.
  - Trocar o vínculo mostra os campos do tipo (parceria pede % do salão; aluguel pede valor e período).
  - "Conta da profissional" fica desabilitada, com o texto da prancha.
  - Com `commissionEnabled` desligado, "Este mês" mostra o texto de ligar em Recursos, e não os valores.
  - Salvar com o mês em andamento mostra o aviso "o mês todo será recalculado com o novo vínculo".
- [ ] **Step 2:** implementar seguindo a prancha aprovada. Selos Dona, Gerente e Profissional na lista. Valores com máscara de dinheiro (`R$`) e números importantes grandes, em negrito e com cor (padrão do app).
- [ ] **Step 3:** rodar os testes, o typecheck, o lint e o build. Commitar com a mensagem `Equipe: folha da profissional com papel, vínculo e comissão do mês`.

### Task 7: Ajustes > Recursos (depois da prancha)

**Files:**
- Create:
  - `src/app/(app)/ajustes/recursos/page.tsx`
  - `src/features/salon/FeaturesPanel.tsx`
  - action `saveFeatures` em `src/features/salon/actions.ts`
- Modify: `src/features/settings/summary.tsx` (linha Recursos)
- Test:
  - `tests/unit/features-panel.test.tsx`
  - `tests/unit/features-actions.test.ts`

**Interfaces:**
- Consumes: `getFeatures`, `setFeatures` e `tenants.plan` (Task 3)
- Produces: `saveFeatures(patch: Partial<Features>): Promise<ActionResult>` exige `salon.features` (só a dona).

- [ ] **Step 1: testes.**
  - A gerente e a profissional recebem `FORBIDDEN` em `saveFeatures` e são redirecionadas da página.
  - A dona liga e desliga os dois recursos.
  - O plano mostra "Individual" ou "Empresa", com o selo "liberado para teste".
  - A lista "em breve" (link público, sinal online, lista de espera, avaliação, aniversário, anamnese, Agenda automática) não tem interruptor.
  - A linha IA no WhatsApp leva a Ajustes > IA (sem duplicar a coluna `ai_enabled`).
- [ ] **Step 2:** implementar seguindo a prancha. Toast de sucesso e de erro (Sonner, no topo).
- [ ] **Step 3:** rodar os testes, o typecheck, o lint e o build. Commitar com a mensagem `Ajustes: Recursos do salão (comissão e clientes da profissional)`.

### Task 8: e2e e fichas (roda por último, depois das Tasks 9 e 10)

**Files:**
- Modify:
  - `tests/e2e/equipe.spec.ts`
  - `docs/modulos/equipe.md`
  - `docs/modulos/clientes.md`
  - `docs/modulos/plataforma.md`

- [ ] **Step 1: e2e.**
  - A dona convida uma gerente. A gerente não abre `/financeiro` nem `/ajustes/recursos` e vê a agenda de todas.
  - A profissional vê só as clientes dela.
  - A dona define a Bia como parceira com 30% e vê "Este mês".
  - A dona liga "profissional vê todas as clientes" e a profissional passa a ver todas.
- [ ] **Step 2:** atualizar as fichas: tabelas 0078 e 0079, matriz de papéis com Gerente, recorte de clientes e regra da comissão.
- [ ] **Step 3:** rodar `pnpm test`, o typecheck, o lint e o build, e commitar com a mensagem `Equipe: e2e de gerente, clientes e comissão; fichas`.
- [ ] **Step 4:** push e PR rascunho para `claude/empresa`. O Fernando roda `equipe.spec.ts` no PC.

### Task 9: Calendário do salão (Google e link do iPhone da dona com todas)

**Files:**
- Create:
  - `src/db/migrations/0080_google_event_links.sql`
  - `src/features/google/salon-calendar.ts`
- Modify:
  - `src/features/google/server.ts` (`syncAppointmentSafe`)
  - `src/features/calendar-feed/server.ts` (feed do link)
  - `src/features/salon/features.ts` (Task 3)
- Test:
  - `tests/db/salon-calendar.test.ts`
  - `tests/db/migration-0080.test.ts`

**Interfaces:**
- Consumes: `getFeatures` (Task 3) e `professionalGoogleAccountRaw`
- Produces:
  - `Features.ownerCalendarAll: boolean`, com padrão `true`. Coluna `tenant_features.owner_calendar_all`, que entra nesta migration.
  - `google_event_links (appointment_id uuid FK ON DELETE CASCADE, account_user_id text, event_id text, PK(appointment_id, account_user_id))`, com RLS por salão via a tabela `appointments`.
  - `salonCalendarTargets(tx: Tx, appointmentId: string): Promise<{ userId: string; professionalId: string }[]>`. Lista as contas Google que recebem o evento: a da profissional do atendimento e, com `ownerCalendarAll`, a da dona, sem repetir a mesma conta.

- [ ] **Step 1: testes.**
  - **Salão com uma profissional (só a dona):** continua com um evento só, igual a hoje, usando o mesmo `appointments.google_event_id`.
  - **Atendimento da Bia:**
    - um evento no Google da Bia e um no Google da dona;
    - o título no da dona começa com "Bia · ".
  - **Atendimento da própria dona:** um evento só.
  - **Remarcar ou cancelar:** atualiza ou apaga nos dois.
  - **Trocar de profissional (Bia → Carla):**
    - apaga no Google da Bia e cria no da Carla;
    - no da dona, só atualiza.
  - **`ownerCalendarAll` desligado:** só a profissional recebe.
  - **Link do iPhone da dona:** traz os atendimentos de todas (com o nome da profissional). O link da Bia traz só os dela.
  - **Ida e volta na agenda da dona:** os eventos que o Bubbly criou no Google dela não voltam como bloqueio da dona. Para isso, a importação ignora os eventos listados em `google_event_links`.
- [ ] **Step 2:** escrever a migration 0080. Os eventos que já existem continuam em `appointments.google_event_id`; os novos destinos vão para `google_event_links`. Testar duas vezes sobre a 0079.
- [ ] **Step 3:** implementar. Um erro no Google da dona não impede o evento da profissional (`syncAppointmentSafe` segue tratando cada destino).
- [ ] **Step 4:** atualizar a ficha `docs/modulos/google.md` (ou `calendario-iphone.md`). Rodar os testes, o typecheck e o build, e commitar com a mensagem `Calendário do salão: Google e link da dona com todas as profissionais (0080)`.

### Task 10: Primeiro acesso Empresa (depois da prancha)

**Files:**
- Create:
  - `src/features/team/setup-checklist.ts` (pura + leitura)
  - `src/features/team/TeamSetupCard.tsx`
- Modify:
  - Painel (celular e desktop)
  - topo de `/ajustes/equipe`
  - passo Salão do `/primeiro-acesso`: pergunta "Você trabalha sozinha ou com equipe?"
  - `tenant_features.team_setup_dismissed_at` (migration da Task 9, se ainda não aplicada; senão numerada em seguida)
- Test:
  - `tests/unit/setup-checklist.test.ts`
  - `tests/db/setup-checklist.test.ts`

**Interfaces:**
- Produces:
  - `type SetupStep = "add_professionals" | "send_invites" | "roles_and_terms" | "hours" | "features" | "salon_calendar" | "whatsapp"`
  - `teamSetupState(tx: Tx): Promise<{ show: boolean; steps: { step: SetupStep; done: boolean }[] }>`

- [ ] **Step 1: testes.**
  - `show` é true para a dona quando o plano é `empresa` (ou quando ela respondeu "com equipe" no primeiro acesso) e não dispensou o passo a passo.
  - `show` é false para a gerente, para a profissional e para o salão individual.
  - Cada passo fica `done` pelos dados:
    - `add_professionals`: 2 ou mais profissionais ativas;
    - `send_invites`: toda profissional ativa tem login ou convite pendente;
    - `roles_and_terms`: o vínculo de cada profissional ativa foi salvo ao menos uma vez (`professionals.terms_saved_at`);
    - `hours`: há expediente para cada profissional ativa;
    - `features`: Recursos foi aberto ou salvo;
    - `salon_calendar`: a dona tem Google ou link do iPhone;
    - `whatsapp`: conectado.
  - Dispensar grava `team_setup_dismissed_at`.
- [ ] **Step 2:** implementar seguindo a prancha (tela 7): cartão no Painel com a barra "N de 7", em que cada passo abre a folha ou tela certa, e a resposta "com equipe" no primeiro acesso.
- [ ] **Step 3:** rodar os testes, o typecheck e o build, e commitar com a mensagem `Equipe: passo a passo de configuração para o salão Empresa`.
