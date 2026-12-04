# Onda 1 (lacunas vs Minha Agenda) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar os 5 itens rápidos da onda 1: aniversário da cliente, meta do mês, taxa do cartão, saldo do pacote por mensagem e preço novo nos já agendados.

**Architecture:** Cada item é um PR pequeno sobre a main, com regra pura testada (`tests/unit`), consulta testada em banco `_test` (`tests/db`) e UI mínima dentro de telas/cartões que já existem. Nada envia mensagem sozinho: todo texto para a cliente abre na `ChatSheet` com `initialText` e a dona envia.

**Tech Stack:** Next.js (server actions), Drizzle + Postgres com RLS (`withTenant`), Vitest, Playwright, vaul (folhas), `components/ui/*`.

**Spec:** `docs/superpowers/specs/2026-12-04-lacunas-minha-agenda-design.md` (cópia do projeto: `concorrencia/desenho-ondas-minha-agenda.md`).

## Global Constraints

- Caminho de leitura do `AGENTS.md`: ficha do módulo em `docs/modulos/` antes de mexer; atualizar a ficha ao terminar.
- **Visual leve** (regra 04/12): só o relevante; cartão sem conteúdo não aparece; nada de cartão novo quando cabe uma linha/chip num cartão existente; componentes flutuantes de vidro; número importante grande.
- Ação sempre em folha/diálogo (vaul), nunca página. Toast no topo (`notify`). Loading, erro e sucesso visíveis.
- Prancha HTML local (`Projetos\bubbly\prancha-onda1.html`) aprovada pelo Fernando **antes** das Tasks 3, 5, 6, 7 e 8 (UI). Nunca artifact.
- Migrations SQL versionadas em `src/db/migrations/`, próxima livre hoje **0092** (conferir `ls src/db/migrations | tail -1` ao começar; claude/empresa reserva 0079-0083). Só colunas novas anuláveis ou com default; nada apagado.
- Testes de banco só em banco `_test` (`tests/db-guard.ts`); `.env.local` é produção, nunca usar.
- Execução no PC do Fernando (worktree a partir de `origin/main`), testes via Remote Control. Modelo de execução: Sonnet.
- Valores em centavos (`integer`), taxa em pontos-base inteiros (`399` = 3,99%). Arredondamento: `Math.round`.
- Textos neutros ("o cliente", "estabelecimento"), pt-BR, sem "responder SAIR".
- Fim de cada task: `pnpm typecheck && pnpm lint && pnpm test <arquivos da task>`; e2e do módulo se mexeu em tela.
- Um PR por item (Tasks 2-3, 4-5, 6, 7, 8), rascunho, com prints celular e desktop.

## Review Focus

1. Aniversário 29/02 em ano não bissexto: aparece em 28/02 (teste na Task 2).
2. Cliente anonimizada nunca aparece em aniversariantes; cliente sem telefone aparece sem botão de parabéns (Task 2 e 3).
3. Taxa trocada depois: pagamentos antigos mantêm a taxa gravada; anular pagamento anula a taxa junto, e pagamento do Mercado Pago não ganha taxa da maquininha (Task 6).
4. Preço aplicado nos marcados com corrida: horário que recebeu sinal entre a pergunta e o toque em "Também nos marcados" fica com o preço antigo (Task 8, checagem dentro do `lockTenant`).
5. Meta com mês vazio ou ticket médio 0: não mostra "cerca de N atendimentos" e nunca divide por zero (Task 4).

---

### Task 1: Prancha da onda 1

**Files:**
- Create (PC): `Projetos\bubbly\prancha-onda1.html`

- [ ] **Step 1:** Desenhar em HTML com o estilo do app (Lavanda, Quicksand, vidro): chip "🎂 Hoje: Ana, Bia" no topo do Painel (celular e desktop) e a folha de aniversariantes; campo "Aniversário" (dia/mês) no cadastro; barra da meta e linhas "Taxas do cartão" / "Líquido" dentro do cartão de Ganhos; campo "Taxa do cartão (%)" em Pagamentos > Configurar; botão "Enviar saldo" no pacote; pergunta "Aplicar R$ 90 nos 7 horários marcados?".
- [ ] **Step 2:** Mostrar ao Fernando e só seguir para UI com aprovação escrita. Registrar ajustes pedidos no topo desta task.

