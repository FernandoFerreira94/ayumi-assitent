# Pago indevido em horário futuro e link do sinal no Pix próprio: plano

> **Para quem executa:** use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Passos com checkbox (`- [ ]`). Execução em Sonnet, no PC, só em banco de teste (`DATABASE_URL` local terminado em `_test`; nunca o `.env.local`, que aponta para produção).

**Goal:** um horário futuro nunca vira "Concluído"/"Pago no atendimento", e o "Mandar novo link" deixa de falhar mudo quando o estabelecimento recebe o sinal pelo Pix próprio.

**Architecture:** a regra "concluir só a partir do início" (igual à da falta) vira função pura em `no-show.ts`, usada pela tela e pelo servidor (`setStatus`). O selo de pagamento passa a ignorar "concluído" de horário futuro. No lado do sinal, o quadro do Mercado Pago só aparece se o modo atual é Mercado Pago (ou se já foi pago), trocar para Pix cancela as cobranças abertas e os erros ganham texto próprio.

**Tech Stack:** Next.js, Drizzle/Postgres, Vitest (`npm test`; testes de banco em `tests/db`, puros em `tests/unit`).

**Spec:** pedido do usuário na thread (06/12/2026, print Colinas OS) + proposta aprovada com "ok" no mesmo dia. Causas achadas: `AppointmentCard.tsx` troca "Confirmar" por "Concluir" num horário confirmado futuro; `setStatus` (`features/appointments/core.ts`) aceita `done` antes do início; `OnlineDepositStatus` chama `resendDepositLinkAction`, que devolve `VALIDATION` ("Confira os campos destacados.") quando `openCharge` retorna null (modo Pix próprio ou horário fora de LIVE).

## Global Constraints

- Português BR em todo texto de tela; termos neutros ("o cliente"), "responsável".
- Nada de página nova para ação: tudo em diálogo/sheet/toast. Visual leve: não adicionar quadros novos.
- Sem migration (próxima livre seria 0092; este plano não precisa).
- Sistema só informa no WhatsApp; não mudar textos de mensagem.
- Ler `AGENTS.md` e a ficha `docs/modulos/agenda.md` antes; ao final atualizar a ficha (Task 7).
- Nunca ler nem escrever em produção.

## Arquivos

- Modify: `src/features/appointments/no-show.ts` (`canConclude`)
- Create: `src/features/appointments/main-action.ts` (qual botão principal o cartão mostra)
- Modify: `src/features/appointments/core.ts` (`setStatus` trava)
- Modify: `src/lib/errors.ts` (3 códigos novos)
- Modify: `src/features/appointments/payment.ts` (selo ignora concluído futuro)
- Modify: `src/features/appointments/AppointmentCard.tsx` (botão principal, "Reabrir horário")
- Modify: `src/features/payments/charge-actions.ts`, `accounts.ts`, `actions.ts` (modo Pix)
- Create tests: `tests/unit/conclude-rule.test.ts`, `tests/unit/main-action.test.ts`, `tests/unit/payment-future-done.test.ts`, `tests/db/conclude-guard.test.ts`, `tests/db/deposit-pix-mode.test.ts`, `tests/db/agenda-scenarios.test.ts`
- Modify: `docs/modulos/agenda.md`

---

### Task 1: Concluir só a partir do início (servidor)

**Files:** Modify `no-show.ts`, `core.ts` (função `setStatus`, ~linha 271), `errors.ts`. Test: `tests/unit/conclude-rule.test.ts`, `tests/db/conclude-guard.test.ts`.

**Produces:** `canConclude(startsAt: Date, now?: Date): boolean`; código de erro `DONE_TOO_EARLY`.

- [ ] **Step 1: teste puro falhando** `tests/unit/conclude-rule.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { canConclude } from "@/features/appointments/no-show";

describe("canConclude", () => {
  const start = new Date("2030-04-10T13:00:00Z");
  it("não conclui antes do início", () => {
    expect(canConclude(start, new Date("2030-04-10T12:59:59Z"))).toBe(false);
  });
  it("conclui a partir do início", () => {
    expect(canConclude(start, start)).toBe(true);
    expect(canConclude(start, new Date("2030-04-10T15:00:00Z"))).toBe(true);
  });
});
```

- [ ] **Step 2:** `npx vitest run tests/unit/conclude-rule.test.ts` → FALHA (`canConclude` não existe).

