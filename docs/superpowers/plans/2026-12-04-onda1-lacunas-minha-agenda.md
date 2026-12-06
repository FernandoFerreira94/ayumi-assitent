# Onda 1 (lacunas vs Minha Agenda) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar a onda 1: aniversário da cliente (coleta automática, parabéns manual e automático, presente de desconto), meta do mês, taxa do cartão, saldo do pacote (manual e automático) e preço novo nos já agendados.

**Architecture:** Cada item é um PR pequeno sobre a main, com regra pura testada (`tests/unit`), consulta testada em banco `_test` (`tests/db`) e UI mínima dentro de telas/cartões que já existem. Envio manual abre a `ChatSheet` com `initialText`. Os dois envios automáticos (parabéns às 9h e saldo do pacote) são jobs diários do worker, desligados por padrão, ligados pela dona em Ajustes > Mensagens.

**Tech Stack:** Next.js (server actions), Drizzle + Postgres com RLS (`withTenant`), Vitest, Playwright, vaul (folhas), `components/ui/*`.

**Spec:** `docs/superpowers/specs/2026-12-04-lacunas-minha-agenda-design.md` (cópia do projeto: `concorrencia/desenho-ondas-minha-agenda.md`).

## Global Constraints

- Caminho de leitura do `AGENTS.md`: ficha do módulo em `docs/modulos/` antes de mexer; atualizar a ficha ao terminar.
- **Visual leve** (regra 04/12): só o relevante; cartão sem conteúdo não aparece; nada de cartão novo quando cabe uma linha/chip num cartão existente; componentes flutuantes de vidro; número importante grande.
- Ação sempre em folha/diálogo (vaul), nunca página. Toast no topo (`notify`). Loading, erro e sucesso visíveis.
- Prancha HTML local (`Projetos\bubbly\prancha-onda1.html`, v2) aprovada pelo Fernando **antes** de qualquer task de UI. Nunca artifact.
- Configuração de cada parte em **um lugar só**: aniversário e saldo do pacote em Ajustes > Mensagens (grupos próprios), meta no Financeiro, taxa em Pagamentos > Configurar. Nada duplicado em outra tela.
- Migrations SQL versionadas em `src/db/migrations/`. Esta onda usa **0100 a 0106** (0092-0094 estão reservadas pelo admin, 0095+ pela cobrança do assinante, 0079-0083 pela claude/empresa). Conferir `ls src/db/migrations | tail -3` e as threads abertas ao começar; renumerar se colidir. Só colunas novas anuláveis ou com default; nada apagado. Coluna nova em `tenants` precisa de `GRANT UPDATE (col) TO app_user`.
- **Envio automático** (Tasks 5 e 11): só com WhatsApp conectado; pula cliente sem telefone, anonimizado ou com `opted_out_at`; só entre 9h e 20h de Brasília; grava em `messages` como os lembretes (para os tiques); idempotente por tabela de controle com UNIQUE.
- Testes de banco só em banco `_test` (`tests/db-guard.ts`); `.env.local` é produção, nunca usar.
- Execução no PC do Fernando (worktree a partir de `origin/main`), testes via Remote Control. Modelo de execução: Sonnet.
- Valores em centavos (`integer`), taxa em pontos-base inteiros (`399` = 3,99%). Arredondamento: `Math.round`.
- Textos neutros ("o cliente", "estabelecimento"), pt-BR, sem "responder SAIR".
- Fim de cada task: `pnpm typecheck && pnpm lint && pnpm test <arquivos da task>`; e2e do módulo se mexeu em tela.
- Um PR por grupo (2-3, 4, 5, 6, 7-8, 9, 10-11, 12), rascunho, com prints celular e desktop. Execução: subagente Sonnet por task + revisor Sonnet novo; Opus lê o resumo da revisão nas Tasks 4, 9 e 12.

## Review Focus

