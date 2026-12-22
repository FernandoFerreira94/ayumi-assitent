# Empresa: Vagas por profissional + Recepção — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (um único Sonnet executa; SEM segundo revisor, ordem do usuário 13/12). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Vagas certas por profissional (Geral + isolada) com visual leve, e o papel Recepção com "Meu caixa".

**Architecture:** Cálculo puro por profissional em `features/hours` (reaproveita `freeSlots`), página `/vagas` reescrita com filtro do cookie `agenda_p`; papel `reception` entra em `permissions.ts`/`access.ts`/`nav-items.ts`; migration 0139 libera o papel e grava quem registrou o pagamento.

**Tech Stack:** Next.js (app router, server actions), Drizzle + Postgres (RLS por salão), Vitest, Playwright, Tailwind v4.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-13-vagas-recepcao-design.md` + prancha `Projetos\bubbly-auditoria\prancha-vagas-recepcao.html`.

## Global Constraints
- Base `claude/empresa`; worktree `Projetos\ayumi-vagas-recepcao`, branch `claude/empresa-vagas-recepcao`, PR rascunho → `claude/empresa`. NUNCA main.
- PRÉ-REQUISITO: `claude/empresa` já contém a junção da main (tem `src/features/hours/free.ts` e `src/features/waitlist/`). Se não tiver, PARE e avise o coordenador.
- Migration = `0139_reception_role.sql` (número reservado). Só aplicar com liberação (`.claude\liberar-migrations` criado pelo usuário). Nunca tocar `.env.local` (produção); só bancos `_test`.
- Individual (1 profissional ativa): vagas idênticas às de hoje.
- Cor da Recepção `#0f8b8d` (fundo `#e0f4f4`, texto `#0b6b6d`). Textos neutros pt-BR, fonte ≥16px em campos, alvos ≥44px.
- Ao fim: `graphify update .`, atualizar `docs/modulos/vagas.md` e a ficha de equipe.

## Review Focus
1. Profissional sem expediente salvo usa `DEFAULT_HOURS` (seg–sáb 9–18): Geral não pode sumir com ela.
2. Bloqueio do salão todo (`professional_id null`) ocupa todas; bloqueio de uma ocupa só ela.
3. Profissional inativa não aparece no filtro nem nos pontinhos.
4. Cookie `agenda_p` com id de profissional removida → cai em Geral (agendaScope já trata; testar em Vagas).
5. Recepção chamando action de Financeiro/Equipe direto (sem tela) → `FORBIDDEN`.

---

### Task 1: Migration 0139 + tipos do papel

**Files:**
- Create: `src/db/migrations/0139_reception_role.sql`
- Modify: `src/db/schema.ts` (`memberships.role`, `teamInvites.role` → `"admin" | "professional" | "reception"`; `appointments.paidBy: text("paid_by")`)
- Test: `tests/db/reception-role.test.ts`

- [ ] Step 1: teste de banco: inserir membership `role='reception'` com e sem `professional_id` passa; `role='xyz'` falha; `team_invites` com `role='reception'` e `professional_id null` passa; `appointments.paid_by` aceita texto.
- [ ] Step 2: rodar `pnpm test:db tests/db/reception-role.test.ts` → FAIL (constraint).
- [ ] Step 3: SQL: `DROP/ADD CONSTRAINT memberships_role_check CHECK (role IN ('owner','admin','professional','reception'))`; mesmo para o CHECK de `team_invites.role` (manter `role <> 'professional' OR professional_id IS NOT NULL`); `ALTER TABLE appointments ADD COLUMN IF NOT EXISTS paid_by text`. Idempotente.
- [ ] Step 4: com liberação, rodar o teste → PASS. Sem liberação: commitar e marcar no PR "aguarda liberação".
- [ ] Step 5: commit `feat(empresa): migration 0139 papel recepção e paid_by`.

### Task 2: Permissões e telas da Recepção

**Files:** Modify `src/features/team/permissions.ts`, `src/features/team/access.ts`, `src/features/team/agenda-scope.ts`, `src/components/nav/nav-items.ts`; Test `tests/unit/permissions.test.ts`, `tests/unit/team-access.test.ts`, `tests/unit/agenda-scope.test.ts`

**Interfaces:**
- Produces: `ROLES = ["owner","admin","professional","reception"]`; nova action `"payment.register"`; `canOpenPath("reception", path)`; `canSeeMoney("reception") === false`, `canSeeDayMoney("reception") === false`.