- [ ] **Step 3: implementar.** Em `no-show.ts`, abaixo de `canMarkNoShow`:

```ts
/** Concluir só vale a partir do horário de início (mesma regra da falta): não se conclui o que não aconteceu. */
export const canConclude = (startsAt: Date, now: Date = new Date()) => startsAt.getTime() <= now.getTime();
```

Em `errors.ts`, depois de `NO_SHOW_TOO_EARLY`:

```ts
  DONE_TOO_EARLY: "Só dá para concluir depois que o atendimento começa.",
  PAY_LINK_OFF: "Este estabelecimento recebe o sinal pelo Pix próprio. Use Cobrar sinal em Mensagens.",
  PAY_LINK_CLOSED: "Esse horário não aceita mais link de pagamento (já passou, foi cancelado ou o sinal já está pago).",
```

Em `core.ts`, importar `canConclude` junto de `canMarkNoShow` e, logo abaixo da trava do `no_show` em `setStatus`:

```ts
  // Concluir também só depois do início: um horário futuro "concluído" aparecia como "Pago no atendimento"
  if (status === "done" && !canConclude(before.startsAt, now)) return fail("DONE_TOO_EARLY");
```

- [ ] **Step 4: teste de banco** `tests/db/conclude-guard.test.ts` (mesmo padrão de `tests/db/auto-done.test.ts`: `truncate tenants cascade`, tenant/serviço/cliente, `appt(h)` com `starts_at = now + h h`):

```ts
// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("trava de concluir horário futuro (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string;
  const now = new Date();
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000);
  const appt = async (h: number, status = "confirmed") =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${C},${S},${at(h).toISOString()},${at(h + 1).toISOString()},8000,${status}) returning id`
    )[0].id as string;
  const statusOf = async (id: string) => (await admin`select status from appointments where id = ${id}`)[0].status;
  const set = async (id: string, status: "done" | "confirmed") => {
    const { withTenant } = await import("@/db/client");
    const core = await import("@/features/appointments/core");
    return withTenant(T, (tx) => core.setStatus(tx, id, status, now));
  };

  beforeAll(async () => {
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Trava') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Esmaltação',60,8000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Souza','+5511977770002') returning id`;
  });
  afterAll(async () => admin.end());

  it("recusa concluir horário futuro e não muda o status", async () => {
    const id = await appt(48);
    expect(await set(id, "done")).toMatchObject({ ok: false, code: "DONE_TOO_EARLY" });
    expect(await statusOf(id)).toBe("confirmed");
  });

  it("conclui horário que já começou", async () => {
    const id = await appt(-3);
    expect(await set(id, "done")).toMatchObject({ ok: true });
    expect(await statusOf(id)).toBe("done");
  });
});
```

- [ ] **Step 5:** `DATABASE_URL=<banco _test> npx vitest run tests/unit/conclude-rule.test.ts tests/db/conclude-guard.test.ts` → PASSA.
- [ ] **Step 6: commit** `fix(agenda): só conclui horário que já começou (servidor)`.

---

### Task 2: Botão principal do cartão sem "Concluir" antes da hora

**Files:** Create `main-action.ts`; Modify `AppointmentCard.tsx`. Test: `tests/unit/main-action.test.ts`.

**Consumes:** `canConclude` (Task 1). **Produces:** `mainAction({status, past, startsAt, now}): "confirm" | "conclude" | null`.

Regras (preservam o que existe, só tiram o "Concluir" do futuro): não aberto → `null`; aguardando/quer remarcar e não `past` → `"confirm"`; `past` ou já começou → `"conclude"`; confirmado futuro → `null`.

- [ ] **Step 1: teste falhando**

```ts
import { describe, expect, it } from "vitest";
import { mainAction } from "@/features/appointments/main-action";

const startsAt = new Date("2030-04-10T13:00:00Z");
const before = new Date("2030-04-09T13:00:00Z");
const after = new Date("2030-04-10T14:00:00Z");