### Task 2: Aniversário: dado e regras

**Files:**
- Create: `src/db/migrations/0092_client_birthday.sql`, `src/features/clients/birthday.ts`
- Modify: `src/db/schema.ts` (`clients`), `src/features/clients/schema.ts` (`clientInput`, `ClientInput`), `src/features/clients/core.ts` (`insertClient`, `updateClientRow`)
- Test: `tests/unit/client-birthday.test.ts`, `tests/db/client-birthday.test.ts`

**Interfaces:**
- Produces: colunas `clients.birth_day smallint null` (1-31), `birth_month smallint null` (1-12), CHECK os dois nulos ou os dois preenchidos e dia válido para o mês (29/02 aceito).
- Produces: `parseBirthday(raw: string): { day: number; month: number } | null | undefined` (aceita "dd/mm", vazio = `undefined`, inválido = `null`).
- Produces: `birthdayOn(b: {day:number;month:number}, date: string): boolean` (date `YYYY-MM-DD`; 29/02 vale em 28/02 de ano não bissexto).
- Produces: `listBirthdays(tx: Tx, from: string, days: number): Promise<{ id: string; name: string; phoneE164: string | null; date: string }[]>` em `birthday.ts`, ordenado por data e nome, sem anonimizadas.
- Produces: `ClientInput.birthday?: { day: number; month: number }`.

- [ ] **Step 1:** Testes unitários: `parseBirthday("05/03")` → `{day:5,month:3}`; `"31/02"` → `null`; `""` → `undefined`; `"29/02"` → `{day:29,month:2}`; `birthdayOn({day:29,month:2},"2027-02-28")` → `true`; `birthdayOn({day:29,month:2},"2028-02-28")` → `false`; `birthdayOn({day:29,month:2},"2028-02-29")` → `true`.
- [ ] **Step 2:** Rodar `pnpm test tests/unit/client-birthday.test.ts`. Esperado: FAIL (módulo não existe).
- [ ] **Step 3:** Migration + schema + `birthday.ts` + `clientInput` (`birthday` opcional via `parseBirthday`, erro "Data inválida") + gravar em `insertClient`/`updateClientRow`.
- [ ] **Step 4:** Teste de banco: cliente com 05/03 e cliente anonimizada com 05/03; `listBirthdays(tx,"2027-03-01",7)` devolve só a primeira com `date: "2027-03-05"`; virada de ano: `listBirthdays(tx,"2027-12-30",7)` inclui 02/01 com `date: "2028-01-02"`; RLS: outro estabelecimento não vê.
- [ ] **Step 5:** `pnpm test tests/unit/client-birthday.test.ts tests/db/client-birthday.test.ts` → PASS. `pnpm typecheck && pnpm lint`.
- [ ] **Step 6:** Commit `feat(clientes): aniversário da cliente (dado e regras)`.

### Task 3: Aniversário: campo, chip do Painel, bom dia e parabéns

**Files:**
- Modify: `src/features/clients/ContactFields.tsx` (campo "Aniversário" dd/mm, `inputMode="numeric"`, máscara), `src/features/clients/ClientRow.tsx` (linha "🎂 05/03" e botão "Mandar parabéns" quando tem telefone), `src/features/dashboard/data.ts` (`birthdays: listBirthdays(tx, today, 7)`), `src/features/owner-notices/texts.ts` (`DaySummary.birthdays: string[]`, linha no `morningText`, também no dia vazio), `src/features/owner-notices/core.ts` (preencher `birthdays` com os de hoje), `src/app/(app)/agenda/page.tsx` e `src/features/dashboard/Desk.tsx` (chip)
- Create: `src/features/clients/BirthdayChip.tsx`, `src/features/clients/birthday-text.ts`
- Test: `tests/unit/owner-notices.test.ts` (casos novos), `tests/unit/birthday-text.test.ts`, `tests/e2e/clientes.spec.ts` (caso novo)

