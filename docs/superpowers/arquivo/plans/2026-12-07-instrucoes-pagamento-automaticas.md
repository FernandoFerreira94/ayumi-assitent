# Instruções de pagamento automáticas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A cliente nunca fica sem saber como pagar o sinal: o sistema detecta quando o "como pagar" não saiu ou não chegou, reenvia sozinho e avisa a responsável só quando não dá para resolver.

**Architecture:** 4 colunas novas em `appointments` guardam o estado ("pendente por falta de forma de pagar", "código Pix falhou", "reenviar", "desistiu"). `deliverBooking` e `sendDepositLinkNow` marcam o estado quando algo não sai. Uma rodada nova do worker (`sendDuePayInstructions`, no `runReminders`) reenvia reaproveitando `sendDepositLinkNow`, detecta mensagens com `delivery = failed` ou presas, limita a 3 tentativas de 5 min e avisa por push (`sendToAll`).

**Tech Stack:** Next.js, Drizzle + Postgres (RLS por `withTenant`), vitest (testes de banco em Postgres `_test`), push via `sendToAll`.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-07-nao-recebeu-instrucoes-design.md`

## Global Constraints

- pt-BR em todo texto ao usuário; a cliente nunca vê termo técnico.
- Nenhuma mensagem automática menciona SAIR (teste existente `nenhuma mensagem automática fala do SAIR`).
- Nada sai de madrugada: usar `isQuietHour` / `nextSendable` de `@/features/reminders/quiet`.
- Tentativas: no máximo 3, 5 min entre elas (`LINK_RETRY_MS`-style); só enquanto faltarem ≥ 2 h para o horário.
- **Sem forma de pagar a reserva sai normalmente**, sem a frase "Já te passo por aqui como fazer o pagamento"; a responsável recebe push; quando houver forma de pagar o sistema manda sozinho.
- Migration nova = `src/db/migrations/0112_pay_instructions.sql` (0111 já existe duas vezes; 0112 está livre) + `src/db/schema.ts`. **Não aplicar em produção sem OK do Fernando** (o deploy da Railway migra no start, então o merge só acontece com esse OK).
- Testes de banco só em Postgres local `_test` (`tests/db-guard.ts`): `$env:DATABASE_URL="postgres://postgres:postgres@localhost:54331/assist_test"; pnpm db:migrate; pnpm test`.
- Antes de encerrar: `graphify update .` e atualizar `docs/modulos/lembretes.md`.

## File Structure

- Create `src/db/migrations/0112_pay_instructions.sql` — 4 colunas + índice parcial.
- Modify `src/db/schema.ts` (~linha 258, junto de `bookingRetryAt`) — colunas no Drizzle.
- Create `src/features/messaging/pay-state.ts` — constantes, `setPayState`, `payRetryAt`, `payPush` (texto do push). Sem lógica de envio.
- Create `src/features/messaging/pay-instructions.ts` — rodada `sendDuePayInstructions`.
- Modify `src/features/reminders/text.ts` — tira "Já te passo" (`depositLines`, `depositDueLines`).
- Modify `src/features/payments/scheduled-link.ts` — `depositLinkText` sem "Já te passo"; marca `code` quando o código Pix falha; `codeFailed` no resultado.
- Modify `src/features/deposit-proofs/rules.ts` — `differenceText` sem "Já te passo".
- Modify `src/features/messaging/booking-send.ts` — marca `nopay` e `code`.
- Modify `src/features/reminders/run.ts` — chama a rodada nova.
- Tests: `tests/unit/booking-text.test.ts`, `tests/unit/deposit-due-text.test.ts`, `tests/unit/deposit-proof-rules.test.ts` (ajustar), `tests/db/pay-instructions.test.ts` (novo).

---

### Task 1: Tirar a promessa "Já te passo" dos textos

**Files:**
- Modify: `src/features/reminders/text.ts:170-187` (`depositLines`) e `:273-280` (`depositDueLines`)
- Modify: `src/features/payments/scheduled-link.ts:40-47` (`depositLinkText`)
- Modify: `src/features/deposit-proofs/rules.ts:~106` (`differenceText`)
- Test: `tests/unit/booking-text.test.ts:73`, `tests/unit/deposit-due-text.test.ts:30`, `tests/unit/deposit-proof-rules.test.ts:68`

**Interfaces:**
- Consumes: nada.
- Produces: `depositLines(...)` sem chave e sem `payUrl` devolve só a linha `Para confirmar, falta só o sinal de R$ X.`; `depositDueLines(d)` sem chave e sem `payUrl` devolve `""`; `depositDueText` não acrescenta `\n\n` quando `depositDueLines` é vazio.

- [ ] **Step 1: Ajustar os 3 testes para a regra nova (devem falhar)**

Em `tests/unit/booking-text.test.ts`, trocar a asserção da linha 73 por:

```ts
    expect(t).not.toContain("Já te passo");
    expect(t).toMatch(/falta só o sinal de R\$ [\d,]+\.$/);
```

Em `tests/unit/deposit-due-text.test.ts`, trocar a asserção da linha 30 (o `toMatch(/\n\nJá te passo ...\.$/)`) por:

```ts
    expect(t).not.toContain("Já te passo");
    expect(t.endsWith("\n")).toBe(false);
```

Em `tests/unit/deposit-proof-rules.test.ts`, trocar a linha 68 por:

```ts
    expect(differenceText(1500, 500, null)).not.toContain("Já te passo");
