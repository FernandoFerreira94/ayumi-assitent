# Contagem de mensagens do /admin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O /admin passa a contar só as mensagens que o sistema enviou (sem as digitadas no celular e sem falhas), por mês do calendário, e o eco do webhook deixa de roubar o tipo das mensagens do sistema.

**Architecture:** `recordMessage` vira upsert que assume a linha `phone` do mesmo `external_id`. As consultas de `usage.ts` e `platform.ts` trocam a janela de 30 dias pelo mês de São Paulo e separam sistema x celular. A UI atual (UsageTable, /admin/uso, /admin) só troca rótulos e campos; o redesenho vem depois.

**Tech Stack:** Next.js, Drizzle (pg), Postgres, Vitest (unit e `tests/db` com Postgres de teste).

**Spec:** `docs/superpowers/arquivo/specs/2026-12-04-admin-contagem-mensagens-design.md`

## Global Constraints

- Testes de banco só em Postgres de TESTE (`tests/db-guard.ts`). Nunca `.env.local` (é produção).
- Sem migration neste PR.
- Mês = `date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'` (igual a `platform.ts`).
- Mensagem do sistema: `direction = 'out' and kind <> 'phone' and coalesce(delivery, '') <> 'failed'`.
- Textos neutros, pt-BR, fonte >= 16px nos números.
- Admin só mostra contagens: nenhum dado de cliente final.

## Review Focus

- Eco chega DEPOIS do registro do sistema: continua `kind` do sistema e o eco devolve "duplicate" (não pode virar phone).
- Eco chega ANTES e já recebeu tique "delivered": o upsert não pode voltar `delivery` para "pending".
- Dona escreve do celular uma mensagem sem par no sistema: continua `phone` e fora da conta.
- Mensagem do sistema que falhou (`delivery = 'failed'`): fora da conta do sistema.
- Agendamento criado no mês para daqui a 2 meses: conta; criado mês passado para hoje: não conta.

---

### Task 1: `recordMessage` assume a linha do eco

**Files:**
- Modify: `src/features/messaging/store.ts` (função `recordMessage`)
- Test: `tests/db/message-echo.test.ts` (novo)

**Interfaces:**
- Produces: `recordMessage(tx, tenantId, m): Promise<string | null>` mesma assinatura; agora devolve o id também quando assumiu uma linha `phone`.

- [ ] **Step 1: Write the failing test** (`tests/db/message-echo.test.ts`, setup igual a `tests/db/message-delivery.test.ts`: tenant com `whatsapp_instance`, cliente com telefone, agendamento)

```ts
it("eco gravado antes vira a mensagem do sistema", async () => {
  // 1) eco: handleInbound(fromMe, externalId "e1", texto "Lembrete X") grava kind 'phone'
  // 2) sistema: recordMessage(tx, T, { clientId: C, appointmentId: A, direction: "out", kind: "reminder", body: "Lembrete X", externalId: "e1" })
  const rows = await admin`select kind, appointment_id, delivery from messages where external_id = 'e1'`;
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ kind: "reminder", appointment_id: A, delivery: "pending" });
});
it("eco com tique já recebido mantém o tique", async () => {
  // eco 'e2' + applyDeliveries(DELIVERY_ACK de 'e2') antes do recordMessage do sistema
  expect((await admin`select kind, delivery from messages where external_id = 'e2'`)[0]).toMatchObject({ kind: "auto_reply", delivery: "delivered" });
});
it("eco depois do sistema continua do sistema", async () => {
  // recordMessage sistema 'e3' (kind reminder) e depois handleInbound fromMe 'e3'
  expect(await handleInbound(/* fromMe e3 */)).toMatchObject({ handled: false, reason: "duplicate" });
  expect((await admin`select kind from messages where external_id = 'e3'`)[0].kind).toBe("reminder");
});
it("mensagem manual ou do sistema repetida não é sobrescrita", async () => {
  // recordMessage 'e4' kind manual, depois recordMessage 'e4' kind reminder → segundo devolve null, kind continua 'manual'
});
```