describe("mainAction", () => {
  it("confirmado e futuro: sem botão principal (era o 'Concluir' indevido)", () => {
    expect(mainAction({ status: "confirmed", past: false, startsAt, now: before })).toBeNull();
  });
  it("confirmado que já começou: Concluir", () => {
    expect(mainAction({ status: "confirmed", past: false, startsAt, now: after })).toBe("conclude");
  });
  it("aguardando ou quer remarcar, fora de Pendências: Confirmar", () => {
    expect(mainAction({ status: "pending_confirmation", past: false, startsAt, now: before })).toBe("confirm");
    expect(mainAction({ status: "reschedule_requested", past: false, startsAt, now: before })).toBe("confirm");
  });
  it("em Pendências (past): Concluir mesmo sem confirmação", () => {
    expect(mainAction({ status: "pending_confirmation", past: true, startsAt, now: after })).toBe("conclude");
  });
  it("fechado: nada", () => {
    for (const status of ["done", "cancelled", "no_show"] as const)
      expect(mainAction({ status, past: false, startsAt, now: after })).toBeNull();
  });
});
```

- [ ] **Step 2:** rodar → FALHA (módulo não existe).
- [ ] **Step 3: implementar** `src/features/appointments/main-action.ts`

```ts
import { canConclude } from "./no-show";
import type { Status } from "./schema";

export type MainAction = "confirm" | "conclude" | null;

/** Ação grande do cartão. "Concluir" só depois do início (ou em Pendências); confirmado futuro não tem. */
export function mainAction(a: { status: Status; past: boolean; startsAt: Date; now: Date }): MainAction {
  const open = a.status === "pending_confirmation" || a.status === "confirmed" || a.status === "reschedule_requested";
  if (!open) return null;
  if (a.status !== "confirmed" && !a.past) return "confirm";
  return a.past || canConclude(a.startsAt, a.now) ? "conclude" : null;
}
```

- [ ] **Step 4: usar no cartão.** Em `AppointmentCard.tsx`: importar `mainAction`; depois de `const noShowOk = ...` (o estado `now` já existe e liga sozinho na hora do início):

```ts
  const action = mainAction({ status, past, startsAt, now: new Date(now) });
```

Trocar o bloco `{open ? ( status !== "confirmed" && !past ? <button…Confirmar…> : <button…Concluir…> ) : null}` por:

```tsx
      {action === "confirm" ? (
        <button type="button" disabled={pending} onClick={() => change("confirmed")} className={`${btn} btn-tint w-full`}>
          <Icon name="check" size={18} />
          {busy === "confirmed" ? "Confirmando…" : "Confirmar"}
        </button>
      ) : action === "conclude" ? (
        <button type="button" disabled={pending} onClick={() => change("done", status)} className={`${btn} btn-tint w-full`}>
          <Icon name="checkCircle" size={18} />
          {busy === "done" ? "Salvando…" : "Concluir"}
        </button>
      ) : null}
```

(manter os mesmos `className`, ícones e textos que já estão no arquivo; só muda a condição.)

- [ ] **Step 5:** `npx vitest run tests/unit/main-action.test.ts` → PASSA; `npx tsc --noEmit` limpo.
- [ ] **Step 6: commit** `fix(agenda): cartão não oferece Concluir antes do horário`.

---

### Task 3: Selo não diz "pago" em concluído futuro + "Reabrir horário"

**Files:** Modify `payment.ts`, `AppointmentCard.tsx`. Test: `tests/unit/payment-future-done.test.ts`.

Horários já concluídos por engano (como o da Colinas OS) continuam existindo: o selo deixa de afirmar pago e o cartão ganha uma saída.

- [ ] **Step 1: teste falhando**

```ts
import { describe, expect, it } from "vitest";
import { paymentState, paymentView } from "@/features/appointments/payment";

const now = new Date("2030-04-09T12:00:00Z");
const future = new Date("2030-04-10T13:00:00Z");
const past = new Date("2030-04-08T13:00:00Z");
const base = { paidAt: null, status: "done", priceCents: 8900, paidCents: 0 };