1. Aniversário 29/02 em ano não bissexto: aparece em 28/02 (teste na Task 2).
2. Cliente anonimizada nunca aparece em aniversariantes; cliente sem telefone aparece sem botão de parabéns e não recebe automático (Tasks 2, 3 e 5).
3. Taxa trocada depois: pagamentos antigos mantêm a taxa gravada; anular pagamento anula a taxa junto, e pagamento do Mercado Pago não ganha taxa da maquininha (Task 9).
4. Preço aplicado nos marcados com corrida: horário que recebeu sinal entre a pergunta e o toque em "Também nos marcados" fica com o preço antigo (Task 12, checagem dentro do `lockTenant`).
5. Meta com mês vazio ou ticket médio 0: não mostra "cerca de N atendimentos" e nunca divide por zero (Task 7).
6. Job diário rodando 2x (ou dois workers): nenhum cliente recebe parabéns ou aviso de pacote duplicado (Tasks 5 e 11, UNIQUE + teste).
7. Presente de aniversário com outra promoção/pacote/desconto manual: não soma; cancelar o horário devolve o presente (Task 4).

---

### Task 1: Prancha da onda 1 (v2)

**Files:**
- Create (PC): `Projetos\bubbly\prancha-onda1.html` (v2, já feita pelo Opus em 04/12)

- [ ] **Step 1:** Fernando aprova a v2 por escrito na thread. Ajustes pedidos entram aqui antes da Task 2.

### Task 2: Aniversário: dado e regras

**Files:**
- Create: `src/db/migrations/0100_client_birthday.sql`, `src/features/clients/birthday.ts`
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
- [ ] **Step 7 (importar):** `contacts/parse.ts` lê `BDAY` do vCard (`--MMDD`, `YYYYMMDD`, `YYYY-MM-DD`) em `Candidate.birthday?: {day,month}`; `contacts/google.ts` pede `personFields=names,phoneNumbers,emailAddresses,birthdays` e lê `birthdays[0].date.{day,month}`; `native/device-contacts-core.ts` leva `birthday` do plugin para `DeviceRaw`. `importClients` grava o aniversário só em cliente novo ou sem aniversário (nunca sobrescreve). Testes em `tests/unit/contacts.test.ts`: `BDAY:--0305` → `{day:5,month:3}`; `BDAY:19900305` → `{day:5,month:3}`; `BDAY:lixo` → sem aniversário. Commit `feat(contatos): aniversário vem junto ao importar`.

### Task 3: Aniversário: campo, chip do Painel, bom dia e parabéns

**Files:**
- Modify: `src/features/clients/ContactFields.tsx` (campo "Aniversário" dd/mm, `inputMode="numeric"`, máscara), `src/features/clients/ClientRow.tsx` (linha "🎂 05/03" e botão "Mandar parabéns" quando tem telefone), `src/features/dashboard/data.ts` (`birthdays: listBirthdays(tx, today, 7)`), `src/features/owner-notices/texts.ts` (`DaySummary.birthdays: string[]`, linha no `morningText`, também no dia vazio), `src/features/owner-notices/core.ts` (preencher `birthdays` com os de hoje), `src/app/(app)/agenda/page.tsx` e `src/features/dashboard/Desk.tsx` (chip)
- Create: `src/features/clients/BirthdayChip.tsx`, `src/features/clients/birthday-text.ts`
- Test: `tests/unit/owner-notices.test.ts` (casos novos), `tests/unit/birthday-text.test.ts`, `tests/e2e/clientes.spec.ts` (caso novo)

**Interfaces:**
- Consumes: `listBirthdays`, `ClientInput.birthday` (Task 2); `ChatSheet` com `initialText` (`features/messaging/ChatSheet.tsx`).
- Produces: `congratsText(firstName: string, salonName: string): string` = `"Feliz aniversário, Ana! 🎉 Toda a equipe do Estúdio X deseja um dia lindo."` (editável pela dona).
- Folha também é aberta por "Aniversários" na ficha de Clientes (atalho, sem tela nova).
- Produces: `<BirthdayChip items={Dashboard["birthdays"]} today={string} />`: renderiza `null` quando não há aniversário **hoje**; com aniversário mostra chip de vidro "🎂 Hoje: Ana, Bia" (até 2 nomes + "e mais N"); toque abre folha com hoje e próximos 7 dias, cada linha com "Parabéns" (abre `ChatSheet`) quando há telefone.