- [ ] Step 1: testes:
  - `can("reception","agenda.edit",{targetProfessionalId:"x"})` true; `clients.manage` true; `payment.register` true.
  - false para `finance.salon`, `finance.own`, `team.manage`, `team.terms`, `services.manage`, `salon.settings`, `salon.features`, `payroll.manage`, `billing.manage`.
  - `can("admin","payment.register")` true; `can("professional","payment.register",{own:a,target:a})` true, alvo de outra false.
  - `canOpenPath("reception", p)` false para `/financeiro /planos /pagamentos /ajustes/pagamentos /ajustes/whatsapp /ajustes/mensagens /equipe /recursos /gestao`; true para `/vagas /calendario /agendamentos /clientes /servicos`.
  - `canOpenPath("professional","/vagas")` true (passa a abrir, só as dela).
  - `agendaScope({role:"reception",professionalId:null}, [a,b])` igual ao da gerente (choices = [a,b]).
- [ ] Step 2: rodar → FAIL.
- [ ] Step 3: implementar; `RECEPTION_ACTIONS = {agenda.edit, clients.manage, payment.register}`; `payment.register` para profissional segue a regra do alvo próprio. Tirar `/vagas` de `HIDDEN_FOR_PROFESSIONAL`. Em `updatePayment` (`appointments/actions.ts`) exigir `canAs(me,"payment.register", professionalIdDoAtendimento)` e gravar `paidBy: userId` ao marcar pago (limpar ao desmarcar).
- [ ] Step 4: `pnpm vitest run tests/unit/permissions.test.ts tests/unit/team-access.test.ts tests/unit/agenda-scope.test.ts` → PASS; `pnpm tsc --noEmit` limpo (corrigir `Role` exaustivo onde quebrar, ex. rótulos de papel).
- [ ] Step 5: commit.

### Task 3: Vagas por profissional (cálculo)

**Files:** Create `src/features/hours/team-slots.ts`; Modify `src/features/hours/free.ts`; Test `tests/unit/team-slots.test.ts`

**Interfaces:**
- Produces:
  - `type ProBusy = { id: string; day: Day; busy: { startsAt: Date; endsAt: Date }[] }`
  - `teamFreeSlots(a: { date: string; durationMin: number; notBefore?: Date; pros: ProBusy[] }): { time: string; free: string[] }[]` (pura; `free` na ordem de `pros`; só horários com ≥1 livre; ordenado por hora)
  - `loadTeamFreeSlots(tx, a: { from: string; days: number; durationMin: number; now: Date; professionalIds: string[] }): Promise<{ date: string; slots: { time: string; free: string[] }[] }[]>` (só dias com vaga)
  - `loadFreeSlots` mantém assinatura; passa a usar a profissional padrão (Individual igual a hoje).
- [ ] Step 1: testes de `teamFreeSlots`: Ana 9–12 livre e Bia com atendimento 9:00–10:00 → `09:00.free=["ana"]`, `10:00.free=["ana","bia"]`; Bia de folga (`day:null`) nunca aparece; pausa respeitada; `notBefore` corta passados; lista vazia de pros → `[]`.
- [ ] Step 2: FAIL.
- [ ] Step 3: implementar com `freeSlots` por profissional e união por hora. Loader: `listDay(tx, range, id)` por profissional e `listBlocks` filtrado por `professionalId null || = id`; `getHours(tx, id)`; busy de atendimento = `startsAt..blockedUntil`. Uma query de atendimentos/bloqueios para o período e separar em memória (evitar N queries).
- [ ] Step 4: PASS + `tests/unit/slots.test.ts` continua verde.
- [ ] Step 5: commit.

### Task 4: Página Vagas nova

**Files:** Modify `src/app/(app)/vagas/page.tsx`, `src/app/(app)/vagas/loading.tsx`, `src/features/hours/SlotButton.tsx`, `src/features/appointments/QuickBook.tsx` (`BookingPreset.professionalId?: string`, já marcada no agendar); Create `src/features/hours/DayStrip.tsx`, `src/features/hours/WhoSheet.tsx`, `src/features/hours/periods.ts`; Modify `src/features/waitlist/WaitlistCard.tsx` (variante `compact` = pílula); Test `tests/unit/periods.test.ts`, `tests/e2e/vagas.spec.ts`

**Interfaces:**
- Consumes: `loadTeamFreeSlots`, `loadAgendaScope`, `ProfessionalFilter`, `canOpenPath`.
- Produces: `groupByPeriod(times: string[]): { period: "Manhã"|"Tarde"|"Noite"; times: string[] }[]` (Manhã <12:00, Tarde <18:00, Noite resto; períodos vazios omitidos).

