# Pacote como serviço no agendar · Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o pacote escolhido no "Qual serviço?" entra no agendamento como serviço e é pago no Conferir (Tudo agora · Agendar um dia · Sinal + restante), sem gravar pago sem dinheiro.

**Architecture:** `createAppointment` recebe `packageSale` e, na mesma transação, vende (`sellPackage`, agora com preço com desconto e restante) e agenda (`insertAppointment` forçando o pacote). O restante do pacote é uma segunda cobrança (`payments_online.kind = 'package_balance'`) com link agendado, varredor e aviso de vencido, espelhando o link do pacote do PR #414.

**Tech Stack:** Next.js 16 server actions, Drizzle + Postgres (RLS), vitest (unit + `tests/db` com Postgres real), vaul.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-10-pacote-como-servico-agendar-design.md` (prancha: `/mnt/project-files/pacote-agendar/prancha-pacote-agendar.html`)

## Global Constraints
- Ler `AGENTS.md` (regras permanentes) e `docs/modulos/carteira.md` (seções PR 4, link de pacote, link do restante) antes de codar.
- Dinheiro em centavos; datas pelo `src/lib/dates.ts`; erros só pelo catálogo `src/lib/errors.ts`; dados por `withTenant`.
- Migration única e aditiva: `src/db/migrations/0133_package_balance.sql` (0131 é da PR #420), rollback comentado no topo.
- UI: folha (vaul/`OptionSheet`), fonte de campo ≥ 16px, ícones só de `Icon.tsx`, toasts via `notify`, visual leve (prancha).
- Só "Já recebi" grava pago na hora. Link exige Mercado Pago ativo (`depositMode === "mercadopago"` + `mpEnabled()`) e cliente com telefone.
- Toda folha/linha que pede sinal ou pagamento por link mostra o recebimento em uso: "Recebe pelo Mercado Pago" ou "Recebe na chave Pix". Antes da Task 7, procurar componente compartilhado já mergeado (`grep -rn "chave Pix\|Mercado Pago" src/components src/features/payments/ui`) e usar se existir.
- Testes de banco: `DATABASE_URL=postgres://postgres@localhost:55440/bubbly_test` (Postgres local já migrado; rode `node scripts/migrate.mjs` depois da Task 1).
- Commits terminam com as linhas `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` e `Claude-Session: https://claude.ai/code/session_01TGS4WhNEo1ZF6M2kG85Rjx`.

## Review Focus
1. Venda falha depois do horário gravado (ou o inverso): nada pode ficar gravado → teste na Task 5 (`createAppointment` com pacote esgotado não grava horário).
2. Sinal ≥ total ou ≤ 0 no "Sinal + restante": recusar com `VALIDATION` → testes nas Tasks 2 e 5.
3. Restante pago duas vezes (webhook repetido / Pix e cartão): uma vez vale, a outra é `duplicate` ou vira crédito → teste na Task 3.
4. Cliente sem telefone ou estabelecimento sem Mercado Pago: a folha não oferece link; servidor recusa link com `PAY_LINK_OFF` → testes nas Tasks 5 e 7.
5. Desmarcar o serviço depois de marcar o pacote: pacote sai junto e o total volta → teste na Task 6.

---

### Task 1: Migration do restante do pacote

**Files:**
- Create: `src/db/migrations/0133_package_balance.sql`
- Modify: `src/db/schema.ts` (tabela `clientPackages` e enum/check de `paymentsOnline.kind`)
- Test: `tests/db/package-balance-schema.test.ts`

**Interfaces:**
- Produces: colunas `client_packages.balance_cents int null`, `balance_link_at timestamptz null`, `balance_link_sent_at timestamptz null` (Drizzle: `balanceCents`, `balanceLinkAt`, `balanceLinkSentAt`); `payments_online.kind` ∈ `deposit|balance|package|package_balance`; índice `client_packages_balance_due_idx on (balance_link_at) where balance_link_at is not null and cancelled_at is null`.