```

Ler cada um desses 3 blocos antes de editar: se a variável do trecho não for `t`, usar o nome real.

- [ ] **Step 2: Rodar e ver falhar**

Run: `pnpm vitest run tests/unit/booking-text.test.ts tests/unit/deposit-due-text.test.ts tests/unit/deposit-proof-rules.test.ts`
Expected: FAIL (as frases ainda existem).

- [ ] **Step 3: Implementar**

`src/features/reminders/text.ts`, em `depositLines` trocar o `return [...]` final por:

```ts
  const pix = pixKey?.trim();
  return [
    ask,
    pix ? `Pix: ${pix}` : null,
    pix && copyPaste ? "O Pix copia e cola vai na próxima mensagem." : null,
    // Sem chave, o sistema manda a forma de pagar sozinho assim que ela existir (pay-instructions); não se promete nada aqui
    pix ? "Pode me mandar o comprovante por aqui 😊" : null,
  ]
    .filter(Boolean)
    .join("\n");
```

Em `depositDueLines`:

```ts
  const pix = d.pixKey?.trim();
  return pix ? [`Pix: ${pix}`, "Depois é só mandar o comprovante por aqui."].join("\n") : "";
```

e em `depositDueText` trocar a última linha por:

```ts
  const how = a.deposit?.cents ? depositDueLines(a.deposit) : "";
  return how ? `${text}\n\n${how}` : text;
```

`src/features/payments/scheduled-link.ts`, em `depositLinkText` trocar o item `pix ? "Pode me mandar..." : "Já te passo..."` por `pix ? "Pode me mandar o comprovante por aqui 😊" : null`.

`src/features/deposit-proofs/rules.ts`: ler as linhas 90–130, trocar o ramo `"Já te passo por aqui como fazer o pagamento 😊"` por `null` (mantendo o `.filter(Boolean)` já usado ali; se não houver filtro, acrescentar).

- [ ] **Step 4: Rodar e ver passar**

Run: `pnpm vitest run tests/unit`
Expected: PASS (todos os testes unitários).

- [ ] **Step 5: Commit**

```bash
git add src/features/reminders/text.ts src/features/payments/scheduled-link.ts src/features/deposit-proofs/rules.ts tests/unit
git commit -m "fix(mensagens): tira a promessa 'já te passo como pagar' dos textos de sinal"
```

---

### Task 2: Migration e colunas de estado

**Files:**
- Create: `src/db/migrations/0112_pay_instructions.sql`
- Modify: `src/db/schema.ts` (logo após `bookingSentAt`, ~linha 260)

**Interfaces:**
- Consumes: nada.
- Produces: colunas `appointments.pay_instructions_state` (`'nopay'|'code'|'resend'|'failed'|null`), `pay_instructions_retry_at`, `pay_instructions_tries` (smallint, default 0), `pay_instructions_notified_at`; no Drizzle: `payInstructionsState`, `payInstructionsRetryAt`, `payInstructionsTries`, `payInstructionsNotifiedAt`.

- [ ] **Step 1: Criar a migration**

```sql
-- 0112 · Instruções de pagamento automáticas: o que falta entregar à cliente e quantas vezes já tentamos.
-- Só colunas novas, nullable ou com default; nada existente muda. RLS da tabela já cobre as colunas.
--   nopay  = reserva saiu sem como pagar (sem Pix nem Mercado Pago): manda sozinho quando houver
--   code   = o Pix copia e cola (2ª mensagem) não saiu
--   resend = a mensagem com o como pagar não chegou (falha ou presa): reenviar
--   failed = desistimos e avisamos a responsável (push); não tenta mais

ALTER TABLE appointments
  ADD COLUMN pay_instructions_state text
    CHECK (pay_instructions_state IN ('nopay', 'code', 'resend', 'failed')),
  ADD COLUMN pay_instructions_retry_at timestamptz,
  ADD COLUMN pay_instructions_tries smallint NOT NULL DEFAULT 0,
  ADD COLUMN pay_instructions_notified_at timestamptz;

CREATE INDEX appointments_pay_instructions_open ON appointments (pay_instructions_state)
  WHERE pay_instructions_state IN ('nopay', 'code', 'resend');
```

- [ ] **Step 2: Colunas no Drizzle**

Em `src/db/schema.ts`, depois de `bookingSentAt: ...`:

```ts
    /** Instruções de pagamento a entregar (migration 0112): nopay | code | resend | failed; null = nada pendente */
    payInstructionsState: text("pay_instructions_state").$type<"nopay" | "code" | "resend" | "failed">(),
    payInstructionsRetryAt: timestamp("pay_instructions_retry_at", { withTimezone: true }),
    payInstructionsTries: smallint("pay_instructions_tries").notNull().default(0),
    payInstructionsNotifiedAt: timestamp("pay_instructions_notified_at", { withTimezone: true }),
```

Se `smallint` não estiver importado de `drizzle-orm/pg-core` no topo do arquivo, acrescentar à importação existente.

- [ ] **Step 3: Aplicar no Postgres de teste e checar tipos**

Run: `$env:DATABASE_URL="postgres://postgres:postgres@localhost:54331/assist_test"; pnpm db:migrate; pnpm typecheck`
Expected: migration `0112` aplicada; typecheck sem erro.

- [ ] **Step 4: Commit**

```bash
git add src/db/migrations/0112_pay_instructions.sql src/db/schema.ts
git commit -m "feat(db): colunas de estado das instruções de pagamento (0112)"
```

---

### Task 3: Estado e texto do push (`pay-state.ts`)

**Files:**
- Create: `src/features/messaging/pay-state.ts`
- Test: `tests/unit/pay-push-text.test.ts`

**Interfaces:**
- Consumes: `ErrorCode` de `@/lib/errors`, `nextSendable` de `@/features/reminders/quiet`.
- Produces:
  - `PAY_RETRY_MS = 5 * 60_000`, `PAY_MAX_TRIES = 3`, `PAY_MIN_LEAD_MS = 2 * 3_600_000`, `PAY_STUCK_MS = 15 * 60_000`
  - `type PayState = "nopay" | "code" | "resend" | "failed"`
  - `setPayState(tenantId: string, appointmentId: string, state: PayState | null, opts?: { retryAt?: Date | null; tries?: number }): Promise<void>` (nunca lança)
  - `payRetryAt(now: Date): Date`
  - `payPush(code: ErrorCode | undefined, client: string, when: string): { title: string; body: string }`

- [ ] **Step 1: Teste do texto do push (falha)**

`tests/unit/pay-push-text.test.ts`:

```ts
import { describe, expect, it } from "vitest";