- [ ] **Step 1:** Testes: `morningText(0,"Bom dia",{...s, birthdays:["Ana","Bia"]})` contém `"Hoje é aniversário de Ana e Bia 🎂"`; com `birthdays: []` não contém "aniversário"; dia vazio com `["Ana"]` contém a linha. `congratsText("Ana","Estúdio X")` igual ao texto acima.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar textos, `daySummary`/`runTenantNotices` com os aniversariantes de hoje (só nomes curtos), chip, campo e botão.
- [ ] **Step 4:** e2e: cria cliente com aniversário de hoje → Painel mostra o chip → toque abre a folha → "Parabéns" abre a conversa com o texto pronto (não envia). Cliente sem aniversário hoje → chip ausente.
- [ ] **Step 5:** `pnpm test tests/unit/owner-notices.test.ts tests/unit/birthday-text.test.ts` e `pnpm test:e2e tests/e2e/clientes.spec.ts` → PASS.
- [ ] **Step 6:** Atualizar `docs/modulos/clientes.md` e `avisos-push.md`. Commit `feat(clientes): aniversariantes no Painel, no bom dia e parabéns pronto`. PR rascunho (Tasks 2-3).

### Task 4: Presente de aniversário (desconto no próximo serviço)

**Files:**
- Create: `src/db/migrations/0101_birthday_gift.sql`, `src/features/clients/birthday-gift.ts`
- Modify: `src/db/schema.ts` (`tenants.birthdayOfferPct smallint null` (null = desligado, 5-50), `tenants.birthdayOfferDays smallint not null default 30` (7-90), `tenants.birthdayAutoSend boolean not null default false`; tabela `birthday_gifts` (id, tenant_id, client_id, year smallint, pct smallint, valid_until date, appointment_id uuid null, created_at; UNIQUE (tenant_id, client_id, year); RLS por tenant); `appointments.birthdayGiftId uuid null`), `src/features/appointments/core.ts` (`insertAppointment`: depois de pacote/promoção, se nada aplicou e sem desconto manual, `pickBirthdayGift`; cancelar/faltar libera), UI do Agendar (selo "Presente de aniversário · 15%" com interruptor, como o da promoção), `src/features/messaging/MessagesForm.tsx` + ação de Ajustes > Mensagens (grupo "Aniversário": chave do envio às 9h, chave + % + dias da oferta), `BirthdayChip` (linha "Desconto de 15% autorizado por você" por pessoa quando a oferta está ligada) e `congratsText` (com oferta: acrescenta "Como presente, você tem 15% de desconto no próximo serviço até 04/01. É só agendar 💜").
- Test: `tests/unit/birthday-gift.test.ts`, `tests/db/birthday-gift.test.ts`

**Interfaces:**
- Produces: `ensureGift(tx: Tx, tenantId: string, clientId: string, today: string): Promise<{ pct: number; validUntil: string } | null>`: cria (ou devolve) o presente do ano se a oferta estiver ligada; chamado pelo Parabéns manual (Task 3) e pelo job (Task 5).
- Produces: `pickBirthdayGift(tx: Tx, clientId: string, day: string): Promise<{ id: string; pct: number } | null>`: presente do cliente com `valid_until >= day` e `appointment_id` nulo.
- Produces: `giftOffCents(totalCents: number, pct: number): number` = `Math.round(totalCents*pct/100)`.
- Consumes: `congratsText` (Task 3) ganha parâmetro opcional `gift?: { pct: number; validUntil: string }`.