- [ ] Step 1: teste unit `groupByPeriod(["09:00","12:00","18:30"])` → 3 grupos de 1; e2e: com 2 profissionais, Geral mostra pontinhos e tocar horário com 2 livres abre "Quem atende?"; chip da Bia mostra só horários dela; salão de 1 profissional não mostra filtro; profissional logada vê só as dela.
- [ ] Step 2: FAIL.
- [ ] Step 3: implementar igual à prancha (seções 1 e 2): topo com título + pílula Lista de espera + botões pequenos "Lista personalizada" (ícone) e "Divulgar" (primário); linha de serviços; `ProfessionalFilter` (rótulo "Geral" no lugar de "Todos" só aqui, via prop `allLabel`); celular `DayStrip` (7 dias, conta de vagas, "folga" esmaecido, `?d=` na URL com `replace`) + grupos por período, grade de 4; `lg:` grade `repeat(7,minmax(0,1fr))` com colunas iguais e todos os dias (dia sem vaga = "folga"/"sem vagas"). Slot: hora + até 3 pontinhos (cor da profissional, `+N` acima de 3), alvo ≥44px, `aria-label` "Agendar qui 10 às 14:00, livres: Ana e Bia". `WhoSheet`: lista das livres com "N atendimentos hoje", pré-marca a de menos atendimentos, botão "Continuar agendamento" → `openNewAppointment({date,time,serviceIds,professionalId})`. Com 1 livre, direto. `ShareSheet` recebe os dias da visão atual. Profissional logada: `professionalIds=[own]`, sem filtro.
- [ ] Step 4: `pnpm vitest run tests/unit/periods.test.ts` e `pnpm playwright test tests/e2e/vagas.spec.ts --trace off` (banco descartável) → PASS. Prints celular (390) e desktop (1440) em `Projetos\bubbly-auditoria\vagas-recepcao-prints`.
- [ ] Step 5: commit.

### Task 5: Recepção na Equipe (convite, papel, "Também atende")

**Files:** Modify `src/features/team/actions.ts` (`inviteSchema`, `roleSchema`, `setMemberRole`), `src/features/team/invite.ts`/`membership.ts` (onde o papel é validado), `src/features/team/ProfessionalSheet.tsx`, `src/features/team/TeamList.tsx`; Test `tests/unit/team-access.test.ts` (ou o teste de convite existente), `tests/db/team-invite.test.ts` (existente: novo caso)

- [ ] Step 1: testes: convite `role:"reception"` sem `professionalId` cria link; com `alsoServes` cria/usa profissional ligada; `setMemberRole(userId,"reception")` só pela dona; gerente convidando recepção → permitido (`team.manage`), convidando gerente → FORBIDDEN (já existe).
- [ ] Step 2: FAIL.
- [ ] Step 3: `inviteSchema` ganha `{ role: "reception", professionalId?: uuid }`; `setMemberRole(userId, role: "admin"|"professional"|"reception", professionalId?)`. Sheet "Adicionar pessoa" com 3 opções (Profissional verde, Recepção teal, Gerente âmbar, textos da prancha tela E) e chave "Também atende clientes" (Recepção/Gerente) que liga/cria a profissional. TeamList: selo "Recepção" teal; linha "recepção · atende" quando tem profissional.
- [ ] Step 4: PASS + `pnpm tsc --noEmit`.
- [ ] Step 5: commit.

### Task 6: Menu da Recepção + "Meu caixa"

**Files:** Create `src/features/finance/my-cash.ts`, `src/features/finance/MyCashSheet.tsx`; Modify `src/components/nav/nav-items.ts` (grupo "Balcão" só p/ recepção: Clientes, Meu caixa), Painel (`src/app/(app)/agenda/page.tsx`: atalho "Meu caixa" para recepção); Test `tests/db/my-cash.test.ts`, `tests/unit/nav-items.test.ts` (ou o teste de menu existente)

**Interfaces:**
- Produces: `myCashToday(tx, userId: string, day: string): Promise<{ totalCents: number; byMethod: Record<"pix"|"dinheiro"|"cartao"|"outro", number>; items: { clientName: string; label: string; at: Date; method: string|null; professionalName: string|null; amountCents: number }[] }>`

- [ ] Step 1: testes: 2 pagamentos com `paid_by=u1` hoje e 1 com `paid_by=u2` → u1 vê 2 e o total certo; pagamento de ontem fora; sem método cai em "outro". Menu da recepção = Calendário, Agendamentos, Vagas, Clientes, Meu caixa, Meu perfil, Suporte (sem Gestão/Financeiro/Equipe).
- [ ] Step 2: FAIL.
- [ ] Step 3: implementar; folha igual à prancha tela G (total grande verde, 3 cartões por forma, lista, nota "A dona vê tudo no Financeiro…"). Se a recepção "também atende", menu ganha os itens da profissional dela (Minha agenda/Meus números já existentes para professional).
- [ ] Step 4: PASS; `pnpm lint`, `pnpm tsc --noEmit`, `pnpm vitest run` (suíte unit inteira uma vez no fim).
- [ ] Step 5: commit; `graphify update .`; atualizar `docs/modulos/vagas.md` (cálculo por profissional, filtro, WhoSheet) e a ficha de equipe (papel Recepção, 0139); copiar spec e plano para `docs/superpowers/`; push e PR rascunho → `claude/empresa` com prints. Avisar o coordenador.