describe("payPush", () => {
  it("sem forma de pagar: pede para cadastrar a chave Pix", async () => {
    const { payPush } = await import("@/features/messaging/pay-state");
    const p = payPush("PAY_NO_WAY", "Maria", "qua às 14h");
    expect(p.title).toContain("Cadastre");
    expect(p.body).toContain("Maria");
    expect(p.body).toContain("chave Pix");
  });
  it("WhatsApp desconectado pede para reconectar", async () => {
    const { payPush } = await import("@/features/messaging/pay-state");
    expect(payPush("WHATSAPP_OFFLINE", "Maria", "qua").body).toContain("Reconecte");
  });
  it("número recusado pede para conferir o telefone", async () => {
    const { payPush } = await import("@/features/messaging/pay-state");
    expect(payPush("WHATSAPP_INVALID_NUMBER", "Maria", "qua").body).toContain("telefone");
  });
  it("outra causa: avisa que tentou 3 vezes e manda pelo cartão", async () => {
    const { payPush } = await import("@/features/messaging/pay-state");
    const p = payPush(undefined, "Maria", "qua");
    expect(p.body).toContain("3 vezes");
    expect(p.body).toContain("cartão do horário");
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `pnpm vitest run tests/unit/pay-push-text.test.ts`
Expected: FAIL (módulo não existe).

- [ ] **Step 3: Implementar**

`src/features/messaging/pay-state.ts`:

```ts
import "server-only";
import { eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { appointments } from "@/db/schema";
import { nextSendable } from "@/features/reminders/quiet";
import type { ErrorCode } from "@/lib/errors";
import { errCode, log } from "@/lib/log";

/** Nova tentativa de entregar o "como pagar": 5 min depois, no máximo 3 vezes, só com 2 h ou mais até o horário. */
export const PAY_RETRY_MS = 5 * 60_000;
export const PAY_MAX_TRIES = 3;
export const PAY_MIN_LEAD_MS = 2 * 3_600_000;
/** Mensagem que o WhatsApp aceitou mas não confirmou (pending/sent) há mais que isso conta como não entregue. */
export const PAY_STUCK_MS = 15 * 60_000;

/** nopay = sem como pagar ainda; code = Pix copia e cola não saiu; resend = reenviar a mensagem; failed = desistimos. */
export type PayState = "nopay" | "code" | "resend" | "failed";

/** Grava o estado das instruções de pagamento do horário. Nunca lança: o envio já aconteceu (ou falhou) antes daqui. */
export async function setPayState(
  tenantId: string,
  appointmentId: string,
  state: PayState | null,
  opts: { retryAt?: Date | null; tries?: number } = {},
): Promise<void> {
  await withTenant(tenantId, (tx) =>
    tx
      .update(appointments)
      .set({
        payInstructionsState: state,
        payInstructionsRetryAt: opts.retryAt ?? null,
        ...(opts.tries === undefined ? {} : { payInstructionsTries: opts.tries }),
      })
      .where(eq(appointments.id, appointmentId)),
  ).catch((e) => log("warn", "pay_state_mark_failed", errCode(e)));
}

export const payRetryAt = (now: Date) => nextSendable(new Date(now.getTime() + PAY_RETRY_MS));

/** Push à responsável: o que aconteceu com a cobrança desta cliente e o que fazer. */
export function payPush(code: ErrorCode | undefined, client: string, when: string): { title: string; body: string } {
  switch (code) {
    case "PAY_NO_WAY":
      return {
        title: "Cadastre como receber o sinal",
        body: `${client} reservou ${when}, mas ainda não tenho como cobrar o sinal. Cadastre a chave Pix em Ajustes que eu mando sozinho.`,
      };
    case "WHATSAPP_OFFLINE":
      return {
        title: "WhatsApp desconectado",
        body: `Não consegui mandar como pagar para ${client} (${when}). Reconecte o WhatsApp em Ajustes e mande pelo cartão do horário.`,
      };
    case "WHATSAPP_INVALID_NUMBER":
      return {
        title: "Número recusado pelo WhatsApp",
        body: `O WhatsApp não aceitou o número de ${client} (${when}). Confira o telefone e mande como pagar pelo cartão do horário.`,
      };
    default:
      return {
        title: `Não consegui mandar como pagar para ${client}`,
        body: `Tentei 3 vezes e não chegou (${when}). Mande pelo cartão do horário.`,
      };
  }
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `pnpm vitest run tests/unit/pay-push-text.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/messaging/pay-state.ts tests/unit/pay-push-text.test.ts
git commit -m "feat(mensagens): estado e texto do aviso das instruções de pagamento"
```

---

### Task 4: Marcar o estado no envio (`deliverBooking` e `sendDepositLinkNow`)

**Files:**
- Modify: `src/features/messaging/booking-send.ts:199-277`
- Modify: `src/features/payments/scheduled-link.ts:50-58` (tipo) e `:227-243` (código Pix)
- Test: `tests/db/pay-instructions.test.ts` (novo; cenários A e D abaixo)

**Interfaces:**
- Consumes: `setPayState`, `payRetryAt` de `./pay-state` (Task 3).
- Produces: `DepositLinkOutcome` ganha `codeFailed?: boolean`; depois de `sendBookingMessage` com sinal e sem como pagar, `appointments.pay_instructions_state = 'nopay'`; quando o Pix copia e cola falha (em qualquer dos dois envios), `'code'` com `pay_instructions_retry_at = payRetryAt(now)`.

- [ ] **Step 1: Criar o arquivo de teste com o cenário A e D (falham)**

`tests/db/pay-instructions.test.ts`:

```ts
// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as string[]);
const seq = vi.hoisted(() => ({ n: 0, calls: 0, failCall: 0, mode: "ok" as "ok" | "offline" }));
const pushes = vi.hoisted(() => [] as { title: string; body: string; tag?: string }[]);

vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => ({
    sendText: async (_to: string, text: string) => {
      seq.calls++;
      const port = await import("@/features/messaging/port");
      if (seq.mode === "offline") throw new port.MessagingOfflineError("off");
      if (seq.failCall && seq.calls === seq.failCall) throw new port.MessagingTransientError("503");
      sent.push(text);
      return { id: `pi${++seq.n}` };
    },
  }),
}));
vi.mock("@/features/reminders/quiet", () => ({
  isQuietHour: () => false,
  QUIET_FROM_HOUR: 21,
  QUIET_UNTIL_HOUR: 6,
  nextSendable: (t: Date) => t,
}));
vi.mock("@/features/push/core", () => ({
  sendToAll: async (_tx: unknown, _port: unknown, p: { title: string; body: string; tag?: string }) => {
    pushes.push(p);
    return { sent: 1, removed: 0, failed: 0 };
  },
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("instruções de pagamento automáticas (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string;
  const now = new Date();
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();
  const later = (min: number) => new Date(now.getTime() + min * 60_000);

  beforeAll(async () => {
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, whatsapp_instance, address_city) values ('Estúdio P', 'studio-p', 'São José dos Campos') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Maria Souza','+5511987654321') returning id`;
  });
  afterAll(async () => admin.end());
  beforeEach(async () => {
    sent.length = 0;
    pushes.length = 0;
    seq.calls = 0;
    seq.failCall = 0;
    seq.mode = "ok";
    await admin`update tenants set pix_key = null where id = ${T}`;
  });

  /** Reserva com sinal de R$ 30 pendente, `h` horas à frente. */
  const reserved = async (h: number) =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,deposit_requested_cents)
      values (${T},${C},${S},${at(h)},${at(h + 1)},10000,'pending_confirmation',3000) returning id`
    )[0].id as string;
  const state = async (id: string) =>
    (await admin`select pay_instructions_state s, pay_instructions_tries t, pay_instructions_notified_at n from appointments where id = ${id}`)[0];

  it("A: sem Pix nem Mercado Pago a reserva sai sem a promessa e fica marcada como 'nopay'", async () => {
    const { sendBookingMessage } = await import("@/features/messaging/booking-send");
    const id = await reserved(72);
    expect(await sendBookingMessage(T, id, now)).toBe("sent");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("falta só o sinal de");
    expect(sent[0]).not.toContain("Já te passo");
    expect((await state(id)).s).toBe("nopay");
  });

  it("D: o Pix copia e cola que falha fica marcado como 'code' com nova tentativa", async () => {
    const { sendBookingMessage } = await import("@/features/messaging/booking-send");
    await admin`update tenants set pix_key = 'salao@pix.com' where id = ${T}`;
    const id = await reserved(72);
    seq.failCall = 2; // a 2ª mensagem (o código) falha
    expect(await sendBookingMessage(T, id, now)).toBe("sent");
    expect(sent).toHaveLength(1);
    expect((await state(id)).s).toBe("code");
    expect((await admin`select pay_instructions_retry_at r from appointments where id = ${id}`)[0].r).not.toBeNull();
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `$env:DATABASE_URL="postgres://postgres:postgres@localhost:54331/assist_test"; pnpm vitest run tests/db/pay-instructions.test.ts`
Expected: FAIL (`state` fica `null`).

- [ ] **Step 3: Implementar em `booking-send.ts`**

Importar no topo: `import { payRetryAt, setPayState } from "./pay-state";`

Logo depois da linha `const code = left && ...` (linha ~210) acrescentar:

```ts
    // Sinal pedido, link já chegou e não há como pagar (sem Mercado Pago nem chave Pix): a reserva sai mesmo assim e
    // o worker manda a forma de pagar sozinho quando existir (pay-instructions)
    const noWay = !!left && !laterAt && !payUrl && !t?.pixKey?.trim();
```

Depois do bloco que grava a mensagem (`recordMessage` do `text`, antes do `if (code)`), acrescentar:

```ts
    if (noWay) await setPayState(tenantId, appointmentId, "nopay");
```

No `if (code) { ... }` trocar o `else console.error(... booking_pix_failed ...)` por:

```ts
      else {
        console.error(JSON.stringify({ level: "warn", msg: "booking_pix_failed", code: second.code }));
        // Só o código faltou: o worker reenvia o código, sem repetir a mensagem toda
        await setPayState(tenantId, appointmentId, "code", { retryAt: payRetryAt(now) });
      }
```

- [ ] **Step 4: Implementar em `scheduled-link.ts`**

Importar: `import { payRetryAt, setPayState } from "@/features/messaging/pay-state";`

Em `DepositLinkOutcome` acrescentar `/** O Pix copia e cola não saiu (a rodada de instruções reenvia só o código) */ codeFailed?: boolean;`.

No bloco `if (code) { ... }` (linhas ~228-242) trocar por:

```ts
    let codeFailed = false;
    if (code) {
      const second = await sendDirect(port, a.phone, code);
      if (second.ok)
        await withTenant(tenantId, (tx) =>
          recordMessage(tx, tenantId, {
            clientId: a.clientId,
            appointmentId,
            direction: "out",
            kind: "auto_reply",
            body: code,
            externalId: second.data.id,
          }),
        ).catch((e) => log("warn", "deposit_link_pix_record_failed", errCode(e)));
      else {
        log("warn", "deposit_link_pix_failed", { code: second.code });
        codeFailed = true;
        await setPayState(tenantId, appointmentId, "code", { retryAt: payRetryAt(now) });
      }
    }
    return { r: "sent", info, expiresAt: mp?.expiresAt, ...(codeFailed ? { codeFailed } : {}) };
```

(apagar o `return { r: "sent", info, expiresAt: mp?.expiresAt };` antigo logo abaixo.)

- [ ] **Step 5: Rodar e ver passar**

Run: `$env:DATABASE_URL="postgres://postgres:postgres@localhost:54331/assist_test"; pnpm vitest run tests/db/pay-instructions.test.ts tests/db/booking-first-reminder.test.ts`
Expected: PASS (inclusive o teste existente do Pix copia e cola).

- [ ] **Step 6: Commit**

```bash
git add src/features/messaging/booking-send.ts src/features/payments/scheduled-link.ts tests/db/pay-instructions.test.ts
git commit -m "feat(mensagens): marca instruções de pagamento pendentes quando o como pagar não sai"
```

---

### Task 5: Rodada do worker `sendDuePayInstructions`

**Files:**
- Create: `src/features/messaging/pay-instructions.ts`
- Modify: `src/features/reminders/run.ts:63-72`
- Test: `tests/db/pay-instructions.test.ts` (cenários B, C, E, F, G)

**Interfaces:**
- Consumes: `setPayState`, `payRetryAt`, `payPush`, `PAY_*` (Task 3); `sendDepositLinkNow(tenantId, appointmentId, now): Promise<DepositLinkOutcome>` com `codeFailed` (Task 4); `sendToAll(tx, push, payload)` de `@/features/push/core`.
- Produces: `sendDuePayInstructions(tenantId: string, now?: Date, push?: PushPort | null): Promise<{ sent: number; failed: number }>`.

Regras da rodada (nesta ordem):
1. `isQuietHour(now)` → devolve zeros.
2. **Detecta não entregues:** reservas `pending_confirmation` com sinal em aberto, `pay_instructions_state is null`, faltando ≥ 2 h, cuja última mensagem `auto_reply` enviada tem `delivery = 'failed'` (qualquer tentativa) ou `pending|sent` há mais de 15 min (só com `tries = 0`). Com `tries < 3` viram `resend`; com `tries >= 3` e `failed` viram `failed` + push (causa genérica).
3. **Processa pendentes** (`nopay|code|resend`, `retry_at` vazio ou vencido, faltando ≥ 2 h):
   - `code`: reenvia só o código Pix.
   - `nopay|resend`: `sendDepositLinkNow`.
   - Saiu → limpa o estado (`resend` soma 1 em `tries`, para o limite de 3 valer também para falhas de entrega); se o resultado trouxe `codeFailed`, o estado vira `code`.
   - `skipped` por `MESSAGE_JUST_SENT` → deixa para a próxima rodada; qualquer outro `skipped` (sem telefone, SAIR, fechado) → limpa o estado.
   - `PAY_NO_WAY` → continua `nopay`; push uma vez (`pay_instructions_notified_at`).
   - `WHATSAPP_UNAVAILABLE` com `tries + 1 < 3` → `tries + 1` e nova tentativa em 5 min.
   - Qualquer outra falha → `failed` + push.

- [ ] **Step 1: Cenários B, C, E, F, G no arquivo de teste (falham)**

Acrescentar dentro do `d(...)` de `tests/db/pay-instructions.test.ts`, depois do teste D:

```ts
  it("B: sem forma de pagar a rodada avisa a responsável uma única vez e não manda nada à cliente", async () => {
    const { sendDuePayInstructions } = await import("@/features/messaging/pay-instructions");
    const id = await reserved(72);
    await admin`update appointments set pay_instructions_state = 'nopay' where id = ${id}`;
    const push = { send: async () => {} };
    expect(await sendDuePayInstructions(T, now, push)).toEqual({ sent: 0, failed: 0 });
    expect(await sendDuePayInstructions(T, later(10), push)).toEqual({ sent: 0, failed: 0 });
    expect(sent).toHaveLength(0);
    expect(pushes).toHaveLength(1);
    expect(pushes[0].title).toContain("Cadastre");
    expect((await state(id)).s).toBe("nopay");
    expect((await state(id)).n).not.toBeNull();
  });

  it("C: cadastrou a chave Pix: a rodada manda como pagar (e o código) sozinha e limpa o estado", async () => {
    const { sendDuePayInstructions } = await import("@/features/messaging/pay-instructions");
    const id = await reserved(72);
    await admin`update appointments set pay_instructions_state = 'nopay' where id = ${id}`;
    await admin`update tenants set pix_key = 'salao@pix.com' where id = ${T}`;
    expect(await sendDuePayInstructions(T, now, null)).toEqual({ sent: 1, failed: 0 });
    expect(sent).toHaveLength(2);
    expect(sent[0]).toContain("Pix: salao@pix.com");
    expect(sent[1]).toMatch(/^000201/);
    expect((await state(id)).s).toBeNull();
  });

  it("E: o código Pix que falhou é reenviado sozinho, sem repetir a mensagem toda", async () => {
    const { sendDuePayInstructions } = await import("@/features/messaging/pay-instructions");
    await admin`update tenants set pix_key = 'salao@pix.com' where id = ${T}`;
    const id = await reserved(72);
    await admin`update appointments set pay_instructions_state = 'code', pay_instructions_retry_at = ${later(5).toISOString()} where id = ${id}`;
    expect(await sendDuePayInstructions(T, now, null)).toEqual({ sent: 0, failed: 0 }); // ainda não é a hora
    expect(await sendDuePayInstructions(T, later(6), null)).toEqual({ sent: 1, failed: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/^000201/);
    expect((await state(id)).s).toBeNull();
  });

  it("F: mensagem com delivery 'failed' é reenviada; falhando 3 vezes desiste e avisa a responsável", async () => {
    const { sendDuePayInstructions } = await import("@/features/messaging/pay-instructions");
    await admin`update tenants set pix_key = 'salao@pix.com' where id = ${T}`;
    const id = await reserved(72);
    const failed = () =>
      admin`insert into messages (tenant_id,client_id,appointment_id,direction,kind,body,delivery)
        values (${T},${C},${id},'out','auto_reply','x','failed')`;
    await failed();
    expect((await sendDuePayInstructions(T, now, null)).sent).toBe(1);
    expect((await state(id)).t).toBe(1);
    await admin`update messages set delivery = 'failed' where appointment_id = ${id}`;
    expect((await sendDuePayInstructions(T, later(6), null)).sent).toBe(1);
    await admin`update messages set delivery = 'failed' where appointment_id = ${id}`;
    expect((await sendDuePayInstructions(T, later(12), null)).sent).toBe(1);
    expect((await state(id)).t).toBe(3);
    await admin`update messages set delivery = 'failed' where appointment_id = ${id}`;
    sent.length = 0;
    await sendDuePayInstructions(T, later(18), { send: async () => {} });
    expect(sent).toHaveLength(0);
    expect((await state(id)).s).toBe("failed");
    expect(pushes.at(-1)?.body).toContain("3 vezes");
  });

  it("G: WhatsApp desconectado não repete: vira 'failed' e avisa para reconectar", async () => {
    const { sendDuePayInstructions } = await import("@/features/messaging/pay-instructions");
    await admin`update tenants set pix_key = 'salao@pix.com' where id = ${T}`;
    const id = await reserved(72);
    await admin`update appointments set pay_instructions_state = 'resend' where id = ${id}`;
    seq.mode = "offline";
    expect(await sendDuePayInstructions(T, now, { send: async () => {} })).toEqual({ sent: 0, failed: 1 });
    expect((await state(id)).s).toBe("failed");
    expect(pushes.at(-1)?.body).toContain("Reconecte");
  });

  it("H: horário a menos de 2 h, pago ou cancelado não recebe tentativa", async () => {
    const { sendDuePayInstructions } = await import("@/features/messaging/pay-instructions");
    await admin`update tenants set pix_key = 'salao@pix.com' where id = ${T}`;
    const id = await reserved(1);
    await admin`update appointments set pay_instructions_state = 'resend' where id = ${id}`;
    expect(await sendDuePayInstructions(T, now, null)).toEqual({ sent: 0, failed: 0 });
    expect(sent).toHaveLength(0);
  });
```

Nota: cada teste usa um `reserved(...)` novo, mas as linhas dos anteriores continuam no banco e a rodada olha o estúdio todo. Para isolar, acrescentar ao `beforeEach` existente: `await admin\`update appointments set status = 'cancelled' where tenant_id = ${T}\`;` (a rodada só olha `pending_confirmation`).

- [ ] **Step 2: Rodar e ver falhar**

Run: `$env:DATABASE_URL="postgres://postgres:postgres@localhost:54331/assist_test"; pnpm vitest run tests/db/pay-instructions.test.ts`
Expected: FAIL (módulo `pay-instructions` não existe).

- [ ] **Step 3: Implementar a rodada**

`src/features/messaging/pay-instructions.ts`:

```ts
import "server-only";
import { and, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { appointments, clients, messages, tenants } from "@/db/schema";
import { sendDepositLinkNow } from "@/features/payments/scheduled-link";
import { sendToAll } from "@/features/push/core";
import type { PushPort } from "@/features/push/port";
import { isQuietHour } from "@/features/reminders/quiet";
import { slotLabel } from "@/features/reminders/text";
import { owedCentsSql, paidCentsSql } from "@/features/wallet/core";
import { pixCopyPaste } from "@/features/wallet/pix-brcode";
import { todayStr } from "@/lib/dates";
import type { ErrorCode } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { messagingForInstance } from "./evolution";
import {
  PAY_MAX_TRIES,
  PAY_MIN_LEAD_MS,
  PAY_STUCK_MS,
  payPush,
  payRetryAt,
  setPayState,
  type PayState,
} from "./pay-state";
import { sendDirect } from "./send";
import { recordMessage } from "./store";

type Run = { sent: number; failed: number };

/** Responsável avisada (uma vez por horário e causa: a `tag` troca a notificação em vez de empilhar). */
async function notifyOwner(
  tenantId: string,
  push: PushPort | null,
  a: { id: string; client: string; startsAt: Date },
  code: ErrorCode | undefined,
  now: Date,
) {
  if (!push) return;
  const text = payPush(code, a.client.split(" ")[0] ?? a.client, slotLabel(a.startsAt, now));
  await withTenant(tenantId, (tx) =>
    sendToAll(tx, push, { ...text, url: `/agenda?d=${todayStr(a.startsAt)}`, tag: `instrucoes-${a.id}-${code ?? "falha"}` }),
  ).catch((e) => log("warn", "pay_instructions_push_failed", errCode(e)));
}

/** Reenvia só o código Pix copia e cola (a 2ª mensagem). */
async function resendCode(tenantId: string, appointmentId: string, now: Date): Promise<{ ok: true } | { ok: false; code: ErrorCode }> {
  const [t] = await getDb()
    .select({ instance: tenants.whatsappInstance, name: tenants.name, pixKey: tenants.pixKey, city: tenants.addressCity })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  const [a] = await withTenant(tenantId, (tx) =>
    tx
      .select({ clientId: clients.id, phone: clients.phoneE164, requested: appointments.depositRequestedCents, paid: paidCentsSql })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .where(eq(appointments.id, appointmentId)),
  );
  const port = t?.instance ? messagingForInstance(t.instance) : null;
  const left = a ? (a.requested ?? 0) - a.paid : 0;
  const code = a && left > 0 ? pixCopyPaste({ key: t?.pixKey, name: t?.name, city: t?.city, cents: left }) : null;
  // Nada a reenviar (pagou, sem chave reconhecida, sem telefone): o estado só se limpa
  if (!a?.phone || !code) return { ok: true };
  const res = await sendDirect(port, a.phone, code);
  if (!res.ok) return { ok: false, code: res.code };
  await withTenant(tenantId, (tx) =>
    recordMessage(tx, tenantId, {
      clientId: a.clientId,
      appointmentId,
      direction: "out",
      kind: "auto_reply",
      body: code,
      externalId: res.data.id,
    }),
  ).catch((e) => log("warn", "pay_instructions_code_record_failed", errCode(e)));
  return { ok: true };
}

/**
 * Passo 1: reservas com sinal em aberto cuja última mensagem automática não chegou (delivery failed, ou aceita pelo
 * WhatsApp mas sem confirmação há 15 min, uma vez só) viram "resend". Quem já gastou as 3 tentativas e continua sem
 * chegar vira "failed" e a responsável é avisada.
 */
async function flagUndelivered(tenantId: string, push: PushPort | null, now: Date): Promise<void> {
  const open = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: appointments.id,
        tries: appointments.payInstructionsTries,
        startsAt: appointments.startsAt,
        client: clients.name,
        requested: appointments.depositRequestedCents,
        paid: paidCentsSql,
      })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .where(
        and(
          eq(appointments.status, "pending_confirmation"),
          isNull(appointments.payInstructionsState),
          gt(appointments.depositRequestedCents, 0),
          gt(appointments.startsAt, new Date(now.getTime() + PAY_MIN_LEAD_MS)),
        ),
      ),
  );
  const unpaid = open.filter((a) => a.paid < (a.requested ?? 0));
  if (!unpaid.length) return;
  const last = await withTenant(tenantId, (tx) =>
    tx
      .selectDistinctOn([messages.appointmentId], {
        id: messages.appointmentId,
        delivery: messages.delivery,
        createdAt: messages.createdAt,
      })
      .from(messages)
      .where(
        and(
          inArray(messages.appointmentId, unpaid.map((a) => a.id)),
          eq(messages.direction, "out"),
          eq(messages.kind, "auto_reply"),
        ),
      )
      .orderBy(messages.appointmentId, sql`${messages.createdAt} desc`),
  );
  const byId = new Map(last.map((m) => [m.id, m]));
  for (const a of unpaid) {
    const m = byId.get(a.id);
    if (!m) continue;
    const stuck =
      a.tries === 0 && (m.delivery === "pending" || m.delivery === "sent") && now.getTime() - m.createdAt.getTime() > PAY_STUCK_MS;
    if (m.delivery !== "failed" && !stuck) continue;
    if (a.tries >= PAY_MAX_TRIES) {
      await setPayState(tenantId, a.id, "failed");
      await notifyOwner(tenantId, push, a, undefined, now);
    } else await setPayState(tenantId, a.id, "resend");
  }
}

/**
 * Rodada do worker: entrega o "como pagar" que não saiu ou não chegou. Reaproveita sendDepositLinkNow (trava de 60 s,
 * SAIR, telefone, WhatsApp do estúdio). Falha de instabilidade tenta de novo em 5 min, até 3 vezes; desconectado,
 * número recusado ou tentativas esgotadas: para e avisa a responsável (push). Sem forma de pagar: espera e avisa uma vez.
 */
export async function sendDuePayInstructions(
  tenantId: string,
  now = new Date(),
  push: PushPort | null = null,
): Promise<Run> {
  const run: Run = { sent: 0, failed: 0 };
  if (isQuietHour(now)) return run;
  await flagUndelivered(tenantId, push, now).catch((e) => log("warn", "pay_instructions_flag_failed", errCode(e)));
  const due = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: appointments.id,
        state: appointments.payInstructionsState,
        tries: appointments.payInstructionsTries,
        notifiedAt: appointments.payInstructionsNotifiedAt,
        startsAt: appointments.startsAt,
        client: clients.name,
      })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .where(
        and(
          eq(appointments.status, "pending_confirmation"),
          inArray(appointments.payInstructionsState, ["nopay", "code", "resend"] satisfies PayState[]),
          or(isNull(appointments.payInstructionsRetryAt), lte(appointments.payInstructionsRetryAt, now)),
          gt(appointments.startsAt, new Date(now.getTime() + PAY_MIN_LEAD_MS)),
        ),
      ),
  );
  for (const a of due) {
    let code: ErrorCode | undefined;
    let outcome: "sent" | "wait" | "closed" | "failed" = "sent";
    let codeFailed = false;
    if (a.state === "code") {
      const r = await resendCode(tenantId, a.id, now);
      if (!r.ok) {
        outcome = "failed";
        code = r.code;
      }
    } else {
      const o = await sendDepositLinkNow(tenantId, a.id, now);
      codeFailed = !!o.codeFailed;
      if (o.r === "skipped") outcome = o.code === "MESSAGE_JUST_SENT" ? "wait" : "closed";
      else if (o.r === "failed") {
        outcome = "failed";
        code = o.code;
      }
    }
    if (outcome === "wait") continue;
    if (outcome === "closed") {
      await setPayState(tenantId, a.id, null);
      continue;
    }
    if (outcome === "sent") {
      run.sent++;
      // sendDepositLinkNow já marcou "code" se o código falhou; do contrário, está tudo entregue
      if (!codeFailed) await setPayState(tenantId, a.id, null, { tries: a.state === "resend" ? a.tries + 1 : a.tries });
      continue;
    }
    // Falhou
    if (code === "PAY_NO_WAY") {
      // Continua esperando a dona cadastrar a chave; o aviso sai uma vez
      if (!a.notifiedAt) {
        await withTenant(tenantId, (tx) =>
          tx.update(appointments).set({ payInstructionsNotifiedAt: now }).where(eq(appointments.id, a.id)),
        ).catch((e) => log("warn", "pay_instructions_notified_mark_failed", errCode(e)));
        await notifyOwner(tenantId, push, a, code, now);
      }
      continue;
    }
    if (code === "WHATSAPP_UNAVAILABLE" && a.tries + 1 < PAY_MAX_TRIES) {
      await setPayState(tenantId, a.id, a.state, { retryAt: payRetryAt(now), tries: a.tries + 1 });
      continue;
    }
    run.failed++;
    await setPayState(tenantId, a.id, "failed", { tries: a.tries + 1 });
    await notifyOwner(tenantId, push, a, code === "WHATSAPP_UNAVAILABLE" ? undefined : code, now);
  }
  return run;
}
```

Atenção ao implementar (confirmar lendo o arquivo antes de colar): `owedCentsSql` não é usado, remover o import; `paidCentsSql` deve ser usado exatamente como em `scheduled-link.ts` (campo do `select`); `selectDistinctOn` é do Drizzle (`tx.selectDistinctOn`), se a versão instalada não o tiver, trocar por `tx.select(...).orderBy(...)` e escolher a última por `appointmentId` em JS.

- [ ] **Step 4: Ligar no worker**

Em `src/features/reminders/run.ts`, importar `import { sendDuePayInstructions } from "@/features/messaging/pay-instructions";` e, depois do bloco `const bs = ...` (linha ~69):

```ts
      // "Como pagar" que não saiu ou não chegou (sem Pix, código Pix que falhou, mensagem com falha): reenvia e avisa a responsável
      const ps = await sendDuePayInstructions(t.id, now, push).catch((e) => {
        console.error(
          JSON.stringify({ level: "warn", msg: "pay_instructions_tenant_failed", tenant: t.id, ...errCode(e) }),
        );
        return { sent: 0, failed: 0 };
      });
```

e somar `+ ps.sent` / `+ ps.failed` nas duas linhas `r.sent += ...` / `r.failed += ...`.

- [ ] **Step 5: Rodar tudo**

Run: `$env:DATABASE_URL="postgres://postgres:postgres@localhost:54331/assist_test"; pnpm vitest run tests/db/pay-instructions.test.ts; pnpm typecheck; pnpm lint; pnpm test`
Expected: tudo PASS. Se um teste do `run.ts` existente conferir contagens exatas, ele continua igual (nenhuma linha nova nesses testes).

- [ ] **Step 6: Commit**

```bash
git add src/features/messaging/pay-instructions.ts src/features/reminders/run.ts tests/db/pay-instructions.test.ts
git commit -m "feat(mensagens): rodada que entrega o como pagar sozinha, com reenvio e aviso à responsável"
```

---

### Task 6: Documentação, índice e PR

**Files:**
- Modify: `docs/modulos/lembretes.md` (perto da linha 70, onde está `booking_retry_at`)
- Modify: `docs/superpowers/arquivo/specs/2026-12-07-nao-recebeu-instrucoes-design.md` (status e ajuste "a reserva sai normalmente")

- [ ] **Step 1: Ficha do módulo**

Em `docs/modulos/lembretes.md`, depois do parágrafo do `booking_retry_at`, acrescentar:

```md
- **Instruções de pagamento automáticas** (migration `0112`): `appointments.pay_instructions_state` = `nopay` (reserva saiu sem Pix/MP; manda sozinho quando houver chave e a responsável recebe push uma vez), `code` (Pix copia e cola não saiu: reenvia só o código), `resend` (mensagem com `delivery = failed`, ou aceita e sem confirmação há 15 min, uma vez), `failed` (desistiu: push com a causa). A rodada `pay-instructions.sendDuePayInstructions` roda no `runReminders` depois dos reenvios de agendamento; reaproveita `sendDepositLinkNow`; 3 tentativas de 5 min, nunca de madrugada, só com ≥ 2 h até o horário. Os textos não prometem "já te passo como pagar".
```

- [ ] **Step 2: Spec**

Trocar a primeira linha de status do spec por `Status: aprovado (com ajuste: a reserva sai normalmente, sem a frase de promessa; a responsável é avisada por push).` e reescrever o 1º item da seção "Desenho > 1. Prevenção no envio" para: a mensagem de reserva sai normalmente, sem "Já te passo"; o horário fica `nopay` e o sistema manda como pagar sozinho quando existir chave Pix ou Mercado Pago. Apagar a "Decisão em aberto" sobre segurar a mensagem inteira.

- [ ] **Step 3: Índice e checagem final**

Run: `graphify update .`; `pnpm typecheck; pnpm lint; pnpm test`
Expected: sem erros.

- [ ] **Step 4: Commit, push e PR**

```bash
git add docs
git commit -m "docs(lembretes): ficha das instruções de pagamento automáticas"
git push -u origin HEAD
```

Abrir o PR (rascunho) com `gh pr create --draft`, descrevendo as colunas novas da migration `0112` e pedindo o OK do Fernando para o merge (o deploy migra no start).

---

## Self-Review

- **Cobertura da spec:** prevenção (Tasks 1 e 4), reenvio do código (4, 5 `resendCode`), rodada (5), `delivery failed` e presa (5 `flagUndelivered`), limites 3×5 min e 2 h (3, 5), push com causa e uma vez por horário/causa (3, 5), estado visível no cartão do horário **não coberto**: a spec cita "O cartão do horário mostra o estado"; fica como 2º passo (leitura de `pay_instructions_state` em `appointment-messages.ts`), porque o pedido central é o sistema resolver sozinho.
- **Placeholders:** nenhum; os pontos "ler antes de colar" apontam o trecho exato a conferir (Task 1 passo 1 e 3, Task 5 passo 3).
- **Consistência de tipos:** `PayState`, `setPayState(tenantId, id, state, {retryAt, tries})`, `payPush(code, client, when)`, `DepositLinkOutcome.codeFailed`, `sendDuePayInstructions(tenantId, now, push)` usados com as mesmas assinaturas em todas as tasks.