- [ ] **Step 1:** Testes unit: `giftOffCents(9000,15)` → `1350`; `congratsText("Ana","Estúdio X",{pct:15,validUntil:"2027-01-04"})` termina em `"até 04/01. É só agendar 💜"`.
- [ ] **Step 2:** Testes de banco: oferta desligada → `ensureGift` null; ligada → cria 1 e a 2ª chamada no mesmo ano devolve o mesmo; agendar dentro do prazo aplica 15% e grava `birthday_gift_id`; agendar com promoção ativa não aplica presente; cancelar o horário libera (`appointment_id` volta a nulo); vencido não aplica.
- [ ] **Step 3:** FAIL. **Step 4:** implementar. **Step 5:** PASS + typecheck/lint + `pnpm test:e2e tests/e2e/agendar.spec.ts` (ou o e2e do agendar existente).
- [ ] **Step 6:** Atualizar `docs/modulos/clientes.md`, `agenda.md`, `carteira.md`. Commit `feat(clientes): presente de aniversário no próximo serviço`. PR rascunho. **Revisão lida pelo Opus.**

### Task 5: Parabéns automático às 9h

**Files:**
- Create: `src/db/migrations/0102_birthday_sends.sql` (tabela `birthday_sends` (tenant_id, client_id, year, sent_at, status); UNIQUE (tenant_id, client_id, year)), `src/features/clients/birthday-run.ts`
- Modify: `src/worker/index.ts` (fila `birthdays`, `boss.schedule("birthdays","0 12 * * *")` = 9h BRT)
- Test: `tests/db/birthday-run.test.ts`

**Interfaces:**
- Produces: `runBirthdays(portFor: (instance: string) => MessagingPort | null, now: Date): Promise<{ sent: number; skipped: number; failed: number }>`: para cada estabelecimento com `birthday_auto_send` e WhatsApp conectado, clientes com aniversário hoje (`birthdayOn`), com telefone, sem `opted_out_at` e não anonimizados; reserva a linha em `birthday_sends` antes de enviar (INSERT ... ON CONFLICT DO NOTHING), chama `ensureGift`, envia `congratsText` via `sendDirect` e grava em `messages`.

- [ ] **Step 1:** Teste de banco com porta falsa: 2 aniversariantes (1 com SAIR, 1 normal) → envia 1; rodar de novo no mesmo dia → envia 0; estabelecimento com chave desligada → 0; falha de envio (WhatsApp desconectado) grava `status='failed'` e aparece no sino da dona como "Não consegui mandar parabéns para Ana" com o botão Parabéns manual **[call]**.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS + typecheck/lint.
- [ ] **Step 5:** Atualizar `docs/modulos/README.md` (jobs do worker) e `clientes.md`. Commit `feat(clientes): parabéns automático às 9h`. PR rascunho. Redeploy do worker é automático no merge.

### Task 6: Link "complete seu cadastro" na 1ª mensagem

**Files:**
- Create: `src/db/migrations/0103_profile_links.sql` (`tenants.profileLinkOn boolean not null default false`; tabela `client_profile_links` (id, tenant_id, client_id, token_hash text unique, expires_at, used_at)), `src/features/clients/profile-link.ts`, `src/app/c/[token]/page.tsx` (página pública curta: logo do estabelecimento, nome pré-preenchido, dia/mês, Salvar; estados de sucesso, link vencido e erro), `src/app/api/c/[token]/route.ts`
- Modify: `src/features/messaging/booking-send.ts` (acrescenta a linha "Quer receber um mimo no seu aniversário? Complete aqui: {link}" quando a chave está ligada **e** o cliente ainda não tem aniversário **e** é o 1º agendamento dele), Ajustes > Mensagens > grupo Aniversário (chave "Pedir o aniversário no 1º agendamento"), `src/proxy.ts` (rota `/c/` pública)
- Test: `tests/unit/profile-link.test.ts`, `tests/db/profile-link.test.ts`