- [ ] Step 1: teste `aceita kind package_balance e colunas novas` — insere `payments_online` com `kind='package_balance'` e `client_package_id` (espera sucesso) e com `kind='outro'` (espera erro de check); lê `balance_cents` nulo num pacote novo. Molde: `tests/db/package-link-schema.test.ts`.
- [ ] Step 2: rodar `pnpm vitest run tests/db/package-balance-schema.test.ts` → FAIL.
- [ ] Step 3: migration (drop/add `payments_online_kind_check` como na 0128) + schema.ts; `node scripts/migrate.mjs`.
- [ ] Step 4: teste passa; `pnpm typecheck`.
- [ ] Step 5: commit `feat(pacotes): migration 0133 restante do pacote`.

### Task 2: Venda com desconto e com sinal + restante

**Files:**
- Modify: `src/features/wallet/packages.ts` (`sellPackage`, `activatePaidPackage`, `clientPackageList`)
- Test: `tests/db/package-sale-split.test.ts`

**Interfaces:**
- Produces: `sellPackage(tx, input)` ganha `priceCents?: number` (preço final com desconto, 0 < x ≤ preço do modelo, senão `{ok:false, reason:"bad_price"}`; o `SellRefusal` ganha `"bad_price"`) e `split?: { depositCents: number; balanceLinkAt: Date | null }`. Regras: com `split`, `0 < depositCents < preço` senão `bad_price`; `balanceCents = preço − depositCents`. Com `method: "link"` + `split`, `link.chargeCents` tem de ser = `depositCents`. Com método pago + `split`: grant + `payment` de `depositCents` (não do preço) + `balanceCents/balanceLinkAt`.
- `activatePaidPackage` mantém `balanceCents`/`balanceLinkAt` (não zera).
- `clientPackageList` devolve também `balanceCents: number | null`, `balanceLinkAt: Date | null`, `balanceLinkExpired: boolean` (sem cobrança `package_balance` aberta e com uma vencida).

- [ ] Step 1: testes: (a) `priceCents` 12000 em modelo de 15000 grava `client_packages.price_cents = 12000` e payment 12000; (b) split pago 4500/15000 → ledger `session_grant` + payment 4500, `balance_cents = 10500`; (c) split por link → `awaiting_cents = 4500`, `balance_cents = 10500`, sem ledger; depois `activatePaidPackage(paidCents 4500)` → grant, `awaiting_cents` nulo, `balance_cents` continua 10500; (d) split com depósito 15000 ou 0 → `bad_price`.
- [ ] Step 2: rodar → FAIL.
- [ ] Step 3: implementar; mapear `bad_price` → `VALIDATION` no `REFUSAL` de `wallet/actions.ts`.
- [ ] Step 4: `pnpm vitest run tests/db/package-sale-split.test.ts tests/db/wallet-package-link.test.ts tests/db/wallet-package-pending-session.test.ts` → PASS.
- [ ] Step 5: commit `feat(pacotes): venda com desconto e sinal + restante`.

### Task 3: Cobrança e pagamento do restante

**Files:**
- Modify: `src/features/payments/package-link.ts` (nova `openPackageBalanceCharge`), `src/features/payments/charges.ts` (despacho de `package_balance` + `applyPackageBalancePayment`; descrição "Restante do pacote · nome"), `src/features/payments/pay-page.ts` e `src/features/payments/ui/PayClient.tsx` (kind `package_balance`: "Restante do pacote X"), `src/features/payments/statement-rules.ts` (`chargeKind` aceita o novo kind), `src/features/wallet/packages.ts` (`receivePackageBalance`)
- Test: `tests/db/package-balance.test.ts`

**Interfaces:**
- Produces: `openPackageBalanceCharge(tx, clientPackageId, now?): Promise<OpenCharge | null>` (valor = `balanceCents`, 48 h = `PACKAGE_LINK_HOURS`, só com pacote ativo `awaiting_cents is null`, não cancelado, `balance_cents > 0`, modo MP; mesma lógica de reaproveitar/cancelar da `openPackageCharge`).
- `applyPackageBalancePayment(tx, c, p, externalId, now): Promise<Applied>`: com restante aberto → ledger `payment` (`client_package_id`, `reason "Restante do pacote <nome>"`, `externalId`, `onConflictDoNothing`), `balance_cents/balance_link_at = null`, charge `paid`, devolve `"package_paid"`. Sem restante (já quitado) ou cancelado → payment + `credit_in` como o `applyPackagePayment` faz, devolve `"package_credit"`; repetido → `"duplicate"`.
- `receivePackageBalance(tx, { clientPackageId, method: PaymentMethod, createdBy }): Promise<"received" | "nothing_due">` (payment manual, zera restante, cancela cobrança aberta `package_balance`).