Copie o formato exato de `handleInbound` e `deps` de `tests/db/whatsapp-inbound.test.ts` (linhas ~90-110, `fromMe: true`).

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm vitest run tests/db/message-echo.test.ts`
Expected: FAIL no 1º e 2º teste (kind continua 'phone').

- [ ] **Step 3: Implement** em `store.ts`: trocar `onConflictDoNothing` por `onConflictDoUpdate({ target: [messages.tenantId, messages.externalId], set: { kind: sql\`excluded.kind\`, appointmentId: sql\`excluded.appointment_id\`, intent: sql\`excluded.intent\`, delivery: sql\`coalesce(${messages.delivery}, excluded.delivery)\` }, setWhere: sql\`${messages.kind} = 'phone' and excluded.kind <> 'phone'\` })`. Só para `direction = 'out'` do sistema; o caminho `phone` e `in` continua com o comportamento atual (ambos devolvem null no conflito, porque o `setWhere` não casa).

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm vitest run tests/db/message-echo.test.ts tests/db/whatsapp-inbound.test.ts tests/db/message-delivery.test.ts`
Expected: PASS

- [ ] **Step 5: Commit** `fix(mensagens): eco do WhatsApp não rouba o tipo da mensagem do sistema`

### Task 2: Consultas do admin contam só o sistema, por mês

**Files:**
- Modify: `src/features/admin/usage-rules.ts`, `src/features/admin/usage.ts`, `src/features/admin/platform.ts`, `src/features/admin/platform-rules.ts`
- Test: `tests/unit/admin-usage.test.ts`, `tests/unit/admin-platform.test.ts`, `tests/db/admin-guard.test.ts` (teste "uso: conta agendamentos...")

**Interfaces:**
- Produces (`UsageRow`): troca `appts30, msgsOut30, msgsIn30` por `apptsMonth: number` (criados no mês, sem cancelados), `systemMsgsMonth: number`, `phoneMsgsMonth: number`, `failedMsgsMonth: number`, `msgsInMonth: number`.
- Produces (`UsageSummary`): `{ salons, active7, whatsapp, apptsMonth, systemMsgsMonth, phoneMsgsMonth, msgsPerActive }` (`msgsPerActive` = média de `systemMsgsMonth` dos ativos em 7 dias).
- Produces (`PlatformTotals`): `msgsOutMonth` passa a ser só do sistema; novo `msgsPhoneMonth: number`.

- [ ] **Step 1: Write the failing tests**
  - `admin-guard.test.ts`: no teste de uso, inserir também `(out,'phone','p')`, `(out,'reminder','f')` com `delivery='failed'`, um agendamento `created_at = now()` com `starts_at` daqui a 40 dias e um com `created_at` no mês passado. Esperar `toMatchObject({ apptsMonth: 2, systemMsgsMonth: 2, phoneMsgsMonth: 1, failedMsgsMonth: 1, msgsInMonth: 1 })` (ajuste o 2 conforme os agendamentos já existentes no teste: o `done` de 2 dias atrás foi criado agora, então conta).
  - `admin-usage.test.ts`: renomear campos; esperar `{ salons: 4, active7: 2, whatsapp: 1, apptsMonth: 10, systemMsgsMonth: 1149, phoneMsgsMonth: 0, msgsPerActive: 75 }`.
- [ ] **Step 2: Run** `pnpm vitest run tests/unit/admin-usage.test.ts tests/unit/admin-platform.test.ts tests/db/admin-guard.test.ts` → FAIL.
- [ ] **Step 3: Implement** as consultas com o CTE de mês de `platform.ts` e o filtro de sistema das Global Constraints; `platform.ts` `msgs_out` com o mesmo filtro e `msgs_phone` novo.
- [ ] **Step 4: Run** o mesmo comando → PASS.
- [ ] **Step 5: Commit** `fix(admin): contar só mensagens do sistema, por mês`

### Task 3: Rótulos da UI atual

**Files:**
- Modify: `src/features/admin/ui/UsageTable.tsx`, `src/app/admin/uso/page.tsx`, `src/app/admin/page.tsx`, `src/features/admin/ui/SalonLists.tsx`

- [ ] **Step 1:** UsageTable (lista e tabela): "agendamentos" (do mês), "msgs do sistema" no lugar de "enviadas", e "{n} pelo celular" em `text-muted` só quando > 0. Tabela: colunas "Agendamentos (mês)", "Sistema (mês)", "Pelo celular", "Recebidas (mês)"; caption "Uso por estabelecimento neste mês".
- [ ] **Step 2:** /admin/uso: KPIs "Agendamentos · criados no mês, sem cancelados", "Mensagens do sistema · no mês · {phone} pelo celular fora da conta", "Por estabelecimento ativo · mensagens do sistema no mês". /admin: KPI "Mensagens" com nota "do sistema no mês · {in} recebidas".
- [ ] **Step 3: Run** `pnpm typecheck && pnpm lint && pnpm vitest run tests/unit` → PASS.
- [ ] **Step 4: Commit** `fix(admin): rótulos de mensagens do sistema e do celular`

### Task 4: Ficha do módulo e PR

- [ ] Atualizar `docs/modulos/admin.md` (regra da contagem e do eco).
- [ ] `pnpm vitest run` completo uma vez, `pnpm typecheck`, `pnpm lint`.
- [ ] Commit `docs(admin): regra de contagem de mensagens`, push, PR em rascunho → pronto, merge (autorizado), apagar branch.