**Interfaces:**
- Produces: `createProfileLink(tx: Tx, tenantId: string, clientId: string, now: Date): Promise<string>` (token aleatório de 32 bytes base64url; guarda só o SHA-256, como `payments/charges.hashLinkToken`; vale 60 dias).
- Produces: `saveProfile(token: string, input: { name: string; birthday: string }, ip: string): Promise<ActionResult>` (valida com `clientInput`, grava nome e aniversário, marca `used_at`; link usado pode ser reaberto para corrigir até vencer; limite de 10 tentativas por IP por hora).

- [ ] **Step 1:** Testes: token salvo só como hash; link vencido → erro `EXPIRED`; aniversário inválido → `VALIDATION`; cliente de outro estabelecimento inacessível; 11ª tentativa do mesmo IP na hora → `RATE_LIMITED`; mensagem de agendamento só ganha a linha no 1º agendamento de cliente sem aniversário.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS + typecheck/lint + e2e da página (`tests/e2e/perfil-cliente.spec.ts`: abre link, salva 05/03, vê "Pronto!").
- [ ] **Step 5:** Atualizar `docs/modulos/clientes.md`, `whatsapp.md`, `plataforma.md` (rota pública) e a política de privacidade (`lib/legal.ts`: coleta de aniversário pelo link). Commit `feat(clientes): link para o cliente completar nome e aniversário`. PR rascunho.

### Task 7: Meta do mês: dado e regra

**Files:**
- Create: `src/db/migrations/0104_monthly_goal.sql`, `src/features/finance/goal.ts`
- Modify: `src/db/schema.ts` (`tenants.monthlyGoalCents integer null`, CHECK > 0 e < 100000000), `src/features/finance/actions.ts` (`saveMonthlyGoal`)
- Test: `tests/unit/finance-goal.test.ts`

**Interfaces:**
- Produces: `goalProgress(input: { goalCents: number; earnedCents: number; doneCount: number; fallbackTicketCents: number }): { pct: number; missingCents: number; visitsLeft: number | null; reached: boolean }`. `pct` de 0 a 100 (trava em 100); ticket = `earnedCents/doneCount` se `doneCount >= 5`, senão `fallbackTicketCents`; `visitsLeft = null` quando ticket 0 ou meta batida.
- Produces: `saveMonthlyGoal(formData: FormData): Promise<ActionResult>` (campo `goal` em reais com máscara; vazio = remove a meta).

- [ ] **Step 1:** Testes: meta 500000, ganho 324000, 20 atendimentos → `{pct:65,missingCents:176000,visitsLeft:11,reached:false}` (ticket 16200, `ceil`); ganho 600000 → `pct:100, reached:true, visitsLeft:null`; `doneCount:0, fallbackTicketCents:0` → `visitsLeft:null`.
- [ ] **Step 2:** Rodar → FAIL. **Step 3:** implementar migration, schema, `goal.ts`, action. **Step 4:** Rodar → PASS + typecheck/lint.
- [ ] **Step 5:** Commit `feat(financeiro): meta do mês (dado e regra)`.

### Task 8: Meta do mês: barra no cartão de Ganhos e linha no Painel

**Files:**
- Modify: `src/app/(app)/financeiro/page.tsx` (barra fina e "Faltam R$ 1.760 · cerca de 11 atendimentos" dentro do cartão de Ganhos; sem meta = link discreto "Definir meta"), `src/features/dashboard/data.ts` + `PeriodCards.tsx` (mesma barra, só se houver meta)
- Create: `src/features/finance/GoalSheet.tsx` (folha com campo em R$ e "Remover meta")
- Test: `tests/e2e/financeiro.spec.ts` (caso novo)

**Interfaces:** Consumes `goalProgress`, `saveMonthlyGoal` (Task 7). `fallbackTicketCents` = média dos concluídos dos últimos 90 dias (consulta já existente de ganhos, ou `summarize` sobre `listDay` do período).