- [ ] Step 1: testes: abrir cobrança do restante (valor 10500, kind `package_balance`); aplicar pagamento aprovado → `balance_cents` nulo + 1 payment; aplicar o mesmo `externalId` de novo → `duplicate`; outro pagamento após quitado → `package_credit` com `credit_in`; `receivePackageBalance` zera e cancela a cobrança aberta; pacote ainda pendente (`awaiting_cents` não nulo) → `openPackageBalanceCharge` devolve null.
- [ ] Step 2: FAIL.
- [ ] Step 3: implementar (`Applied` ganha nada novo; reutilizar `"package_paid"`/`"package_credit"`).
- [ ] Step 4: `pnpm vitest run tests/db/package-balance.test.ts tests/db/payments-package.test.ts` → PASS.
- [ ] Step 5: commit `feat(pacotes): cobrança e pagamento do restante`.

### Task 4: Link do restante (envio, varredor, vencido) e ação manual

**Files:**
- Modify: `src/features/payments/package-link.ts` (`packageBalanceText`, `sendPackageBalanceLinkNow`, `sendDuePackageBalanceLinks`), `src/features/reminders/run.ts` (chamar o varredor junto do `sendDuePackageLinks`), `src/features/payments/sync-run.ts` (vencido de `package_balance` com restante aberto → push), `src/features/wallet/actions.ts` (`packageBalanceAction`)
- Test: `tests/db/package-balance-link.test.ts`, `tests/unit/package-balance-text.test.ts`

**Interfaces:**
- Produces: `packageBalanceText({ firstName, packageName, cents }, payUrl): string` = `Oi, ${firstName}! Falta ${formatBRL(cents)} do seu pacote de ${nome}. Pague por Pix ou cartão:\n${payUrl}` (nome com a mesma limpeza de `packageLinkText`).
- `sendPackageBalanceLinkNow(tenantId, clientPackageId, now?): Promise<PackageLinkOutcome>` (mesmo molde de `sendPackageLinkNow`, trava em `balance_link_sent_at`, `not_pending` quando não há restante ou o pacote ainda aguarda o sinal).
- `sendDuePackageBalanceLinks(tenantId, now?, push?): Promise<number>` (mesmo molde de `sendDuePackageLinks`, filtro `balance_link_at <= now and cancelled_at is null and awaiting_cents is null and balance_cents is not null`; push "O link do restante do pacote de X não saiu").
- Push de vencido: título `Restante do pacote de ${nome} em aberto`, corpo `O link de ${formatBRL(cents)} venceu sem pagamento. Abra a carteira para reenviar ou marcar recebido.`, tag `restante-pacote`.
- `packageBalanceAction(input: { id: string; op: "send" } | { id: string; op: "received"; method: PaymentMethod }): Promise<ActionResult>` (zod; `send` → erros via `LINK_FAILURE` existente; revalida `/planos`, `/clientes`, `/agenda`).

- [ ] Step 1: testes: texto exato; varredor manda só o vencido e com pacote ativo (pendente fica); WhatsApp indisponível reagenda em 5 min; sync com cobrança `package_balance` vencida e restante aberto chama push uma vez (molde `tests/db/package-link-expired.test.ts`).
- [ ] Step 2: FAIL. - [ ] Step 3: implementar. - [ ] Step 4: `pnpm vitest run tests/db/package-balance-link.test.ts tests/unit/package-balance-text.test.ts tests/db/package-link.test.ts tests/db/package-link-expired.test.ts` → PASS.
- [ ] Step 5: commit `feat(pacotes): link do restante agendado e aviso de vencido`.