describe("selo de pagamento x horário", () => {
  it("concluído de horário futuro NÃO é 'pago no atendimento'", () => {
    expect(paymentState({ ...base, startsAt: future, now })).toBe("unpaid");
    expect(paymentView({ ...base, startsAt: future, now, paymentMethod: null }).label).toBe("A pagar");
  });
  it("concluído que já aconteceu continua 'pago no atendimento'", () => {
    expect(paymentState({ ...base, startsAt: past, now })).toBe("on_service");
  });
  it("pagamento real marcado antes continua valendo em horário futuro", () => {
    expect(paymentState({ ...base, status: "confirmed", paidAt: new Date("2030-04-09T10:00:00Z"), startsAt: future, now })).toBe("advance");
  });
});
```

- [ ] **Step 2:** rodar → FALHA (`now` é ignorado, devolve `on_service`).
- [ ] **Step 3: implementar** em `payment.ts`: adicionar `now?: Date` ao parâmetro de `paymentState` e de `paymentView` (repassar em `paymentView` para `paymentState({ ...a })`, que já recebe `a` inteiro) e trocar a linha do `done`:

```ts
  // Concluído só conta como "pago no atendimento" se o atendimento já começou (concluído por engano no futuro não)
  if (a.status === "done" && a.startsAt.getTime() <= (a.now ?? new Date()).getTime()) return "on_service";
```

Em `paymentView`, o cálculo `full` usa `state` (continua certo).

- [ ] **Step 4: "Reabrir horário".** Em `AppointmentCard.tsx`, dentro do bloco `open || status === "done"`, logo abaixo do título "Trocar status" e antes do `grid grid-cols-2`:

```tsx
          {status === "done" && startMs > now ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => change("confirmed", "done")}
              className={`${btn} btn-tint w-full`}
            >
              <Icon name="undo" size={18} />
              {busy === "confirmed" ? "Reabrindo…" : "Reabrir horário"}
            </button>
          ) : null}
```

Se o ícone `undo` não existir em `components/ui/Icon`, usar o ícone `check` já usado no "Confirmar". `change("confirmed", ...)` sai de concluído pelo `setStatus`, que já anula a baixa automática ("saída de concluído").

- [ ] **Step 5:** `npx vitest run tests/unit/payment-future-done.test.ts` + `npx vitest run tests/unit` → PASSA; `npx tsc --noEmit`.
- [ ] **Step 6: commit** `fix(agenda): concluído de horário futuro não aparece como pago; botão Reabrir horário`.

---

### Task 4: Link do sinal no Pix próprio (servidor)

**Files:** Modify `charge-actions.ts`, `accounts.ts`, `actions.ts` (em `features/payments`). Test: `tests/db/deposit-pix-mode.test.ts`.

**Consumes:** códigos `PAY_LINK_OFF`, `PAY_LINK_CLOSED` (Task 1). **Produces:** `cancelOpenCharges(tx, tenantId)` em `accounts.ts`.

- [ ] **Step 1: teste de banco falhando** (padrão de `tests/db/payments-balance.test.ts`: mock do WhatsApp e de `@/lib/tenant`, `process.env.MP_ENABLED = "true"` no `beforeAll`, tenant `deposit_mode='mercadopago'` com `payment_accounts`). Casos:

```ts
  it("Pix próprio: 'Mandar novo link' diz o motivo e não manda nada", async () => {
    const id = await appt(); // confirmado, sinal pedido, futuro
    await admin`update tenants set deposit_mode = 'pix_key'`;
    const r = await act.resendDepositLinkAction(id);
    expect(r).toMatchObject({ ok: false, code: "PAY_LINK_OFF" });
    expect(sent).toHaveLength(0);
  });

  it("Pix próprio: o quadro do Mercado Pago some, mas o pago continua visível", async () => {
    const id = await appt();
    const ch = await withTenant(T, (tx) => chmod.openCharge(tx, id, now));
    expect(await act.onlineChargeAction(id)).not.toBeNull();
    await admin`update tenants set deposit_mode = 'pix_key'`;
    expect(await act.onlineChargeAction(id)).toBeNull();
    await admin`update payments_online set status = 'paid', paid_at = ${now} where id = ${ch!.id}`;
    expect(await act.onlineChargeAction(id)).toMatchObject({ state: "paid" });
  });

  it("Mercado Pago, mas horário concluído: motivo 'fechado', não erro genérico", async () => {
    const id = await appt("2030-04-10 13:00Z", "done");
    expect(await act.resendDepositLinkAction(id)).toMatchObject({ ok: false, code: "PAY_LINK_CLOSED" });
  });

  it("trocar para Pix cancela as cobranças abertas", async () => {
    const id = await appt();
    await withTenant(T, (tx) => chmod.openCharge(tx, id, now));
    await withTenant(T, (tx) => acc.cancelOpenCharges(tx, T));
    const [c] = await admin`select status from payments_online where appointment_id = ${id}`;
    expect(c.status).toBe("cancelled");
  });