- [ ] **Step 1:** e2e: definir meta R$ 5.000 → barra aparece com "de R$ 5.000"; remover → barra some e volta "Definir meta".
- [ ] **Step 2:** Rodar → FAIL. **Step 3:** implementar. **Step 4:** PASS.
- [ ] **Step 5:** Atualizar `docs/modulos/financeiro.md`. Commit `feat(financeiro): barra da meta do mês`. PR rascunho (Tasks 7-8).

### Task 9: Taxa do cartão

**Files:**
- Create: `src/db/migrations/0105_card_fee.sql`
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

### Task 10: Saldo do pacote (manual)

**Files:**
- Create: `src/features/wallet/package-text.ts`
- Modify: `src/features/wallet/ClientWallet.tsx` (`ClientPackages`: botão "Enviar saldo" por pacote ativo, abre `ChatSheet`), `src/features/messaging/appointment-messages.ts` + `ClientMessagesSheet.tsx` (item "Saldo do pacote" quando o horário tem `clientPackageId`)
- Test: `tests/unit/package-text.test.ts`

**Interfaces:**
- Produces: `packageBalanceText(p: { firstName: string; packageName: string; used: number; total: number; expiresOn: string | null; next: { date: string; time: string } | null }): string`.
- Produces: `packageNudgeText(p: { firstName: string; packageName: string; left: number; expiresOn: string | null }): string` (usado na Task 11).

- [ ] **Step 1:** Testes: `packageBalanceText({firstName:"Ana",packageName:"Limpeza de pele",used:3,total:6,expiresOn:"2027-02-12",next:{date:"2026-12-10",time:"14:00"}})` → `"Ana, seu pacote Limpeza de pele: 3 de 6 sessões usadas, restam 3. Vale até 12/02. Próxima sessão: 10/12 às 14h."`; sem `next` e sem `expiresOn` termina em `"restam 3."`; `used === total` → `"todas as 6 sessões foram usadas."`. `packageNudgeText({firstName:"Ana",packageName:"Limpeza de pele",left:3,expiresOn:"2027-02-12"})` → `"Ana, você ainda tem 3 sessões de Limpeza de pele com a gente, válidas até 12/02. Quer marcar? 💜"`; `left:1` → `"1 sessão"`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar texto e botões. **Step 4:** PASS + typecheck/lint.
- [ ] **Step 5:** Atualizar `docs/modulos/carteira.md`. Commit `feat(planos): enviar saldo do pacote ao cliente`.

### Task 11: Aviso automático do saldo do pacote

**Files:**
- Create: `src/db/migrations/0106_package_nudges.sql` (`tenants.packageNudgeOn boolean not null default false`; tabela `package_nudges` (tenant_id, client_package_id, kind text check in ('idle','expiring'), sent_on date); UNIQUE (client_package_id, kind, sent_on)), `src/features/wallet/package-nudge.ts`
- Modify: `src/worker/index.ts` (fila `package-nudges`, `"0 13 * * *"` = 10h BRT), Ajustes > Mensagens (grupo "Saldo do pacote": uma chave e a prévia do texto)
- Test: `tests/unit/package-nudge.test.ts`, `tests/db/package-nudge.test.ts`

**Interfaces:**
- Produces: `nudgeKind(p: { left: number; lastUseOn: string | null; soldOn: string; expiresOn: string | null; lastNudgeOn: string | null }, today: string): "idle" | "expiring" | null`: `null` se `left === 0`, vencido ou aviso há menos de 30 dias; `"expiring"` se faltam 15 dias ou menos; senão `"idle"` se 30 dias ou mais desde o último uso (ou da venda, sem uso); senão `null`.
- Produces: `runPackageNudges(portFor, now: Date): Promise<{ sent: number; skipped: number; failed: number }>` com as mesmas regras de envio da Task 5 e `packageNudgeText`.

