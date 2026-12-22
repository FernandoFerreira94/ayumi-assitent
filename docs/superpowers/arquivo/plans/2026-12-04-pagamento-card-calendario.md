# Pagamento no card do calendário · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o card do agendamento na grade do dia mostra se já pagou e quanto (pago tudo ✓ verde; sinal "R$ 30,00 de 120").

**Architecture:** regra pura nova `cardPayment(view, priceCents)` em `src/features/appointments/card-payment.ts` decide selo, linha de baixo e texto do leitor de tela a partir do `PaymentView` que já chega em `AgendaDay`. `AgendaDay` só renderiza o resultado; CSS novo `.ag-pay` em `globals.css`. Sem banco.

**Tech Stack:** Next.js 16, React, TypeScript, Vitest, Playwright, CSS em `src/app/globals.css`.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-04-pagamento-card-calendario-design.md` (copiar de /mnt/project-files/calendario-pagamento/ ou do anexo da thread) + prancha `C:\Users\ferna\Desktop\WebCode\Projetos\bubbly\prancha-pagamento-calendario.html` (visual de referência: cores, tamanhos).

## Global Constraints
- Nunca tocar produção; `.env.local` aponta para produção: testes de banco/e2e só com Postgres local `_test` (docker).
- Sem migration.
- Textos exatos: "Sinal pago", "falta R$ X", "Pago", "de 120". Moeda via `formatBRL` existente.
- Cores só com tokens existentes (`--ok`, `--ok-bg`, `--muted`), fonte do card (11px selo, 10px "de 120").
- Sinal pedido (`deposit_requested`) e `unpaid`: card idêntico ao de hoje.
- Atualizar `docs/modulos/agenda.md` (seção nova curta "Pagamento no card do dia (04/12)").

## Review Focus
- `on_service` (concluído sem marcação): selo ✓ com o preço, `.sub` "Pago" (sem forma).
- Pago com `paidCents` > preço (crédito/edição baixou valor): selo mostra o preço, não o pago.
- Total com centavos: "de 120,50"; total inteiro: "de 120"; milhar: "de 1.200".
- Preço 0 (serviço grátis) sem pagamento: estado `unpaid` → igual a hoje (nenhum selo verde).
- Card `tight` com chip "Pendente" + selo de sinal não estoura a largura (texto do nome corta com reticências).

---

### Task 1: regra pura `cardPayment`

**Files:**
- Create: `src/features/appointments/card-payment.ts`
- Test: `tests/unit/card-payment.test.ts`

**Interfaces:**
- Consumes: `PaymentView` de `./payment`, `formatBRL` de `@/lib/dates`, `METHOD_LABEL`.
- Produces:
```ts
export type CardPayment = {
  kind: "paid" | "deposit";
  /** "R$ 80,00" (paid) ou "R$ 30,00" (deposit) */
  amount: string;
  /** só deposit: "de 120" */
  of: string | null;
  /** linha de baixo: "Pago · Pix" | "Pago" | "falta R$ 90,00" (com o rótulo forte à parte) */
  strong: "Pago" | "Sinal pago";
  rest: string | null; // "Pix" | "falta R$ 90,00" | null
  /** sufixo do aria-label: ", pago" | ", sinal de R$ 30,00 pago, falta R$ 90,00" */
  aria: string;
};
export function cardPayment(view: PaymentView, priceCents: number): CardPayment | null;
export function shortTotal(cents: number): string; // 12000 -> "120", 12050 -> "120,50", 120000 -> "1.200"
```

- [ ] **Step 1: testes que falham** (`tests/unit/card-payment.test.ts`), montando `PaymentView` com `paymentView(...)` como em `tests/unit/payment.test.ts`:
  - paid com pix, preço 8000 → `{kind:"paid", amount: formatBRL(8000), of:null, strong:"Pago", rest:"Pix", aria:", pago"}`.
  - advance sem forma → `rest: null`.
  - on_service (status done, sem paidAt) → kind "paid", amount = formatBRL(preço), rest null.
  - paid com paidCents 9000 e preço 8000 → amount formatBRL(8000).
  - deposit paidCents 3000, preço 12000 → `{kind:"deposit", amount: formatBRL(3000), of:"de 120", strong:"Sinal pago", rest:"falta " + formatBRL(9000), aria: ", sinal de " + formatBRL(3000) + " pago, falta " + formatBRL(9000)}`.
  - unpaid → null; deposit_requested → null; preço 0 unpaid → null.
  - `shortTotal(12000)` "120", `shortTotal(12050)` "120,50", `shortTotal(120000)` "1.200".
- [ ] **Step 2:** `npx vitest run tests/unit/card-payment.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** implementar. `rest` do pago = `METHOD_LABEL[view.method]` ou null. Valores em `formatBRL`; cuidado com o espaço que `formatBRL` usa (comparar com o retorno dele nos testes, não com string literal).
- [ ] **Step 4:** teste passa.
- [ ] **Step 5:** commit `feat: regra do selo de pagamento no card do dia`.