**Interfaces:**
- Consumes: `listBirthdays`, `ClientInput.birthday` (Task 2); `ChatSheet` com `initialText` (`features/messaging/ChatSheet.tsx`).
- Produces: `congratsText(firstName: string, salonName: string): string` = `"Feliz aniversário, Ana! 🎉 Toda a equipe do Estúdio X deseja um dia lindo."` (editável pela dona).
- Produces: `<BirthdayChip items={Dashboard["birthdays"]} today={string} />`: renderiza `null` quando não há aniversário **hoje**; com aniversário mostra chip de vidro "🎂 Hoje: Ana, Bia" (até 2 nomes + "e mais N"); toque abre folha com hoje e próximos 7 dias, cada linha com "Parabéns" (abre `ChatSheet`) quando há telefone.

- [ ] **Step 1:** Testes: `morningText(0,"Bom dia",{...s, birthdays:["Ana","Bia"]})` contém `"Hoje é aniversário de Ana e Bia 🎂"`; com `birthdays: []` não contém "aniversário"; dia vazio com `["Ana"]` contém a linha. `congratsText("Ana","Estúdio X")` igual ao texto acima.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar textos, `daySummary`/`runTenantNotices` com os aniversariantes de hoje (só nomes curtos), chip, campo e botão.
- [ ] **Step 4:** e2e: cria cliente com aniversário de hoje → Painel mostra o chip → toque abre a folha → "Parabéns" abre a conversa com o texto pronto (não envia). Cliente sem aniversário hoje → chip ausente.
- [ ] **Step 5:** `pnpm test tests/unit/owner-notices.test.ts tests/unit/birthday-text.test.ts` e `pnpm test:e2e tests/e2e/clientes.spec.ts` → PASS.
- [ ] **Step 6:** Atualizar `docs/modulos/clientes.md` e `avisos-push.md`. Commit `feat(clientes): aniversariantes no Painel, no bom dia e parabéns pronto`. PR rascunho.

### Task 4: Meta do mês: dado e regra

**Files:**
- Create: `src/db/migrations/0093_monthly_goal.sql`, `src/features/finance/goal.ts`
- Modify: `src/db/schema.ts` (`tenants.monthlyGoalCents integer null`, CHECK > 0 e < 100000000), `src/features/finance/actions.ts` (`saveMonthlyGoal`)
- Test: `tests/unit/finance-goal.test.ts`

**Interfaces:**
- Produces: `goalProgress(input: { goalCents: number; earnedCents: number; doneCount: number; fallbackTicketCents: number }): { pct: number; missingCents: number; visitsLeft: number | null; reached: boolean }`. `pct` de 0 a 100 (trava em 100); ticket = `earnedCents/doneCount` se `doneCount >= 5`, senão `fallbackTicketCents`; `visitsLeft = null` quando ticket 0 ou meta batida.
- Produces: `saveMonthlyGoal(formData: FormData): Promise<ActionResult>` (campo `goal` em reais com máscara; vazio = remove a meta).

- [ ] **Step 1:** Testes: meta 500000, ganho 324000, 20 atendimentos → `{pct:65,missingCents:176000,visitsLeft:11,reached:false}` (ticket 16200, `ceil`); ganho 600000 → `pct:100, reached:true, visitsLeft:null`; `doneCount:0, fallbackTicketCents:0` → `visitsLeft:null`.
- [ ] **Step 2:** Rodar → FAIL. **Step 3:** implementar migration, schema, `goal.ts`, action. **Step 4:** Rodar → PASS + typecheck/lint.
- [ ] **Step 5:** Commit `feat(financeiro): meta do mês (dado e regra)`.

### Task 5: Meta do mês: barra no cartão de Ganhos e linha no Painel