### Task 5: Agendar vendendo o pacote numa transação só

**Files:**
- Create: `src/features/wallet/package-sale.ts` (puro)
- Modify: `src/features/appointments/core.ts` (`BookingInput.packageId?: string`; com ele, `pickSession` filtra a lista para esse pacote), `src/features/appointments/actions.ts` (`createAppointment`)
- Test: `tests/unit/package-sale.test.ts`, `tests/db/booking-package-sale.test.ts`

**Interfaces:**
- Produces: tipo `PackageSalePlan = { templateId: string; mode: "full" | "later" | "split"; via: "link" | "paid"; method: PaymentMethod | null; priceCents: number; depositCents: number | null; linkDate: string | null; linkTime: string | null; restDate: string | null; restTime: string | null }` e `parsePackageSale(raw: unknown): PackageSalePlan | "invalid" | null` (null = campo ausente; zod; `later` exige via `link` + data/hora; `split` exige `depositCents`; `paid` exige `method`).
- `createAppointment` lê `formData.get("packageSale")` (JSON). Com plano: dentro do `withTenant` → `lockTenant`, recusa link sem MP/telefone (`PAY_LINK_OFF`), `checkPackageLinkAt` para `later`/`restDate`, `sellPackage(...)` (`full+paid` → método; `full+link` → `link {chargeCents: priceCents, linkAt: null}`; `later` → `link {chargeCents: priceCents, linkAt}`; `split+link` → `link {chargeCents: depositCents, linkAt:null}` + `split`; `split+paid` → método + `split`), depois `insertAppointment({ ..., usePackage: true, packageId })`; qualquer recusa lança `RollbackWith` (nada fica gravado). Depois do commit: confirmação de sempre e, se `via === "link"` e não `later`, `sendPackageLinkNow` (resultado volta em `packageLink`). Ignora `usePromotion` quando há pacote.

- [ ] Step 1: unit `parsePackageSale` (casos válidos dos 5 caminhos; `split` com depósito ausente → invalid; `later` sem hora → invalid; JSON quebrado → invalid). DB: agendar com plano `full+paid` → pacote ativo, horário com `client_package_id` do pacote novo e sessão 1 reservada; `split+link` → pendente com `balance_cents`; modelo esgotado (`max_clients` cheio) → `fail` e nenhuma linha em `appointments` nem `client_packages` (Review Focus 1); link sem MP → `PAY_LINK_OFF` (Review Focus 4).
- [ ] Step 2: FAIL. - [ ] Step 3: implementar. - [ ] Step 4: `pnpm vitest run tests/unit/package-sale.test.ts tests/db/booking-package-sale.test.ts tests/db/wallet-package-pending-session.test.ts` → PASS.
- [ ] Step 5: commit `feat(agendar): vende o pacote junto com o horário`.

### Task 6: Selo vira escolha no "Qual serviço?"

**Files:**
- Modify: `src/features/appointments/BookingSteps.tsx` (estado `sale: { templateId } | null`, `ServicesStep` troca o `SellPackageSheet` do selo por botão toggle, totais/rodapé), `tests/unit/booking-package-offer.test.tsx`

**Interfaces:**
- Consumes: `offerForService` (já existe).
- Produces: `sale` no `BookingSteps` (`TemplateView` escolhido) e `saleTotalCents` = preço do pacote; o serviço coberto entra com valor de sessão (`priceCents / sessionsTotal`, sobra na última, igual `sessionValue`) e o total = preço do pacote + outros serviços + extra − desconto.

- [ ] Step 1: testes (Testing Library, molde do arquivo atual): tocar no selo marca `aria-pressed=true`, marca o serviço e o rodapé mostra "1 serviço + pacote" e "R$ 150,00"; tocar de novo desmarca; desmarcar o serviço tira o pacote (Review Focus 5); a folha de venda não abre.
- [ ] Step 2: FAIL. - [ ] Step 3: implementar conforme tela 1 da prancha ("Levar o pacote · nome · N sessões · R$", roxo cheio quando marcado). - [ ] Step 4: `pnpm vitest run tests/unit/booking-package-offer.test.tsx` → PASS.
- [ ] Step 5: commit `feat(agendar): pacote à venda escolhido como serviço`.

