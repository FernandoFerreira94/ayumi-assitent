# Segmento 2B (fechamento e pagamento da equipe) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A dona fecha o período da equipe (semanal, a cada 2 semanas, quinzenal ou mensal), confere e ajusta, registra o pagamento de cada profissional com comprovante opcional, e a profissional recebe aviso, relatório e recibo.

**Architecture:** Módulo novo `src/features/payroll/` com regras puras (`period.ts`, `compute.ts`), dados (`queries.ts`, `actions.ts`) e `ui/`. O fechamento grava um **retrato** (snapshot) imutável em `payroll_lines`; correções posteriores viram `payroll_adjustments` do próximo período. Reaproveita `team/commission.commissionsInRange`, `team/terms` e a Gestão do 2A (`features/management/`).

**Tech Stack:** Next.js 16, React 19, Drizzle + Postgres (RLS + FORCE), pg-boss (worker), Vitest, Playwright.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-04-gestao-fechamento-design.md` §9 (e §3, §10). Prancha aprovada (06/12): `Projetos\bubbly-auditoria\prancha-fechamento-2b.html` (cópia `/mnt/project-files/gestao-empresa/seg2/prancha-fechamento-2b.html`), celular seções 1–3, desktop seção 4.

## Global Constraints
- Base: `origin/claude/empresa` (5a02764 ou mais novo). Worktree nova `Projetos\ayumi-seg2b`, branch `claude/empresa-seg2b`, PR **rascunho** para `claude/empresa`. Nunca `main`.
- **Nunca** `.env.local` (produção). Postgres de teste: docker `bubbly-e2e-pg`, `DATABASE_URL=postgres://postgres:postgres@localhost:55440/assist_test`; testes de banco nos bancos `_test` do projeto (migration nova testada em banco descartável `assist_mig0100_test`, padrão de `tests/db/migration-0080.test.ts`).
- Migrations: **0100** (única, só aditiva, idempotente com `if not exists`). Não usar 0088–0099 (main e outras threads).
- Sem dependência nova. Redução de imagem no navegador com `<canvas>` (`toBlob("image/jpeg", 0.8)`, lado maior 1600 px). Recibo = página de impressão (`window.print()`).
- Dinheiro só para a dona (`payroll.manage`) e para a própria profissional (`payroll.own`). Gerente não vê fechamentos nem "Como recebe". Servidor nunca aceita `professionalId` do cliente para a profissional (usar `ownAgendaId(me)`).
- Fuso America/Sao_Paulo; datas de período são `date` (YYYY-MM-DD, fim **inclusivo** no banco e nos rótulos; intervalos para consulta `[início 00:00, fim+1 00:00)` via `lib/dates.dayRange`).
- Comissão desligada (`tenant_features.commission_enabled=false`) = sem barra de fechamento, sem linha "Fechamento da equipe" em Recursos, sem Fechamentos em Meus números (spec §7.2).
- Textos neutros; toasts Sonner no topo; folhas (`AdaptiveSheet`), nunca página para ação; fonte ≥ 16px em campos; um número grande por tela.
- LGPD: `payout_details` (chave Pix/conta) sai em "Baixar meus dados" da dona e é apagado junto com a profissional/conta; comprovante sai junto com o salão.
- Ler antes: `AGENTS.md` → `docs/modulos/README.md` → `gestao.md`, `equipe.md`, `financeiro.md`, `lembretes.md` (#311), `perfil-ajustes.md`. Atualizar as fichas no fim (nova `docs/modulos/fechamento.md`).

## Review Focus
1. **Fechar duas vezes o mesmo período** (duplo toque, duas abas): uma só linha em `payroll_closings`; a segunda resposta é `ALREADY_CLOSED` → teste de banco Task 4 com dois `closePeriod` em paralelo.
2. **Atendimento editado depois do fechamento**: o fechamento antigo não muda; a diferença aparece uma única vez como ajuste "Correção de <período>" no próximo → teste Task 4 (fechar, mudar pagamento de um atendimento antigo, fechar o seguinte duas vezes em preview: um ajuste só).
3. **Profissional ou gerente tentando ler o fechamento/recibo/comprovante de outra** (id adivinhado na URL): 404 sem vazar existência → teste Task 5 (rota do comprovante e do recibo) e Task 4 (queries).
4. **Troca de periodicidade com período aberto** (mensal → quinzenal em 20/12): períodos já fechados ficam; o próximo período começa no dia seguinte ao último fechado e segue a regra nova, sem buraco nem sobreposição → teste unit Task 2 (`nextOpenPeriod`).
5. **Comprovante grande ou formato errado** (HEIC, PDF, 12 MB): o navegador reduz/converte; o servidor recusa > 2 MB ou tipo fora de jpeg/png/webp com mensagem clara, e o pagamento pode ser salvo sem comprovante → teste Task 5.

---

### Task 1: Migration 0100 e permissões

**Files:**
- Create: `src/db/migrations/0100_payroll.sql`, `tests/db/migration-0100.test.ts`
- Modify: `src/db/schema.ts` (tabelas e colunas abaixo), `src/features/team/permissions.ts` (ações `payroll.manage`, `payroll.own`), `tests/unit/permissions.test.ts`

**Interfaces:**
- Produces (schema Drizzle):
  - `tenant_features.payroll_period text not null default 'monthly' check in ('weekly','biweekly','semimonthly','monthly')`, `tenant_features.payroll_anchor date null`.
  - `professionals.payout_method text null check in ('pix','cash','transfer','other')`, `professionals.payout_details text null check (char_length <= 200)`.
  - `payroll_closings(id uuid pk, tenant_id, period_start date, period_end date, closed_at timestamptz, closed_by text /*user id*/, status text check in ('open','settled') default 'open')`, `unique(tenant_id, period_start)`.
  - `payroll_lines(id, tenant_id, closing_id → payroll_closings on delete cascade, professional_id → professionals, bond text, appointments int, received_cents int, share_cents int, rent_cents int, salary_cents int null, adjust_cents int, total_cents int, direction text check in ('pay','receive'), detail jsonb, status text check in ('due','paid') default 'due', paid_at timestamptz null, paid_by text null, paid_method text null, note text null check(char_length<=200))`, `unique(closing_id, professional_id)`.
  - `payroll_adjustments(id, tenant_id, professional_id, closing_id uuid null → payroll_closings, amount_cents int not null check <> 0, reason text not null check(char_length between 1 and 80), source text check in ('manual','correction'), origin_closing_id uuid null, created_by text, created_at)`, `unique(origin_closing_id, professional_id, closing_id)` para `source='correction'` (índice parcial).
  - `payroll_receipts(id, tenant_id, line_id → payroll_lines on delete cascade, mime text check in ('image/jpeg','image/png','image/webp'), bytes bytea, size int check (size <= 2097152), created_at)`.
  - Todas as tabelas novas: RLS `tenant_isolation` + `FORCE ROW LEVEL SECURITY`, grants para `app_user` iguais a `deposit_proofs` (0087).
  - `can("owner","payroll.manage") === true`; `admin` e `professional` false. `payroll.own`: profissional só com alvo = a própria (`ownProfessionalId === targetProfessionalId`); owner true.

- [ ] **Step 1:** Testes que falham: `migration-0100.test.ts` (aplica 0001→0100 num banco descartável; colunas e checks existem; RLS: com `app.tenant_id` de outro salão, `select` em cada tabela nova volta 0 linhas; `unique(tenant_id, period_start)` recusa duplicado; rodar 0100 duas vezes não falha). `permissions.test.ts` com a matriz acima.
- [ ] **Step 2:** `pnpm vitest run tests/db/migration-0100.test.ts tests/unit/permissions.test.ts` → FAIL.
- [ ] **Step 3:** Escrever a migration e o schema.
- [ ] **Step 4:** → PASS; `pnpm db:migrate` no `assist_test` sem erro.
- [ ] **Step 5:** Commit `feat(fechamento): migration 0100 e permissões`. Neste commit, copiar também o plano para `docs/superpowers/arquivo/plans/2026-12-06-seg2b-fechamento.md`.

### Task 2: Regras puras de período e aluguel

**Files:**
- Create: `src/features/payroll/period.ts`, `src/features/payroll/rent.ts`
- Test: `tests/unit/payroll-period.test.ts`, `tests/unit/payroll-rent.test.ts`

**Interfaces:**
- Produces:
  - `type PayrollPeriodKind = "weekly" | "biweekly" | "semimonthly" | "monthly"`; `type Period = { start: string; end: string }` (datas, fim inclusivo).
  - `periodContaining(date: string, kind: PayrollPeriodKind, anchor: string | null): Period` — weekly: segunda a domingo; biweekly: blocos de 14 dias a partir de `anchor` (segunda; `null` = a segunda da semana de `date`), também para trás; semimonthly: 1–15 e 16–último; monthly: 1–último.
  - `nextOpenPeriod(lastClosedEnd: string | null, today: string, kind, anchor): Period` — sem fechamento anterior = `periodContaining(today)`; com anterior = começa em `lastClosedEnd + 1` e termina no fim de `periodContaining(lastClosedEnd + 1)` (após troca de regra, o primeiro período pode ser mais curto; nunca sobrepõe nem deixa buraco).
  - `isClosable(p: Period, today: string): boolean` — `today > p.end` (a barra "Fechar" aparece); fechar antes é permitido pela ação com `early: true`.
  - `periodLabel(p: Period, today: string): string` — "1 a 15 dez"; meses diferentes "24 nov a 7 dez"; ano quando fora do ano de `today` (reaproveitar o estilo de `management/period.rangeLabel`, mas com mês abreviado).
  - `rentForClosing(terms: Terms, p: Period, workedDays: string[]): number` — aluguel **mensal**: valor cheio para cada mês cujo **último dia** está em `p` e com ≥ 1 dia trabalhado naquele mês (os `workedDays` vêm do mês inteiro); **semanal**: valor cheio para cada semana (segunda–domingo) cujo **domingo** está em `p` e com ≥ 1 dia trabalhado na semana; **diário**: valor x dias trabalhados dentro de `p`. Não-aluguel = 0.

- [ ] **Step 1:** Testes que falham (valores exatos):
  - weekly de `2026-12-10` (qui) → `{2026-12-07, 2026-12-13}`.
  - biweekly anchor `2026-12-01`: `2026-12-16` → `{2026-12-15, 2026-12-28}`; `2026-11-20` → `{2026-11-17, 2026-11-30}`.
  - semimonthly `2026-12-15` → `{12-01, 12-15}`; `2026-02-20` → `{02-16, 02-28}`; `2028-02-20` → fim `02-29`.
  - monthly `2026-12-31` → `{12-01, 12-31}`.
  - `nextOpenPeriod("2026-12-15","2026-12-20","monthly",null)` → `{2026-12-16, 2026-12-31}`; `nextOpenPeriod(null,"2026-12-20","semimonthly",null)` → `{12-16, 12-31}`.
  - `isClosable({start:"2026-12-01",end:"2026-12-15"}, "2026-12-15") === false`, `"2026-12-16"` → true.
  - `periodLabel({2026-12-01, 2026-12-15}, "2026-12-16") === "1 a 15 dez"`; `{2026-11-24, 2026-12-07}` → `"24 nov a 7 dez"`; `{2025-12-16, 2025-12-31}` com today 2026 → `"16 a 31 dez 2025"`.
  - rent mensal R$ 900, worked `["2026-12-03"]`: período `{12-01,12-15}` → 0; `{12-16,12-31}` → 90000; worked `[]` → 0. Semanal R$ 200 worked `["2026-12-09"]`, período `{12-01,12-15}` (contém domingo 13/12) → 20000. Diário R$ 50, worked `["2026-12-02","2026-12-02","2026-12-20"]`, período `{12-01,12-15}` → 5000.
- [ ] **Step 2:** → FAIL. **Step 3:** implementar (funções puras, sem `Date` local; aritmética de datas com `lib/dates.addDays`). **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(fechamento): períodos e aluguel por fechamento`.

### Task 3: Configuração: período em Recursos e "Como recebe"

**Files:**
- Modify: `src/features/salon/features.ts` (`Features.payrollPeriod`, `payrollAnchor`), `src/features/salon/FeaturesPanel.tsx` (linha "Fechamento da equipe" + folha com as 4 opções, só com comissão ligada), `src/features/salon/actions.ts` (ou onde está `setFeatures` como action) `setPayrollPeriod(kind, anchor?)` exige `payroll.manage`.
- Modify: `src/features/team/ProfessionalSheet.tsx` (seção "Como recebe": segmento Pix/Dinheiro/Transf./Outro + campo; texto "Só você e <nome> veem esse dado."), `src/features/team/actions.ts` `savePayout(professionalId, { method, details })` (`payroll.manage`), `src/features/team/core.ts` (`listPayouts(tx)`), página `/equipe` passa `payout` só para a dona; coluna "Como recebe" na tabela desktop da Equipe (só dona).
- Modify: exportação de dados da dona (`perfil` > Baixar meus dados) inclui `payout_method/payout_details`; exclusão de profissional/conta apaga (já cascata pela linha; conferir anonimização).
- Test: `tests/db/payroll-config.test.ts`, `tests/unit/payout.test.ts`

**Interfaces:**
- Produces: `validatePayout({ method, details }): ActionResult<Payout>` — `pix` exige `details` 1–140 chars; `transfer` exige `details`; `cash` ignora `details` (grava null); `other` exige `details`. `type Payout = { method: "pix"|"cash"|"transfer"|"other"; details: string | null }`.

- [ ] **Step 1:** Testes que falham: `validatePayout` (casos acima; `details` com 201 chars → `VALIDATION` com `field: "details"`); banco: dona grava e lê; gerente e profissional recebem `FORBIDDEN`; `setPayrollPeriod("biweekly")` sem anchor grava a segunda da semana atual; com comissão desligada a ação ainda grava (a tela é que esconde).
- [ ] **Step 2:** → FAIL. **Step 3:** implementar (prancha tela 2b/2c e Recursos 2c). **Step 4:** → PASS + `pnpm tsc --noEmit`.
- [ ] **Step 5:** Commit `feat(fechamento): período em Recursos e Como recebe`.

### Task 4: Calcular, ajustar e fechar o período

**Files:**
- Create: `src/features/payroll/compute.ts` (puro), `src/features/payroll/queries.ts`, `src/features/payroll/actions.ts`
- Test: `tests/unit/payroll-compute.test.ts`, `tests/db/payroll-close.test.ts`

**Interfaces:**
- Consumes: Task 2 (`Period`, `nextOpenPeriod`, `rentForClosing`); `commissionsInRange(tx, [from,to], undefined, ownerProfessionalId)`; `ownerProfessionalOf`; `listTerms(tx)`.
- Produces:
  - `type DraftLine = { professionalId; name; bond; appointments; receivedCents; shareCents; rentCents; salaryCents: number|null; adjustments: { id: string|null; amountCents: number; reason: string; source: "manual"|"correction" }[]; adjustCents; totalCents; direction: "pay"|"receive"; detail: { services: { name: string; count: number }[]; days: { date: string; count: number }[] } }`
  - `lineTotal({ bond, shareCents, rentCents, adjustCents }): { totalCents: number; direction: "pay"|"receive" }` — funcionária/parceira: `share + adjust` (pay se ≥ 0); aluguel: `rent − adjust` a receber (direction `receive`); total sempre ≥ 0 com a direção certa (se o ajuste inverter, inverte a direção).
  - `previewClosing(tenantId, me): Promise<{ period: Period; lines: DraftLine[]; totalPayCents: number; closable: boolean } | null>` — `null` se comissão desligada. Linhas zeradas (sem atendimento, sem aluguel, sem ajuste) ficam fora. Correções: recalcula `share/rent` dos fechamentos dos últimos 90 dias com a mesma função e cria (em memória no preview; gravadas no close) ajustes `correction` pela diferença ≠ 0, motivo `Correção de <periodLabel>`.
  - `addAdjustment(professionalId, amountCents, reason)`, `removeAdjustment(id)` (só manuais ainda sem fechamento) — `payroll.manage`.
  - `closePeriod({ early?: boolean })` — `payroll.manage`; numa transação: recalcula (não confia no cliente), insere `payroll_closings` (conflito no `unique` → `ALREADY_CLOSED`), insere `payroll_lines`, grava correções e liga os ajustes pendentes ao fechamento; `early=false` e período não terminado → `NOT_YET`. Depois do commit, dispara os avisos da Task 6.
  - `listClosings(tx, scope: { professionalId?: string }, limit = 12)` e `getClosing(tx, id, scope)` (escopo profissional devolve só a linha dela; outra profissional/gerente = `null`).

- [ ] **Step 1:** Testes que falham:
  - unit `lineTotal`: parceira share 142400 adjust 0 → `{142400,"pay"}`; funcionária share 171700 adjust −10000 → `{161700,"pay"}`; aluguel rent 90000 adjust 0 → `{90000,"receive"}`; funcionária share 5000 adjust −8000 → `{3000,"receive"}`.
  - banco (dona, Bia parceira 40%, Carla funcionária 35% com vale −R$100, Lu aluguel mensal R$900, quinzenal): preview de 1–15 dez = Bia 1424,00 pay, Carla 1617,00 pay, Lu fora (aluguel só no fim do mês); `closePeriod` grava 2 linhas e status `open`; segundo `closePeriod` → `ALREADY_CLOSED`; dois em paralelo (`Promise.all`) → um ok e um `ALREADY_CLOSED`; preview de 16–31 dez inclui Lu com 900,00 receive.
  - correção: depois de fechar 1–15, mudar o pagamento de um atendimento da Bia de 1–15 (+R$100 recebido) → preview de 16–31 traz ajuste `correction` de +R$40 "Correção de 1 a 15 dez" uma vez; fechar 16–31 e pedir preview de novo não repete.
  - gerente e profissional: `previewClosing`/`closePeriod` → `FORBIDDEN`; `getClosing` com escopo da Bia não traz a linha da Carla; outro salão = `null` (RLS).
- [ ] **Step 2:** → FAIL. **Step 3:** implementar. **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(fechamento): calcular, ajustar e fechar período`.

### Task 5: Marcar pago, comprovante, desfazer e retenção

**Files:**
- Create: `src/features/payroll/receipt-image.ts` (cliente: `shrinkImage(file: File): Promise<Blob>`), `src/app/api/payroll/receipts/[id]/route.ts` (GET, serve a imagem), `tests/db/payroll-pay.test.ts`, `tests/unit/payroll-receipt-image.test.ts`
- Modify: `src/features/payroll/actions.ts` (`markPaid`, `undoPaid`), `src/features/retention/run.ts` (comprovantes > 5 anos: `delete from payroll_receipts where created_at < now() - 5 years`; a linha do pagamento fica)

**Interfaces:**
- Produces:
  - `markPaid(lineId, form: FormData)` — campos `method` (pix|cash|transfer|other), `date` (YYYY-MM-DD, ≤ hoje, ≥ `period_end` − 31 dias), `note` (≤ 200), `receipt` (File opcional). `payroll.manage`. Recusa linha já paga (`ALREADY_PAID`). Arquivo: `mime` ∈ jpeg/png/webp e `size ≤ 2 MiB`, senão `RECEIPT_INVALID` (mensagem: "Não deu para usar esse arquivo. Envie uma foto ou print de até 2 MB.") sem salvar nada; o cliente pode reenviar sem o arquivo. Quando todas as linhas do fechamento ficam `paid`, `status = 'settled'`.
  - `undoPaid(lineId, reason)` — só no mesmo dia (fuso do salão) de `paid_at`; apaga o comprovante; volta a `due`; `settled` volta a `open`. Depois do dia: `UNDO_EXPIRED`.
  - Rota GET `/api/payroll/receipts/<receiptId>`: `requireTenant`; dona vê qualquer do salão; profissional só os da linha dela; resto = 404. `Cache-Control: private, no-store`.
  - `shrinkImage`: lado maior ≤ 1600 px, JPEG qualidade 0.8; se o navegador não decodificar (ex.: HEIC no desktop), devolve o próprio arquivo para o servidor decidir.

- [ ] **Step 1:** Testes que falham: pagar com e sem comprovante; arquivo de 3 MB → `RECEIPT_INVALID` e linha continua `due`; `application/pdf` → `RECEIPT_INVALID`; pagar de novo → `ALREADY_PAID`; as duas linhas pagas → closing `settled`; `undoPaid` no mesmo dia volta a `due` e `open`; no dia seguinte → `UNDO_EXPIRED`; rota: Bia lê o próprio (200), Carla lê o da Bia (404), gerente (404), outro salão (404); retenção apaga comprovante de 5 anos e 1 dia e mantém o de 4 anos. Unit `shrinkImage` com canvas mockado (jsdom): 4000x3000 → 1600x1200.
- [ ] **Step 2:** → FAIL. **Step 3:** implementar. **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(fechamento): marcar pago com comprovante, desfazer e retenção de 5 anos`.

### Task 6: Avisos à profissional

**Files:**
- Create: `src/features/payroll/notify.ts`, `tests/db/payroll-notify.test.ts`
- Modify: `src/features/payroll/actions.ts` (chamar depois do commit de `closePeriod` e `markPaid`)

**Interfaces:**
- Consumes: `sendToAll(tx, port, payload, only)` (`push/core.ts`), `membersOf(tenantId)` (login ligado por `professional_id`), port de push padrão do app (ver como `deposit-proofs`/`payments/notify` montam o port).
- Produces: `notifyClosed(tenantId, closingId)` → para cada linha com login ligado: título "Seu fechamento está pronto", corpo `"<periodLabel>: R$ 1.424"` (receive: `"<periodLabel>: aluguel R$ 900"`), url `/meus-numeros?fechamento=<closingId>`. `notifyPaid(tenantId, lineId)` → "Pagamento registrado", `"R$ 1.424 via Pix"` (método por extenso: Pix, dinheiro, transferência, outro). Sem login = não envia, sem erro. Nunca envia para a dona nem para a gerente. Falha de push não desfaz o fechamento (log com `errCode`, sem dado pessoal).

- [ ] **Step 1:** Testes que falham com port falso: destinatários = só o login da Bia e da Carla; Lu sem login não quebra; textos exatos acima; port que lança erro → fechamento continua gravado.
- [ ] **Step 2–4:** FAIL → implementar → PASS.
- [ ] **Step 5:** Commit `feat(fechamento): avisos de fechamento e pagamento`.

### Task 7: Telas da dona (Gestão)

**Files:**
- Create: `src/features/payroll/ui/CloseBar.tsx`, `ui/CloseSheet.tsx` (conferir, ajustes, fechar; desktop = painel à direita via `AdaptiveSheet`), `ui/AdjustmentSheet.tsx`, `ui/ClosingCard.tsx` (fechamento atual com situação por profissional; desktop = tabela Profissional/Total/Como recebe/Situação/ação), `ui/PaySheet.tsx` (forma, data, comprovante com `shrinkImage`, observação; "Desfazer" no mesmo dia), `ui/PastClosings.tsx`.
- Modify: `src/features/management/period.ts` + `src/app/(app)/gestao/page.tsx`: com comissão ligada, `?p=atual` = `nextOpenPeriod` (o período de fechamento em curso) e `anterior` = o último fechado; rótulos de `periodLabel`. Comissão desligada = como no 2A (mês).
- Modify: `src/features/management/ui/ManagementView.tsx` (encaixar `CloseBar` no topo, `ClosingCard` e `PastClosings` abaixo de "Por profissional"; tudo só para a dona).
- Test: `tests/unit/payroll-ui.test.tsx`

- [ ] **Step 1:** Testes que falham (Testing Library, dados fixos): barra "Fechar 1 a 15 dez" com "O período terminou ontem" quando `closable`; sem barra quando não; folha mostra as linhas, "Salário R$ 1.800 (fora do sistema)" na funcionária, "Aluguel cobrado no fim do mês" na Lu com R$ 0, total "R$ 3.041"; "Fechar período" chama a ação e mostra toast "Período fechado"; `ALREADY_CLOSED` mostra toast de erro e recarrega; `ClosingCard` com "2 a pagar"/"Pago"/"Marcar pago"; `PaySheet` pré-seleciona o método da profissional; gerente: nada disso renderiza.
- [ ] **Step 2–4:** FAIL → implementar seguindo a prancha (celular 1a–1c, 2a; desktop 4a–4b) → PASS; `pnpm lint`.
- [ ] **Step 5:** Commit `feat(fechamento): fechar e pagar na Gestão`.

### Task 8: Telas da profissional e recibo

**Files:**
- Create: `src/features/payroll/ui/MyClosings.tsx` (lista; desktop = tabela), `ui/MyClosingSheet.tsx` (relatório do período: "Você recebeu", recebido dos clientes, sua parte, ajustes, serviços, atendimentos por dia, "Ver comprovante", "Recibo (PDF)"), `src/app/(app)/fechamentos/[id]/recibo/[professionalId]/page.tsx` (impressão; dona vê qualquer linha; profissional só a dela; resto 404; layout da prancha seção 3: nome do estabelecimento e documento se houver, profissional, período, vínculo, recebido, parte, ajustes, total, forma e data, assinatura, "Gerado pelo Bubbly em …").
- Modify: `src/features/management/ui/MyNumbersView.tsx` e `load.ts` (`loadMyNumbers` traz `closings` e `payout` da própria; `?fechamento=<id>` abre a folha); "Como recebo" com "Para mudar, fale com a dona do estabelecimento."; pendências do 2A: variação de faltas sobre o período anterior e aviso "Mostrando os primeiros 600" em "Ver atendimentos" quando cortar.
- Test: `tests/unit/my-closings.test.tsx`, `tests/db/payroll-receipt-page.test.ts`

- [ ] **Step 1:** Testes que falham: lista com "Recebido" (verde) ou "A receber" (âmbar) por linha; folha com os valores e botões; recibo: Bia abre o dela (200 e "Recibo de pagamento"), Carla abre o da Bia (404), gerente (404); `?fechamento=` abre a folha certa; comissão desligada = sem seção Fechamentos.
- [ ] **Step 2–4:** FAIL → implementar (prancha 3a–3c, desktop 4c) → PASS.
- [ ] **Step 5:** Commit `feat(fechamento): fechamentos e recibo da profissional`.

### Task 9: e2e, fichas e PR

**Files:**
- Create: `tests/e2e/fechamento.spec.ts`, `docs/modulos/fechamento.md`
- Modify: `docs/modulos/README.md`, `gestao.md`, `equipe.md`, `perfil-ajustes.md`

- [ ] **Step 1:** e2e (`--project=iphone-15`, padrão `equipe.spec.ts` com `nomeUnico`): dona liga comissão, escolhe "Quinzenal", define "Como recebe" Pix da profissional, cria atendimento concluído num período passado (ou usa `early`), fecha, marca pago com uma imagem pequena de fixture; a profissional (login do convite) vê "Recebido" em Meus números e abre o recibo; a gerente não vê barra nem fechamentos.
- [ ] **Step 2:** `pnpm exec playwright test tests/e2e/fechamento.spec.ts tests/e2e/gestao.spec.ts tests/e2e/equipe.spec.ts --project=iphone-15 --trace off` → PASS; suíte unit + db do 2B completa uma vez.
- [ ] **Step 3:** Fichas atualizadas. Prints (iphone-15 e desktop 1440) das telas da prancha em `Projetos\bubbly-auditoria\seg2b-prints\`.
- [ ] **Step 4:** Commit `docs(fechamento): fichas do segmento 2B`, push `claude/empresa-seg2b`, PR **rascunho** para `claude/empresa` com resumo, testes, desvios e perguntas.