**Files:**
- Modify: `src/app/(app)/financeiro/page.tsx` (barra fina e "Faltam R$ 1.760 · cerca de 11 atendimentos" dentro do cartão de Ganhos; sem meta = link discreto "Definir meta"), `src/features/dashboard/data.ts` + `PeriodCards.tsx` (mesma barra, só se houver meta)
- Create: `src/features/finance/GoalSheet.tsx` (folha com campo em R$ e "Remover meta")
- Test: `tests/e2e/financeiro.spec.ts` (caso novo)

**Interfaces:** Consumes `goalProgress`, `saveMonthlyGoal` (Task 4). `fallbackTicketCents` = média dos concluídos dos últimos 90 dias (consulta já existente de ganhos, ou `summarize` sobre `listDay` do período).

- [ ] **Step 1:** e2e: definir meta R$ 5.000 → barra aparece com "de R$ 5.000"; remover → barra some e volta "Definir meta".
- [ ] **Step 2:** Rodar → FAIL. **Step 3:** implementar. **Step 4:** PASS.
- [ ] **Step 5:** Atualizar `docs/modulos/financeiro.md`. Commit `feat(financeiro): barra da meta do mês`. PR rascunho (Tasks 4-5).

### Task 6: Taxa do cartão

**Files:**
- Create: `src/db/migrations/0094_card_fee.sql`
- Modify: `src/db/schema.ts` (`tenants.cardFeeBps integer not null default 0`, CHECK 0-2000; `clientLedger.feeCents integer not null default 0`), `src/features/wallet/rules.ts` (`cardFeeCents`), `src/features/wallet/core.ts` (`recordPayment` grava `feeCents`; `reverseMoves` copia `-feeCents`; `feesInRange`), `WalletSettings`/`getWalletSettings`/`saveWalletSettings` + `WalletSettingsForm.tsx` (campo "Taxa do cartão (%)"), cartão de Ganhos em `src/app/(app)/financeiro/page.tsx` (linhas "Taxas do cartão" e "Líquido", só quando taxa > 0 no período)
- Test: `tests/unit/wallet.test.ts` (casos novos), `tests/db/wallet.test.ts` (casos novos)

**Interfaces:**
- Produces: `cardFeeCents(amountCents: number, method: PaymentMethod | null, feeBps: number, external: boolean): number` = `Math.round(amountCents*feeBps/10000)` só quando `method === "cartao"` e `!external`; senão 0.
- Produces: `feesInRange(tx: Tx, range: [Date, Date]): Promise<number>` (soma de `fee_cents` por `occurred_at`, anulações já negativas).
- Ganhos continua bruto; Líquido = Ganhos − `feesInRange`.

- [ ] **Step 1:** Testes unit: `cardFeeCents(10000,"cartao",399,false)` → `399`; `cardFeeCents(10000,"pix",399,false)` → `0`; `cardFeeCents(10000,"cartao",399,true)` → `0`; `cardFeeCents(3333,"cartao",250,false)` → `83`.
- [ ] **Step 2:** Teste de banco: taxa 399; pagamento R$ 100 no cartão grava `fee_cents=399`; trocar taxa para 500 não altera a linha; desmarcar pago gera anulação com `fee_cents=-399`; `feesInRange` do mês = 0 depois da anulação; pagamento com `externalId` não tem taxa.
- [ ] **Step 3:** Rodar → FAIL. **Step 4:** implementar (o gatilho `client_ledger_no_change` não muda: só INSERT). **Step 5:** PASS + typecheck/lint.
- [ ] **Step 6:** Atualizar `docs/modulos/carteira.md` e `financeiro.md`. Commit `feat(financeiro): taxa do cartão e valor líquido`. PR rascunho.

### Task 7: Saldo do pacote por mensagem

**Files:**
- Create: `src/features/wallet/package-text.ts`
- Modify: `src/features/wallet/ClientWallet.tsx` (`ClientPackages`: botão "Enviar saldo" por pacote ativo, abre `ChatSheet`), `src/features/messaging/appointment-messages.ts` + `ClientMessagesSheet.tsx` (item "Saldo do pacote" quando o horário tem `clientPackageId`)
- Test: `tests/unit/package-text.test.ts`