### Task 7: Conferir com "Pagamento do pacote"

**Files:**
- Create: `src/features/appointments/PackagePaySheet.tsx`
- Modify: `src/features/appointments/BookingSteps.tsx` (Conferir: linhas do pacote, `OptionButton` "Pagamento do pacote", envio de `packageSale` no FormData, toast de sucesso), `src/features/payments/link-schedule.ts` (atalho "Dia do atendimento" se ainda não houver)
- Test: `tests/unit/package-pay-sheet.test.tsx`

**Interfaces:**
- Consumes: `PackageSalePlan` (Task 5), `suggestedDeposit` e `depositPct` (já no BookingSteps), `linkOptions`/`LINK_HOURS`.
- Produces: `<PackagePaySheet open onOpenChange totalCents depositPct canLink receiving apptDate value onSave />` com `value/onSave: PackageSalePlan`; `receiving: "mercadopago" | "pix_key"`; `canLink=false` esconde "Mandar link" e "Agendar um dia" e mostra "Para mandar link, conecte o Mercado Pago em Pagamentos." (ou "O cliente não tem WhatsApp." sem telefone).
- Padrão: `mode "full"`, `via` = `"link"` se `canLink`, senão `"paid"` com `method "pix"`. Linha do recebimento sempre visível quando há link ("Recebe pelo Mercado Pago"; sem MP e sinal pedido: "Recebe na chave Pix").

- [ ] Step 1: testes: abre em "Tudo agora" com R$ 150,00; "Sinal + restante" sugere 30% (4500) e mostra restante 10500; sinal 15000 desabilita Pronto; `canLink=false` não mostra "Mandar link"; mostra "Recebe pelo Mercado Pago".
- [ ] Step 2: FAIL. - [ ] Step 3: implementar conforme telas 2-5 da prancha. - [ ] Step 4: `pnpm vitest run tests/unit/package-pay-sheet.test.tsx tests/unit/booking-package-offer.test.tsx` → PASS.
- [ ] Step 5: commit `feat(agendar): pagamento do pacote no Conferir`.

### Task 8: Restante à vista na carteira, Planos e cartão

**Files:**
- Modify: `src/features/wallet/ui/PackagePayBadge.tsx` (estado "R$ X a receber", "Link do restante agendado/vencido", ações "Restante recebido" com forma e "Mandar link do restante" via `packageBalanceAction`), `src/features/wallet/ClientWallet.tsx`, `src/features/wallet/SoldPackages.tsx`, `src/app/(app)/planos/page.tsx` (passar `balanceCents`, `balanceLinkAt`, `balanceLinkExpired`), `src/features/wallet/packages.ts` (`listSoldPackages` com os mesmos campos), selo do pacote no cartão do horário (`sessionUseSql` ganha `'due', cp.balance_cents` e o selo "Pelo pacote" mostra "· R$ X a receber")
- Test: `tests/unit/package-pay-badge.test.tsx`

- [ ] Step 1: testes do badge: pacote ativo com `balanceCents` 10500 mostra "R$ 105,00 a receber" e os dois botões; sem MP só "Restante recebido".
- [ ] Step 2: FAIL. - [ ] Step 3: implementar. - [ ] Step 4: testes + `pnpm typecheck && pnpm lint` → PASS.
- [ ] Step 5: commit `feat(pacotes): restante a receber na carteira, Planos e cartão`.

### Task 9: Fecho

- [ ] `pnpm typecheck && pnpm lint && pnpm test` (com `DATABASE_URL`) verdes.
- [ ] Atualizar `docs/modulos/carteira.md` (seção nova "Pacote como serviço no agendar (10/12, migration 0133)") e `docs/modulos/agenda.md` (passo Qual serviço/Conferir); registrar a decisão em `docs/decisoes/` (arquivo novo `pacote-no-agendar.md` + linha no README).
- [ ] `graphify update .` (se o comando existir na nuvem).
- [ ] Commit `docs: pacote como serviço no agendar`.