- [ ] **Step 1:** Testes unit de `nudgeKind`: left 0 → null; vence em 10 dias → `"expiring"`; 40 dias sem uso e vence em 60 → `"idle"`; avisado há 20 dias → null; vencido → null.
- [ ] **Step 2:** Teste de banco: rodar 2x no dia envia 1; cliente com SAIR não recebe; chave desligada não envia.
- [ ] **Step 3:** FAIL. **Step 4:** implementar. **Step 5:** PASS + typecheck/lint.
- [ ] **Step 6:** Atualizar `docs/modulos/carteira.md` e `README.md` (jobs). Commit `feat(planos): aviso automático do saldo do pacote`. PR rascunho (Tasks 10-11).

### Task 12: Preço novo nos horários já marcados

**Files:**
- Create: `src/features/services/reprice.ts`, `src/features/services/RepriceSheet.tsx`
- Modify: `src/features/services/actions.ts` (`saveService` devolve `ok({ reprice })`; nova `applyServicePrice`), `src/features/services/ServiceForm.tsx` (abre `RepriceSheet` quando `reprice.eligible.length > 0`)
- Test: `tests/unit/reprice.test.ts`, `tests/db/reprice.test.ts`

**Interfaces:**
- Produces: `repriceEligible(a: { status: string; startsAt: Date; paidCents: number; clientPackageId: string | null; promotionId: string | null; birthdayGiftId: string | null; discountCents: number; depositRequestedCents: number | null }, now: Date): boolean` = futuro, status ativo, nada pago, sem pacote, promoção, presente, desconto ou sinal pedido.
- Produces: `repricePreview(tx: Tx, serviceId: string, now: Date): Promise<{ eligible: { id: string; clientName: string; startsAt: Date }[]; kept: number }>`.
- Produces: `applyServicePrice(serviceId: string, ids: string[], notify: boolean): Promise<ActionResult<{ changed: number; kept: number; notified: number }>>`: dentro de `lockTenant`, só os `ids` que ainda passam em `repriceEligible`; atualiza `appointment_services.price_cents` e recalcula `appointments.price_cents` = soma dos serviços + `extra_cents`; com `notify`, manda a cada um (com telefone, sem SAIR) "Oi, Ana! O valor de Limpeza de pele no seu horário de 10/12 às 14h passou a ser R$ 90. Qualquer dúvida, é só falar 💜" e grava em `messages`. Não mexe no Google.
- Fluxo da folha: "Só nos novos" = fecha (nada a chamar, o serviço já foi salvo); "Também nos marcados" = 2º passo com a lista (nome, dia, hora), chave "Avisar esses clientes pelo WhatsApp" (desligada) e "Confirmar".

- [ ] **Step 1:** Testes unit de `repriceEligible`: futuro sem nada → true; com `paidCents>0`, pacote, promoção, presente, desconto ou sinal pedido → false; passado → false; `done` → false.
- [ ] **Step 2:** Teste de banco: serviço R$ 80 com 3 horários futuros (1 livre, 1 com sinal, 1 com desconto); mudar para R$ 90 → preview com 1 elegível (com nome) e `kept:2`; `applyServicePrice` muda só o livre para 9000 e mantém o extra; horário que ganha sinal antes do apply não muda (corrida); `notify:false` não grava mensagem; `notify:true` grava 1.
- [ ] **Step 3:** FAIL. **Step 4:** implementar. **Step 5:** PASS + typecheck/lint + `pnpm test:e2e tests/e2e/servicos.spec.ts`.
- [ ] **Step 6:** Atualizar `docs/modulos/servicos.md`. Commit `feat(servicos): aplicar preço novo nos horários marcados`. PR rascunho. **Revisão lida pelo Opus.**

---

## Fora deste plano
Ondas 2-4 terão plano próprio: lista de espera e link público (onda 2, o link público também pede o aniversário), equipe/comissão/produtos (onda 3), anamnese e fidelidade (onda 4).