**Interfaces:**
- Produces: `packageBalanceText(p: { firstName: string; packageName: string; used: number; total: number; expiresOn: string | null; next: { date: string; time: string } | null }): string`.

- [ ] **Step 1:** Teste: `{firstName:"Ana",packageName:"Limpeza de pele",used:3,total:6,expiresOn:"2027-02-12",next:{date:"2026-12-10",time:"14:00"}}` → `"Ana, seu pacote Limpeza de pele: 3 de 6 sessões usadas, restam 3. Vale até 12/02. Próxima sessão: 10/12 às 14h."`; sem `next` e sem `expiresOn` termina em `"restam 3."`; `used === total` → `"todas as 6 sessões foram usadas."`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar texto e botões (sem envio automático). **Step 4:** PASS + typecheck/lint; e2e manual com print.
- [ ] **Step 5:** Atualizar `docs/modulos/carteira.md`. Commit `feat(planos): enviar saldo do pacote ao cliente`. PR rascunho.

### Task 8: Preço novo nos horários já marcados

**Files:**
- Create: `src/features/services/reprice.ts`, `src/features/services/RepriceSheet.tsx`
- Modify: `src/features/services/actions.ts` (`saveService` devolve `ok({ reprice })`; nova `applyServicePrice`), `src/features/services/ServiceForm.tsx` (abre `RepriceSheet` quando `reprice.eligible > 0`)
- Test: `tests/unit/reprice.test.ts`, `tests/db/reprice.test.ts`

**Interfaces:**
- Produces: `repriceEligible(a: { status: string; startsAt: Date; paidCents: number; clientPackageId: string | null; promotionId: string | null; discountCents: number; depositRequestedCents: number | null }, now: Date): boolean` = futuro, status ativo (não concluído/cancelado/faltou), nada pago, sem pacote, sem promoção, sem desconto e sem sinal pedido.
- Produces: `repricePreview(tx: Tx, serviceId: string, now: Date): Promise<{ eligible: number; kept: number }>`.
- Produces: `applyServicePrice(serviceId: string): Promise<ActionResult<{ changed: number; kept: number }>>`: dentro de `lockTenant`, reconfere `repriceEligible`, atualiza `appointment_services.price_cents` do serviço e recalcula `appointments.price_cents` = soma dos serviços + `extra_cents`. Não envia mensagem nem mexe no Google.
- `saveService` só calcula `reprice` quando o preço mudou; senão `reprice = null`.

- [ ] **Step 1:** Testes unit de `repriceEligible`: futuro sem nada → true; com `paidCents>0`, pacote, promoção, desconto ou sinal pedido → false; passado → false; `done` → false.
- [ ] **Step 2:** Teste de banco: serviço R$ 80 com 3 horários futuros (1 livre de tudo, 1 com sinal, 1 com desconto); mudar para R$ 90 → `repricePreview` = `{eligible:1,kept:2}`; `applyServicePrice` muda só o livre para 9000 e mantém extra; horário que ganha sinal antes do apply não muda (corrida).
- [ ] **Step 3:** FAIL. **Step 4:** implementar regra, consulta, action e folha ("Aplicar R$ 90 nos 7 horários marcados?" · **Só nos novos** (padrão) · **Também nos marcados**; linha "2 ficam com o preço antigo porque já têm sinal ou desconto" quando `kept > 0`). **Step 5:** PASS + typecheck/lint + `pnpm test:e2e tests/e2e/servicos.spec.ts`.
- [ ] **Step 6:** Atualizar `docs/modulos/servicos.md` ("Mudar preço não altera agendamentos já feitos" vira "só com a confirmação da folha"). Commit `feat(servicos): aplicar preço novo nos horários marcados`. PR rascunho.

---

## Fora deste plano
Ondas 2-4 terão plano próprio depois desta: lista de espera e link público (onda 2), equipe/comissão/produtos (onda 3, depende de juntar main em claude/empresa), anamnese e fidelidade (onda 4).