```

(`now = new Date("2030-04-01T12:00:00Z")`, `chmod = await import("@/features/payments/charges")`, `acc = await import("@/features/payments/accounts")`, `appt` igual ao do arquivo balance.)

- [ ] **Step 2:** rodar → FALHA.
- [ ] **Step 3: implementar.**

`charge-actions.ts`, em `sendPayLink`, incluir o modo na busca do tenant e checar antes do WhatsApp:

```ts
    const [t] = await getDb()
      .select({ instance: tenants.whatsappInstance, mode: tenants.depositMode })
      .from(tenants)
      .where(eq(tenants.id, tenantId));
    if (t?.mode !== "mercadopago") return fail("PAY_LINK_OFF");
```

e trocar `if (!out) return fail("VALIDATION", "charge");` por `if (!out) return fail("PAY_LINK_CLOSED");`.

Em `onlineChargeAction`, depois de `if (!c) return null;`:

```ts
  // Pix próprio: o quadro do Mercado Pago não vale mais (só o que já foi pago continua no histórico do horário)
  const [t] = await getDb().select({ mode: tenants.depositMode }).from(tenants).where(eq(tenants.id, tenantId));
  if (t?.mode !== "mercadopago" && c.status !== "paid") return null;
```

`accounts.ts` (importar `and` de drizzle-orm e `paymentsOnline` do schema se faltar):

```ts
/** Voltou ao Pix próprio: os links do Mercado Pago ainda abertos deixam de valer. */
export async function cancelOpenCharges(tx: Tx, tenantId: string): Promise<void> {
  await tx
    .update(paymentsOnline)
    .set({ status: "cancelled" })
    .where(and(eq(paymentsOnline.tenantId, tenantId), eq(paymentsOnline.status, "open")));
}
```

Chamar em `fallBackToPixKey` (antes do update do modo) e em `actions.ts`, no ramo que grava o modo: `if (mode === "pix_key") await cancelOpenCharges(tx, tenantId);` antes do `update(tenants)`.

- [ ] **Step 4:** `DATABASE_URL=<banco _test> npx vitest run tests/db/deposit-pix-mode.test.ts tests/db/payments-balance.test.ts tests/db/payments-charges.test.ts tests/db/payment-accounts.test.ts` → PASSA (os existentes não podem quebrar).
- [ ] **Step 5: commit** `fix(sinal): Pix próprio não mostra nem dispara link do Mercado Pago; erros com motivo`.

---

### Task 5: Quadro do sinal sem ação em horário fechado

**Files:** Modify `AppointmentCard.tsx` (condição que renderiza `OnlineDepositStatus`, ~linha 232).

Hoje o quadro aparece com "Mandar novo link" também para concluído sem sinal (`status === "done" && on_service`). Regra: o botão de reenviar só existe com horário aberto (`open`). Concluído mostra só o histórico (pago/vencido), sem botão.

- [ ] **Step 1:** em `OnlineDepositStatus.tsx` adicionar prop `canSend?: boolean` (padrão `true`); em `OnlineDepositView`, passar `canSend` e só renderizar o `<button>` e a frase "O horário continua na agenda…" quando `canSend`. No cartão: `<OnlineDepositStatus appointmentId={id} canSend={open} onPaid={...} />`.
- [ ] **Step 2: teste puro** `tests/unit/online-deposit-view.test.tsx` renderizando `OnlineDepositView` (padrão de `tests/unit/adaptive-sheet.test.tsx`) com `c={{kind:"deposit",state:"expired",method:null,amountCents:3000,link:null,paidLabel:null,expiresLabel:"04/12 20:28"}}`: com `canSend` falso não existe botão "Mandar novo link"; verdadeiro, existe.
- [ ] **Step 3:** rodar, `npx tsc --noEmit`, commit `fix(sinal): sem botão de novo link em horário fechado`.

---

### Task 6: Matriz de cenários da agenda (teste + mapa)

**Files:** Create `tests/db/agenda-scenarios.test.ts`. Mesmo padrão dos testes de banco acima (mock de `@/lib/tenant`, `truncate tenants cascade` no `beforeEach`, `now` fixo quando a função aceita, senão relativo a `new Date()`).

Cenários (cada um um `it`, nomeado pela linha da matriz):

| # | Cenário | Esperado |
|---|---------|----------|
| 1 | Futuro confirmado, Concluir | `DONE_TOO_EARLY`, status segue `confirmed` |
| 2 | Futuro, Faltou | `NO_SHOW_TOO_EARLY` |
| 3 | Passado confirmado, Concluir | ok, `paymentView.state = on_service` |
| 4 | Passado já concluído pelo sistema (`autoConcludePast`) | `auto_done_at` preenchido, selo `on_service` |
| 5 | Futuro com sinal pedido, nada pago | `paymentView.state = deposit_requested` |
| 6 | Futuro com sinal parcial pago | `deposit` |
| 7 | MP: sinal vencido | `onlineChargeAction.state = expired`, horário continua `confirmed` |
| 8 | MP: sinal pago | `paid` + horário confirmado |
| 9 | Pix próprio com cobrança antiga aberta | `onlineChargeAction = null` |
| 10 | Remarcar concluído para o futuro (`moveAppointment` com aviso `now`) | volta a `pending_confirmation`, baixa automática anulada |
| 11 | Cancelar futuro com sinal pago | status `cancelled` (anotar no teste o destino do sinal: crédito ou retido, conforme `Outcome`) |
| 12 | Faltou após a hora, com sinal pago | status `no_show`, sinal fica (`retained`) |

- [ ] **Step 1:** escrever os 12 testes com asserts exatos nas funções públicas (`setStatus`, `autoConcludePast`, `moveAppointment`, `recordPayment`, `paymentView`, `onlineChargeAction`), usando os mesmos helpers de inserção dos testes citados.
- [ ] **Step 2:** rodar. Onde o comportamento real divergir da coluna "Esperado" acima, **não** ajustar o teste em silêncio: se for bug claro e pequeno, corrigir no código com commit próprio; se for decisão de produto (ex.: destino do sinal ao cancelar), deixar o teste documentando o comportamento atual e listar a divergência no PR para o usuário decidir.
- [ ] **Step 3: commit** `test(agenda): matriz de cenários de horário x pagamento x sinal`.

---

### Task 7: Documentar e entregar

- [ ] **Step 1:** em `docs/modulos/agenda.md`, seção "Fluxo" ou nova "Regras de tempo e pagamento": concluir e faltar só a partir do início (`canConclude`/`canMarkNoShow`, `DONE_TOO_EARLY`/`NO_SHOW_TOO_EARLY`); selo "Pago no atendimento" só em concluído já iniciado; botão "Reabrir horário" em concluído futuro; a matriz da Task 6 resumida; no sinal, quadro do MP só no modo Mercado Pago (ou pago), Pix próprio usa "Cobrar sinal" em Mensagens, erros `PAY_LINK_OFF`/`PAY_LINK_CLOSED`, trocar para Pix cancela links abertos. Ajustar a ficha de pagamentos (`docs/modulos/carteira.md` ou a de payments, a que citar `OnlineDepositStatus`) com uma linha.
- [ ] **Step 2:** `npm test` (unit + db no banco `_test`), `npx tsc --noEmit`, `npm run lint`: tudo verde. Rodar só os que falharem ao corrigir.
- [ ] **Step 3:** branch `claude/pago-indevido-sinal-pix`, PR em rascunho com a lista de divergências da Task 6, depois de CI verde marcar pronto, mergear e apagar a branch (autorizado pelo usuário); redeploy é automático.
- [ ] **Step 4:** avisar o usuário: o horário da Colinas OS já está concluído em produção e continua assim; abrir o cartão e tocar **Reabrir horário** resolve (não alterei produção).

## Self-review

- Pedido 1 (marcar pago antes da hora, concluído antes da hora, listagem mostrando pago para futuros): Tasks 1, 2, 3. A listagem de Agendamentos usa o mesmo `paymentView`, então herda a correção da Task 3 (verificar na execução se `app/(app)/agendamentos` chama `paymentView` sem `now`: o padrão é `new Date()`, serve).
- Pedido 2 (link no Pix próprio): Tasks 4 e 5.
- Pedido 3 (cenários): Task 6 e documentação na Task 7.
- Nomes consistentes: `canConclude`, `mainAction`, `cancelOpenCharges`, `DONE_TOO_EARLY`, `PAY_LINK_OFF`, `PAY_LINK_CLOSED`.
- Fora de escopo: financeiro contar concluído futuro legado (some com "Reabrir horário"), nova tela de cobrança no Pix.