### Task 2: selo e linha no card da grade (`AgendaDay`) + CSS

**Files:**
- Modify: `src/features/appointments/AgendaDay.tsx` (bloco `appts.map`, ~linhas 571-640: `<i>{a.price}</i>`, `.sub`, `aria-label`)
- Modify: `src/features/appointments/DaySchedule.tsx` só se precisar passar `priceCents` (hoje `price` vem formatado; adicionar `priceCents: number` em `AgendaAppointment` e preencher em `DaySchedule` e em qualquer outro lugar que monte `AgendaAppointment` — procurar com `grep -rn "payment: paymentView" src`)
- Modify: `src/app/globals.css` (perto de `.ag-ev .row i`, ~linha 2236)
- Test: `tests/e2e/agenda-dia.spec.ts` ou `tests/e2e/pagamento.spec.ts` (o que já marca pago/sinal)

**Interfaces:**
- Consumes: `cardPayment`, `CardPayment` (Task 1).

- [ ] **Step 1: e2e que falha**: no spec que já cria agendamento com sinal / marca pago, abrir o dia e esperar no card (`[data-appointment="<id>"]` ou pelo nome) `.ag-pay[data-pay="deposit"]` com texto contendo "de " e `.sub` contendo "Sinal pago"; após marcar pago tudo, `.ag-pay[data-pay="paid"]`. Card sem pagamento: nenhum `.ag-pay`.
- [ ] **Step 2:** rodar o spec (Postgres `_test`, `--project=iphone-15 --trace off`) → FAIL.
- [ ] **Step 3:** render: se `cardPayment` != null, no lugar do `<i>` renderizar `<em className="ag-pay" data-pay={kind}>` com ícone ✓ (mesmo SVG do `.ag-st` ok) só no paid, `amount`, e `<small>{of}</small>` no deposit. `.sub` (só quando já aparece, ≥45 min): com pagamento = `<span className="ok">{strong}</span>` + (rest ? ` · ${rest}` : "") + (≥90 min ? ` · ${clientPhone}` : ""); sem pagamento, igual a hoje. `aria-label` += `aria`.
- [ ] **Step 4:** CSS `.ag-pay` (flex none, align-self center, padding 1px 6px, radius 999px, 11px bold tabular-nums, line-height 15px), `[data-pay="paid"]` cor `--ok` fundo `--ok-bg`, `[data-pay="deposit"]` cor `--ok` fundo branco + `box-shadow: inset 0 0 0 1px var(--ok-bg)`, `small` 10px 600 `--muted`; `.ag-ev .sub .ok` cor `--ok` 700. Conferir que `.ag-ev .row b` continua cortando com reticências no `tight`.
- [ ] **Step 5:** e2e passa; `pnpm typecheck`, `pnpm lint`, `npx vitest run tests/unit/card-payment.test.ts tests/unit/payment.test.ts`.
- [ ] **Step 6:** prints iPhone 15 e desktop do dia com pago, sinal, a pagar, concluído e card de 30 min; salvar em `Projetos\bubbly\prints-pagamento-calendario\`.
- [ ] **Step 7:** atualizar `docs/modulos/agenda.md` e commit `feat: card do dia mostra pago e sinal`.
