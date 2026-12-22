# Pedir sinal depois de agendar + aviso de chave Pix: plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam checkbox (`- [ ]`).

**Objetivo:** o dono pede o sinal a qualquer momento pela folha "Mensagens ao cliente" do cartão e vê, embaixo de toda ação que cobra por Pix, se a chave Pix está cadastrada.

**Arquitetura:** regra pura nova (`payments/deposit-request.ts`) decide quando dá para pedir e o valor sugerido; `hasPixKey` (em `payments/payout.ts`) é a única verdade sobre "tem chave". O envio reaproveita `sendDepositLinkNow` (`payments/scheduled-link.ts`): a função nova `requestDepositNow` só grava `deposit_requested_cents` e chama o envio que já existe, desfazendo o pedido se nada saiu. A ação do servidor é a mesma da folha (`sendAppointmentMessageAction`), ganhando `which = "deposit"`.

**Stack:** Next.js 16 (Server Actions) · React 19 · Drizzle + Postgres (RLS por estúdio, `withTenant`) · Vitest (jsdom + Postgres real em `tests/db`) · Playwright.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-21-pedir-sinal-aviso-pix-design.md`

**Módulos tocados:** carteira (sinal/cobrança) → `payments/*`; lembretes/whatsapp (folha "Mensagens ao cliente") → `messaging/ClientMessagesSheet`, `messaging/appointment-messages`; agenda (cartão) → `appointments/AppointmentCard`.

## Restrições globais

- Sem migration: `appointments.deposit_requested_cents`, `tenants.deposit_pct` (padrão 30), `tenants.pix_key` e `tenants.deposit_mode` já existem (`src/db/schema.ts`). Conferido.
- Dados sempre por estúdio: `requireTenant()`/`writableOrReadOnly()` + `mayActOnAppointment` + `withTenant(tenantId, tx => ...)`.
- Erros para a usuária só pelo catálogo `src/lib/errors.ts`; ação devolve `ok()/fail()`.
- Dinheiro em centavos; máscara BR `maskMoney`/`parseMoney` de `src/lib/money.ts`; campo com fonte ≥ 16px (`text-base`).
- Ícones só de `components/ui/Icon.tsx`; toasts via `notify` (`components/feedback/toast.tsx`).
- Visual leve: a linha do Pix é `text-xs` cinza (`text-muted`), uma linha, sem cartão novo.
- Texto exato da linha: **"Chave Pix cadastrada"** ou **"Sem chave Pix cadastrada · Cadastrar"** ("Cadastrar" é link para `PAYOUT_SETTINGS` = `/pagamentos?aba=configurar`, onde fica `WalletSettingsForm`).
- "Pedir sinal" só aparece sem sinal pedido e sem nada pago; desabilitado sem chave Pix e sem Mercado Pago ativo; o servidor também recusa com `PAY_NO_WAY`.
- Nunca duplicar a lógica de envio do sinal: o envio é sempre `sendDepositLinkNow`.
- Log sem telefone, token nem texto de mensagem (`src/lib/log.ts`).
- Comandos: `pnpm test` (vitest, unit + db; db só roda com `DATABASE_URL` de teste), `pnpm test:e2e tests/e2e/<arquivo>.spec.ts`, `pnpm typecheck`, `pnpm lint`. **`.env.local` aponta para produção**: rode testes de banco só com `DATABASE_URL` do Postgres local `_test`.

## Decisões do planejador

1. **Só para horário `pending_confirmation` e no futuro.** `sendDepositLinkNow` só envia se `isReserved` (status `pending_confirmation`, valor pedido, não pago, futuro). Horário já confirmado (cliente respondeu 1) não mostra "Pedir sinal": voltar para pendente mexeria nos lembretes 1/2/3. Fica como próxima etapa se o Fernando quiser.
2. **Ação estendida, não nova:** `sendAppointmentMessageAction(id, which, depositCents?)` ganha `which = "deposit"`. Herda permissão (`mayActOnAppointment`), conta só leitura e o limite diário de mensagens manuais.
3. **Pedido desfeito se nada saiu:** se `sendDepositLinkNow` não devolve `sent`, `deposit_requested_cents` volta a `null` (só se ainda é o valor que gravamos). Assim a dona pode tentar de novo pelo mesmo botão e o worker não começa a cobrar sozinho um sinal que ela não viu sair.
4. **Valor sugerido = `suggestedDeposit(owed, depositPct)`** (já usado no agendar: arredonda para reais, mínimo R$ 1, máximo o total). Base = o que a cliente deve (`owedCentsSql`, já sem sessão de pacote), não o preço cheio. Máximo aceito = esse mesmo valor.
5. **Chave Pix de quem recebe:** `hasPixKey` olha o `receiverOf` do atendimento (profissional que aluga pode ter chave própria), igual ao envio. A linha na folha vem do `loadAppointmentMessages`, sem busca extra.
6. **"Receber o resto" fica no `PaymentSheet` do cartão** (gatilho com `payment.state === "deposit"`). A linha do Pix vai logo abaixo desse gatilho, com uma ação pequena nova `pixKeyStatusAction(appointmentId)` em `payments/actions.ts` (só busca quando essa linha aparece).
7. **`PayoutChip` continua no "Cobrar sinal"** (diz por onde entra o dinheiro, inclusive Mercado Pago); a linha do Pix fica embaixo dele. Se na revisão visual ficar repetido, tirar o chip é uma linha.
8. **Código de erro novo `DEPOSIT_ALREADY_REQUESTED`** para quem toca "Pedir sinal" com a folha velha aberta (outro aparelho já pediu).
9. **e2e não envia WhatsApp** (não há porta falsa de mensagens no e2e): o e2e cobre aparecer, valor sugerido, linha do Pix e desabilitado sem forma de receber; o envio é coberto em `tests/db` com a Evolution mockada.
10. `hasPixKey` substitui o `receiver?.pixKey?.trim()` do `scheduled-link.ts` num commit de refatoração separado (sem mudar comportamento).

## Arquivos

| Arquivo | Papel |
|---|---|
| `src/features/payments/payout.ts` (modificar) | + `hasPixKey` |
| `src/features/payments/deposit-request.ts` (criar) | regra pura: `canRequestDeposit`, `validDepositCents`, `depositOffer` |
| `src/features/payments/request-deposit.ts` (criar) | `requestDepositNow` (server-only): grava o pedido e chama `sendDepositLinkNow` |
| `src/features/payments/scheduled-link.ts` (modificar) | usa `hasPixKey` (refatoração) |
| `src/lib/errors.ts` (modificar) | + `DEPOSIT_ALREADY_REQUESTED` |
| `src/features/messaging/actions.ts` (modificar) | `which = "deposit"` |
| `src/features/messaging/appointment-messages.ts` (modificar) | `AppointmentMessages.pixKey` e `.request` |
| `src/features/payments/ui/PixKeyLine.tsx` (criar) | linha "Chave Pix cadastrada" / "Sem chave… · Cadastrar" + versão que busca |
| `src/features/payments/actions.ts` (modificar) | + `pixKeyStatusAction` |
| `src/features/messaging/ui/RequestDepositItem.tsx` (criar) | bloco "Pedir sinal" com valor editável |
| `src/features/messaging/ui/SendButton.tsx` (modificar) | `sentToast` aceita `"deposit"` |
| `src/features/messaging/ClientMessagesSheet.tsx` (modificar) | mostra "Pedir sinal" e a linha do Pix no "Cobrar sinal" |
| `src/features/appointments/AppointmentCard.tsx` (modificar) | linha do Pix sob "Receber o resto" |
| `tests/unit/deposit-request.test.ts`, `tests/unit/pix-key-line.test.tsx`, `tests/unit/request-deposit-item.test.tsx` (criar) | unidade |
| `tests/db/request-deposit.test.ts` (criar) | envio de verdade com Postgres e Evolution mockada |
| `tests/e2e/sinal-pendente.spec.ts` (modificar) | tela |
| `docs/modulos/carteira.md`, `docs/modulos/lembretes.md`, `docs/modulos/whatsapp.md` (modificar) | fichas |

---

### Task 1: Regras puras (`hasPixKey` e pedido de sinal)

**Arquivos:**
- Modificar: `src/features/payments/payout.ts` (fim do arquivo)
- Criar: `src/features/payments/deposit-request.ts`
- Modificar: `src/features/payments/scheduled-link.ts` (linha `if (!mp && !receiver?.pixKey?.trim())`)
- Teste: `tests/unit/deposit-request.test.ts`

**Interfaces:**
- Produz:
  - `hasPixKey(t: { pixKey?: string | null } | null | undefined): boolean`
  - `type DepositRequestRow = { status: string; startsAt: Date; requestedCents: number | null; paidCents: number; owedCents: number }`
  - `canRequestDeposit(a: DepositRequestRow, now: Date): boolean`
  - `validDepositCents(cents: unknown, owedCents: number): cents is number`
  - `depositOffer(a: DepositRequestRow, pct: number, now: Date): { suggestedCents: number; maxCents: number } | null`

- [ ] **Passo 1: escrever o teste que falha**

`tests/unit/deposit-request.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { hasPixKey } from "@/features/payments/payout";
import { canRequestDeposit, depositOffer, validDepositCents } from "@/features/payments/deposit-request";

const now = new Date("2026-12-21T12:00:00Z");
const base = {
  status: "pending_confirmation",
  startsAt: new Date("2026-12-23T13:00:00Z"),
  requestedCents: null,
  paidCents: 0,
  owedCents: 8000,
};

describe("hasPixKey", () => {
  it("só conta chave com texto", () => {
    expect(hasPixKey({ pixKey: "ana@pix.com" })).toBe(true);
    expect(hasPixKey({ pixKey: "   " })).toBe(false);
    expect(hasPixKey({ pixKey: null })).toBe(false);
    expect(hasPixKey(null)).toBe(false);
    expect(hasPixKey(undefined)).toBe(false);
  });
});

describe("canRequestDeposit", () => {
  it("horário pendente, futuro, sem pedido e sem nada pago", () => {
    expect(canRequestDeposit(base, now)).toBe(true);
  });
  it("não oferece com sinal já pedido, algo pago, confirmado, passado ou nada a pagar", () => {
    expect(canRequestDeposit({ ...base, requestedCents: 2000 }, now)).toBe(false);
    expect(canRequestDeposit({ ...base, paidCents: 500 }, now)).toBe(false);
    expect(canRequestDeposit({ ...base, status: "confirmed" }, now)).toBe(false);
    expect(canRequestDeposit({ ...base, startsAt: new Date("2026-12-21T11:00:00Z") }, now)).toBe(false);
    expect(canRequestDeposit({ ...base, owedCents: 0 }, now)).toBe(false);
  });
});

describe("validDepositCents", () => {
  it("inteiro maior que zero e até o que a cliente deve", () => {
    expect(validDepositCents(1, 8000)).toBe(true);
    expect(validDepositCents(8000, 8000)).toBe(true);
    expect(validDepositCents(0, 8000)).toBe(false);
    expect(validDepositCents(8001, 8000)).toBe(false);
    expect(validDepositCents(10.5, 8000)).toBe(false);
    expect(validDepositCents("2000", 8000)).toBe(false);
  });
});

describe("depositOffer", () => {
  it("sugere a % do estabelecimento sobre o que a cliente deve, arredondada em reais", () => {
    expect(depositOffer(base, 30, now)).toEqual({ suggestedCents: 2400, maxCents: 8000 });
    expect(depositOffer({ ...base, owedCents: 4450 }, 30, now)).toEqual({ suggestedCents: 1300, maxCents: 4450 });
    expect(depositOffer({ ...base, owedCents: 4450 }, 100, now)).toEqual({ suggestedCents: 4450, maxCents: 4450 });
  });
  it("null quando não dá para pedir", () => {
    expect(depositOffer({ ...base, requestedCents: 2000 }, 30, now)).toBeNull();
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `pnpm vitest run tests/unit/deposit-request.test.ts`
Esperado: FALHA (`hasPixKey` não exportado / módulo `deposit-request` não existe).

- [ ] **Passo 3: implementar**

Fim de `src/features/payments/payout.ts`:

```ts
/** Tem chave Pix para mandar na cobrança? Uma verdade só para a tela e para o envio. */
export const hasPixKey = (t: { pixKey?: string | null } | null | undefined): boolean => !!t?.pixKey?.trim();
```

`src/features/payments/deposit-request.ts`:

```ts
import { suggestedDeposit } from "@/features/wallet/rules";

/**
 * Pedir o sinal depois de agendar ("Pedir sinal" em Mensagens ao cliente). Regras puras, sem banco nem relógio
 * próprio. Só vale para horário ainda pendente: é o que `isReserved`/`sendDepositLinkNow` aceitam enviar.
 */
export type DepositRequestRow = {
  status: string;
  startsAt: Date;
  requestedCents: number | null;
  paidCents: number;
  /** O que a cliente deve (já sem a sessão do pacote) */
  owedCents: number;
};

export function canRequestDeposit(a: DepositRequestRow, now: Date): boolean {
  return (
    a.status === "pending_confirmation" && a.startsAt > now && !a.requestedCents && a.paidCents === 0 && a.owedCents > 0
  );
}

/** Valor digitado aceito: centavos inteiros, acima de zero e até o que a cliente deve. */
export function validDepositCents(cents: unknown, owedCents: number): cents is number {
  return typeof cents === "number" && Number.isInteger(cents) && cents > 0 && cents <= owedCents;
}

/** Valor sugerido (a % de Ajustes › Pagamentos, como no agendar) e o máximo; null = não dá para pedir. */
export function depositOffer(
  a: DepositRequestRow,
  pct: number,
  now: Date,
): { suggestedCents: number; maxCents: number } | null {
  if (!canRequestDeposit(a, now)) return null;
  return { suggestedCents: suggestedDeposit(a.owedCents, pct), maxCents: a.owedCents };
}
```

- [ ] **Passo 4: rodar e ver passar**

Rodar: `pnpm vitest run tests/unit/deposit-request.test.ts`
Esperado: PASSA.

- [ ] **Passo 5: commit (regra nova)**

```bash
git add -- src/features/payments/payout.ts src/features/payments/deposit-request.ts tests/unit/deposit-request.test.ts
git commit -m "feat(sinal): regras de pedir sinal e hasPixKey" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Passo 6: refatoração separada no envio**

Em `src/features/payments/scheduled-link.ts`, adicionar `import { hasPixKey } from "./payout";` e trocar:

```ts
    if (!mp && !receiver?.pixKey?.trim()) {
```
por
```ts
    if (!mp && !hasPixKey(receiver)) {
```

Rodar: `pnpm vitest run tests/unit` (e, com banco de teste, `pnpm vitest run tests/db/deposit-link.test.ts`). Esperado: tudo passa como antes.

```bash
git add -- src/features/payments/scheduled-link.ts
git commit -m "refactor(sinal): envio do link usa hasPixKey" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Servidor: `requestDepositNow` e `which = "deposit"` na ação da folha

**Arquivos:**
- Criar: `src/features/payments/request-deposit.ts`
- Modificar: `src/lib/errors.ts` (bloco de mensagens, perto de `PAY_NO_WAY`)
- Modificar: `src/features/messaging/actions.ts:146` (`appointmentMessageInput`) e `:169-188` (`sendAppointmentMessageAction`)
- Teste: `tests/db/request-deposit.test.ts`

**Interfaces:**
- Consome: `canRequestDeposit`, `validDepositCents` (Task 1), `hasPixKey` (Task 1), `sendDepositLinkNow(tenantId, appointmentId, now?)` e `receiverForAppointment(tx, id)` (existentes), `mpEnabled()`.
- Produz:
  - `requestDepositNow(tenantId: string, appointmentId: string, cents: number, now?: Date): Promise<ActionResult>`
  - `sendAppointmentMessageAction(appointmentId: string, which: "booking" | "confirm" | "deposit", depositCents?: number): Promise<ActionResult>`
  - `ErrorCode` `"DEPOSIT_ALREADY_REQUESTED"`

- [ ] **Passo 1: escrever o teste que falha**

`tests/db/request-deposit.test.ts` (mesmo molde de `tests/db/deposit-link.test.ts`):

```ts
// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as string[]);
const ids = vi.hoisted(() => ({ n: 0 }));
const failWith = vi.hoisted(() => ({ offline: false }));
type NoticeLike = { kind: import("@/features/messaging/notice").TemplateKey; vars: Record<string, string>; text: string };
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => {
    const p = {
      sendText: async (_to: string, text: string) => {
        if (failWith.offline) {
          const m = await import("@/features/messaging/port");
          throw new m.MessagingOfflineError("off");
        }
        sent.push(text);
        return { id: `rq${++ids.n}` };
      },
    };
    return {
      ...p,
      sendNotice: async (to: string, n: NoticeLike) => {
        (await import("@/features/messaging/notice")).assertNoticeVars(n);
        return p.sendText(to, n.text);
      },
    };
  },
}));
vi.mock("@/features/reminders/quiet", () => ({
  isQuietHour: () => false,
  QUIET_FROM_HOUR: 21,
  QUIET_UNTIL_HOUR: 6,
  nextSendable: (t: Date) => t,
}));
const session = vi.hoisted(() => ({ tenantId: "" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("@/lib/tenant", () => {
  const who = async () => ({ tenantId: session.tenantId, userId: null, role: "owner" as const, professionalId: null });
  return { requireTenant: who, requireWritableTenant: who };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("Pedir sinal depois de agendar (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string;
  const now = new Date();
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();

  beforeAll(async () => {
    process.env.BETTER_AUTH_URL = "https://app.teste";
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    sent.length = 0;
    failWith.offline = false;
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, deposit_mode, whatsapp_instance, pix_key) values ('Studio Sinal','pix_key','sinal','ana@pix.com') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,8000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977772222') returning id`;
    session.tenantId = T;
  });
  afterAll(async () => admin.end());

  const appt = async (h = 48, status = "pending_confirmation") =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${C},${S},${at(h)},${at(h + 1)},8000,${status}) returning id`
    )[0].id as string;
  const requested = async (id: string) =>
    (await admin`select deposit_requested_cents, deposit_link_sent_at from appointments where id = ${id}`)[0];
  const core = () => import("@/features/payments/request-deposit");

  it("Pix próprio: grava o pedido e manda a chave + o copia e cola", async () => {
    const id = await appt();
    expect(await (await core()).requestDepositNow(T, id, 2400, now)).toEqual({ ok: true, data: undefined });
    const r = await requested(id);
    expect(r.deposit_requested_cents).toBe(2400);
    expect(r.deposit_link_sent_at).not.toBeNull();
    expect(sent[0]).toContain("Pix: ana@pix.com");
    expect(sent[0]).toContain("R$");
  });

  it("depois de pedido, a folha mostra Cobrar sinal e não oferece pedir de novo", async () => {
    const id = await appt();
    await (await core()).requestDepositNow(T, id, 2400, now);
    const { loadAppointmentMessages } = await import("@/features/messaging/appointment-messages");
    const m = await loadAppointmentMessages(T, id, now);
    expect(m.ok && m.data.confirm.deposit).toMatchObject({ cents: 2400, online: false });
    expect(m.ok && m.data.request).toBeNull();
    expect(await (await core()).requestDepositNow(T, id, 2400, now)).toMatchObject({
      ok: false,
      code: "DEPOSIT_ALREADY_REQUESTED",
    });
  });

  it("sem chave Pix e sem Mercado Pago: PAY_NO_WAY e nada gravado", async () => {
    await admin`update tenants set pix_key = null where id = ${T}`;
    const id = await appt();
    expect(await (await core()).requestDepositNow(T, id, 2400, now)).toMatchObject({ ok: false, code: "PAY_NO_WAY" });
    expect((await requested(id)).deposit_requested_cents).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it("WhatsApp fora: devolve o erro e desfaz o pedido (pode tentar de novo)", async () => {
    const id = await appt();
    failWith.offline = true;
    const r = await (await core()).requestDepositNow(T, id, 2400, now);
    expect(r.ok).toBe(false);
    const row = await requested(id);
    expect(row.deposit_requested_cents).toBeNull();
    expect(row.deposit_link_sent_at).toBeNull();
  });

  it("valor fora da faixa ou horário fechado/confirmado não grava", async () => {
    const id = await appt();
    const m = await core();
    expect(await m.requestDepositNow(T, id, 0, now)).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await m.requestDepositNow(T, id, 8001, now)).toMatchObject({ ok: false, code: "VALIDATION" });
    const confirmed = await appt(50, "confirmed");
    expect(await m.requestDepositNow(T, confirmed, 2400, now)).toMatchObject({ ok: false, code: "APPOINTMENT_CLOSED" });
    const past = await appt(-3);
    expect(await m.requestDepositNow(T, past, 2400, now)).toMatchObject({ ok: false, code: "APPOINTMENT_CLOSED" });
    expect(sent).toHaveLength(0);
  });

  it("pela ação da folha (which = deposit), com validação do valor", async () => {
    const id = await appt();
    const a = await import("@/features/messaging/actions");
    expect(await a.sendAppointmentMessageAction(id, "deposit")).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await a.sendAppointmentMessageAction(id, "deposit", 2400)).toEqual({ ok: true, data: undefined });
    expect((await requested(id)).deposit_requested_cents).toBe(2400);
  });

  it("estabelecimento de outro estúdio não pede sinal em horário alheio", async () => {
    const id = await appt();
    const [{ id: other }] = await admin`insert into tenants (name) values ('Outro') returning id`;
    expect(await (await core()).requestDepositNow(other, id, 2400, now)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Rodar (com `DATABASE_URL` do Postgres local `_test`): `pnpm vitest run tests/db/request-deposit.test.ts`
Esperado: FALHA (módulo `request-deposit` não existe; `request` não existe em `AppointmentMessages` — esse caso só passa depois da Task 3, então neste passo o teste "depois de pedido, a folha..." continua vermelho até a Task 3).

- [ ] **Passo 3: código de erro**

Em `src/lib/errors.ts`, junto de `PAY_NO_WAY`:

```ts
  DEPOSIT_ALREADY_REQUESTED: "Este horário já tem sinal pedido. Use Cobrar sinal para mandar de novo.",
```

- [ ] **Passo 4: implementar `requestDepositNow`**

`src/features/payments/request-deposit.ts`:

```ts
import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { appointments } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { owedCentsSql, paidCentsSql } from "@/features/wallet/core";
import { mpEnabled } from "./accounts";
import { canRequestDeposit, validDepositCents } from "./deposit-request";
import { hasPixKey } from "./payout";
import { receiverForAppointment } from "./receiver";
import { sendDepositLinkNow } from "./scheduled-link";

/**
 * "Pedir sinal" depois de agendar: grava o valor pedido no horário e manda a cobrança pelo caminho de sempre
 * (`sendDepositLinkNow`: link do Mercado Pago ou chave Pix + copia e cola, trava contra envio duplo). Se nada saiu,
 * o pedido é desfeito, para a dona tentar de novo e o worker não cobrar sozinho um sinal que ela não viu sair.
 */
export async function requestDepositNow(
  tenantId: string,
  appointmentId: string,
  cents: number,
  now = new Date(),
): Promise<ActionResult> {
  const { a, receiver } = await withTenant(tenantId, async (tx) => {
    const [row] = await tx
      .select({
        status: appointments.status,
        startsAt: appointments.startsAt,
        requested: appointments.depositRequestedCents,
        paid: paidCentsSql,
        owed: owedCentsSql,
      })
      .from(appointments)
      .where(eq(appointments.id, appointmentId));
    return { a: row, receiver: row ? await receiverForAppointment(tx, appointmentId) : null };
  });
  if (!a) return fail("NOT_FOUND");
  if (a.requested) return fail("DEPOSIT_ALREADY_REQUESTED");
  const rule = { status: a.status, startsAt: a.startsAt, requestedCents: a.requested, paidCents: a.paid, owedCents: a.owed };
  if (!canRequestDeposit(rule, now)) return fail("APPOINTMENT_CLOSED");
  if (!validDepositCents(cents, a.owed)) return fail("VALIDATION", "depositAmount");
  const online = receiver?.mode === "mercadopago" && mpEnabled();
  if (!online && !hasPixKey(receiver)) return fail("PAY_NO_WAY");

  // Só grava se ninguém pediu no meio tempo (outro aparelho, folha velha aberta)
  const claimed = await withTenant(tenantId, (tx) =>
    tx
      .update(appointments)
      .set({ depositRequestedCents: cents, depositLinkAt: null })
      .where(
        and(
          eq(appointments.id, appointmentId),
          isNull(appointments.depositRequestedCents),
          eq(appointments.status, "pending_confirmation"),
        ),
      )
      .returning({ id: appointments.id }),
  );
  if (!claimed.length) return fail("DEPOSIT_ALREADY_REQUESTED");

  const o = await sendDepositLinkNow(tenantId, appointmentId, now);
  if (o.r === "sent") return ok();
  await withTenant(tenantId, (tx) =>
    tx
      .update(appointments)
      .set({ depositRequestedCents: null })
      .where(and(eq(appointments.id, appointmentId), eq(appointments.depositRequestedCents, cents))),
  ).catch((e) => log("warn", "deposit_request_undo_failed", errCode(e)));
  return fail(o.code ?? "UNKNOWN");
}
```

- [ ] **Passo 5: estender a ação da folha**

Em `src/features/messaging/actions.ts`:

```ts
import { requestDepositNow } from "@/features/payments/request-deposit";
```

Trocar `appointmentMessageInput` por:

```ts
const appointmentMessageInput = z
  .object({
    id: z.string().uuid(),
    which: z.enum(["booking", "confirm", "deposit"]),
    depositCents: z.number().int().positive().optional(),
  })
  .refine((v) => v.which !== "deposit" || v.depositCents !== undefined);
```

Na assinatura e no corpo de `sendAppointmentMessageAction`:

```ts
export async function sendAppointmentMessageAction(
  appointmentId: string,
  which: "booking" | "confirm" | "deposit",
  depositCents?: number,
): Promise<ActionResult> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = writable;
  const p = appointmentMessageInput.safeParse({ id: appointmentId, which, depositCents });
  if (!p.success) return fail("VALIDATION");
  try {
    if (!(await mayActOnAppointment(writable, p.data.id))) return fail("FORBIDDEN");
    if (await withTenant(tenantId, (tx) => overDailyLimit(tx))) return fail("RATE_LIMITED");
    if (p.data.which === "deposit") return await requestDepositNow(tenantId, p.data.id, p.data.depositCents!);
    return p.data.which === "booking"
      ? await sendBookingNow(tenantId, p.data.id)
      : await sendConfirmRequestNow(tenantId, p.data.id);
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "appointment_message_failed", ...errCode(e) }));
    return fail("UNKNOWN");
  }
}
```

Atualizar o comentário JSDoc da ação: `"Enviar agora" da folha: agendamento, pedido de confirmação ou "Pedir sinal" (grava o valor e manda a cobrança).`

- [ ] **Passo 6: rodar**

Rodar: `pnpm vitest run tests/db/request-deposit.test.ts`
Esperado: todos passam, menos "depois de pedido, a folha mostra Cobrar sinal..." (falta `request`, Task 3).

- [ ] **Passo 7: commit**

```bash
git add -- src/features/payments/request-deposit.ts src/lib/errors.ts src/features/messaging/actions.ts tests/db/request-deposit.test.ts
git commit -m "feat(sinal): pedir sinal depois de agendar pelo envio existente" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Dados da folha: `pixKey` e `request` em `loadAppointmentMessages`

**Arquivos:**
- Modificar: `src/features/messaging/appointment-messages.ts` (tipo `AppointmentMessages` ~33-60, `loadRow` ~62-109, retorno de `loadAppointmentMessages` ~215-238)
- Teste: `tests/db/request-deposit.test.ts` (acrescentar)

**Interfaces:**
- Consome: `depositOffer` e `hasPixKey` (Task 1).
- Produz, em `AppointmentMessages`:
  - `pixKey: boolean` — quem recebe este atendimento tem chave Pix.
  - `request: { suggestedCents: number; maxCents: number; canSend: boolean } | null` — null = não oferece "Pedir sinal"; `canSend` = tem chave Pix ou Mercado Pago ativo.

- [ ] **Passo 1: teste que falha (acrescentar ao `describe`)**

```ts
  it("folha oferece Pedir sinal com a % do estabelecimento e diz se tem chave Pix", async () => {
    await admin`update tenants set deposit_pct = 50 where id = ${T}`;
    const id = await appt();
    const { loadAppointmentMessages } = await import("@/features/messaging/appointment-messages");
    const m = await loadAppointmentMessages(T, id, now);
    expect(m.ok && m.data.request).toEqual({ suggestedCents: 4000, maxCents: 8000, canSend: true });
    expect(m.ok && m.data.pixKey).toBe(true);
    await admin`update tenants set pix_key = null where id = ${T}`;
    const off = await loadAppointmentMessages(T, id, now);
    expect(off.ok && off.data.request).toMatchObject({ canSend: false });
    expect(off.ok && off.data.pixKey).toBe(false);
  });

  it("horário confirmado não oferece Pedir sinal", async () => {
    const id = await appt(50, "confirmed");
    const { loadAppointmentMessages } = await import("@/features/messaging/appointment-messages");
    const m = await loadAppointmentMessages(T, id, now);
    expect(m.ok && m.data.request).toBeNull();
  });
```

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `pnpm vitest run tests/db/request-deposit.test.ts`
Esperado: FALHA (`request`/`pixKey` undefined).

- [ ] **Passo 3: implementar**

Em `src/features/messaging/appointment-messages.ts`:

1. Imports:
```ts
import { depositOffer } from "@/features/payments/deposit-request";
import { hasPixKey } from "@/features/payments/payout";
```
2. No tipo `AppointmentMessages`, depois de `optedOut`:
```ts
  /** Quem recebe este atendimento tem chave Pix (linha embaixo de "Pedir sinal" e "Cobrar sinal") */
  pixKey: boolean;
  /**
   * "Pedir sinal": horário pendente, futuro, sem sinal pedido e sem nada pago. Valor sugerido = % de Ajustes ›
   * Pagamentos sobre o que a cliente deve. `canSend` = há como cobrar (chave Pix ou Mercado Pago). null = não oferece.
   */
  request: { suggestedCents: number; maxCents: number; canSend: boolean } | null;
```
3. Em `loadRow`, no select de `tenants`, acrescentar `depositPct: tenants.depositPct,`.
4. No `return ok({...})` de `loadAppointmentMessages`, depois de `optedOut`:
```ts
    pixKey: hasPixKey(t),
    request: (() => {
      const offer = depositOffer(
        {
          status: a.status,
          startsAt: a.startsAt,
          requestedCents: a.depositRequestedCents,
          paidCents: a.paidCents,
          owedCents: a.owedCents,
        },
        t?.depositPct ?? 30,
        now,
      );
      return offer && { ...offer, canSend: hasPixKey(t) || onlineDeposit(t) };
    })(),
```

- [ ] **Passo 4: rodar**

Rodar: `pnpm vitest run tests/db/request-deposit.test.ts tests/db/appointment-messages.test.ts` e `pnpm typecheck`
Esperado: PASSA (inclusive o caso "depois de pedido…" da Task 2).

- [ ] **Passo 5: commit**

```bash
git add -- src/features/messaging/appointment-messages.ts tests/db/request-deposit.test.ts
git commit -m "feat(sinal): folha sabe quando oferecer Pedir sinal e se há chave Pix" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Linha da chave Pix (componente) e status por atendimento

**Arquivos:**
- Criar: `src/features/payments/ui/PixKeyLine.tsx`
- Modificar: `src/features/payments/actions.ts` (depois de `payoutAction`, ~linha 91)
- Teste: `tests/unit/pix-key-line.test.tsx`

**Interfaces:**
- Consome: `PAYOUT_SETTINGS` de `payments/ui/PayoutChip.tsx`, `hasPixKey` (Task 1), `receiverForAppointment`, `mayActOnAppointment`.
- Produz:
  - `PixKeyLine({ has }: { has: boolean })` — só desenho.
  - `PixKeyLineFor({ appointmentId }: { appointmentId: string })` — busca e desenha (some enquanto carrega ou se falhar).
  - `pixKeyStatusAction(appointmentId: unknown): Promise<{ has: boolean } | null>`

- [ ] **Passo 1: teste que falha**

`tests/unit/pix-key-line.test.tsx`:

```tsx
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/payments/actions", () => ({ pixKeyStatusAction: vi.fn(), payoutAction: vi.fn() }));
const { PixKeyLine } = await import("@/features/payments/ui/PixKeyLine");

describe("PixKeyLine", () => {
  it("com chave: só informa, sem atalho", () => {
    const html = renderToStaticMarkup(<PixKeyLine has />);
    expect(html).toContain("Chave Pix cadastrada");
    expect(html).not.toContain("href");
    expect(html).toContain("text-xs");
  });
  it("sem chave: avisa e leva para Pagamentos", () => {
    const html = renderToStaticMarkup(<PixKeyLine has={false} />);
    expect(html).toContain("Sem chave Pix cadastrada");
    expect(html).toContain('href="/pagamentos?aba=configurar"');
    expect(html).toContain("Cadastrar");
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `pnpm vitest run tests/unit/pix-key-line.test.tsx`
Esperado: FALHA (módulo não existe).

- [ ] **Passo 3: ação do servidor**

Em `src/features/payments/actions.ts`, imports:
```ts
import { isUuid } from "@/lib/uuid";
import { mayActOnAppointment } from "@/features/team/appointment-access";
import { hasPixKey } from "./payout";
import { receiverForAppointment } from "./receiver";
```
e a função:
```ts
/** Quem recebe este atendimento tem chave Pix? Alimenta a linha sob "Receber o resto". null = não deu para ver. */
export async function pixKeyStatusAction(appointmentId: unknown): Promise<{ has: boolean } | null> {
  if (!isUuid(appointmentId)) return null;
  const me = await requireTenant();
  if (!(await mayActOnAppointment(me, appointmentId))) return null;
  try {
    const r = await withTenant(me.tenantId, (tx) => receiverForAppointment(tx, appointmentId));
    return r ? { has: hasPixKey(r) } : null;
  } catch {
    return null;
  }
}
```

- [ ] **Passo 4: componente**

`src/features/payments/ui/PixKeyLine.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { pixKeyStatusAction } from "../actions";
import { PAYOUT_SETTINGS } from "./PayoutChip";

/**
 * Linha pequena embaixo de toda ação que manda cobrança com Pix ("Pedir sinal", "Cobrar sinal", "Receber o resto"):
 * diz se a chave está cadastrada; sem chave, atalho para Pagamentos. Nunca mostra a chave.
 */
export function PixKeyLine({ has }: { has: boolean }) {
  return (
    <p className="text-xs font-semibold text-muted">
      {has ? (
        "Chave Pix cadastrada"
      ) : (
        <>
          Sem chave Pix cadastrada ·{" "}
          <Link href={PAYOUT_SETTINGS} className="font-bold text-primary-text underline underline-offset-2">
            Cadastrar
          </Link>
        </>
      )}
    </p>
  );
}

/** Mesma linha para quem não tem o dado à mão (cartão): busca ao montar e some enquanto carrega ou se falhar. */
export function PixKeyLineFor({ appointmentId }: { appointmentId: string }) {
  const [has, setHas] = useState<boolean | null>(null);
  useEffect(() => {
    let gone = false;
    pixKeyStatusAction(appointmentId)
      .then((r) => !gone && setHas(r ? r.has : null))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [appointmentId]);
  return has === null ? null : <PixKeyLine has={has} />;
}
```

- [ ] **Passo 5: rodar**

Rodar: `pnpm vitest run tests/unit/pix-key-line.test.tsx` e `pnpm typecheck`
Esperado: PASSA.

- [ ] **Passo 6: commit**

```bash
git add -- src/features/payments/ui/PixKeyLine.tsx src/features/payments/actions.ts tests/unit/pix-key-line.test.tsx
git commit -m "feat(sinal): linha de chave Pix cadastrada" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Bloco "Pedir sinal" e ligação na folha Mensagens ao cliente

**Arquivos:**
- Criar: `src/features/messaging/ui/RequestDepositItem.tsx`
- Modificar: `src/features/messaging/ui/SendButton.tsx:73-79` (`sentToast`)
- Modificar: `src/features/messaging/ClientMessagesSheet.tsx` (tipo `Which` linha 19; `send` ~145-166; item "confirm" ~258-300; prop `extra` do `Item`)
- Teste: `tests/unit/request-deposit-item.test.tsx`

**Interfaces:**
- Consome: `AppointmentMessages.request` e `.pixKey` (Task 3), `PixKeyLine` (Task 4), `validDepositCents` (Task 1), `sendAppointmentMessageAction(id, "deposit", cents)` (Task 2), `SendButton`/`SendState`.
- Produz: `RequestDepositItem(props: { suggestedCents: number; maxCents: number; canSend: boolean; pixKey: boolean; blocked: boolean; state: SendState; onSend: (cents: number) => void })`.

- [ ] **Passo 1: teste que falha**

`tests/unit/request-deposit-item.test.tsx`:

```tsx
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/payments/actions", () => ({ pixKeyStatusAction: vi.fn(), payoutAction: vi.fn() }));
const { RequestDepositItem } = await import("@/features/messaging/ui/RequestDepositItem");

afterEach(cleanup);

const show = (over: Partial<Parameters<typeof RequestDepositItem>[0]> = {}) => {
  const onSend = vi.fn();
  render(
    <RequestDepositItem
      suggestedCents={2400}
      maxCents={8000}
      canSend
      pixKey
      blocked={false}
      state="idle"
      onSend={onSend}
      {...over}
    />,
  );
  return onSend;
};

describe("RequestDepositItem", () => {
  it("começa com o valor sugerido e manda os centavos", () => {
    const onSend = show();
    screen.getByRole("heading", { name: "Pedir sinal" });
    expect(screen.getByLabelText("Valor do sinal")).toHaveValue("24,00");
    screen.getByText("Chave Pix cadastrada");
    fireEvent.click(screen.getByRole("button", { name: "Enviar agora" }));
    expect(onSend).toHaveBeenCalledWith(2400);
  });

  it("valor editado com máscara BR", () => {
    const onSend = show();
    fireEvent.change(screen.getByLabelText("Valor do sinal"), { target: { value: "3500" } });
    expect(screen.getByLabelText("Valor do sinal")).toHaveValue("35,00");
    fireEvent.click(screen.getByRole("button", { name: "Enviar agora" }));
    expect(onSend).toHaveBeenCalledWith(3500);
  });

  it("acima do total ou vazio: avisa e não manda", () => {
    const onSend = show();
    fireEvent.change(screen.getByLabelText("Valor do sinal"), { target: { value: "9000" } });
    screen.getByText(/até R\$\s80,00/);
    expect(screen.getByRole("button", { name: "Enviar agora" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Valor do sinal"), { target: { value: "" } });
    expect(screen.getByRole("button", { name: "Enviar agora" })).toBeDisabled();
    expect(onSend).not.toHaveBeenCalled();
  });

  it("sem chave Pix e sem Mercado Pago: desabilitado com o aviso e o atalho", () => {
    show({ canSend: false, pixKey: false });
    expect(screen.getByRole("button", { name: "Enviar agora" })).toBeDisabled();
    screen.getByText(/Sem chave Pix cadastrada/);
    expect(screen.getByRole("link", { name: "Cadastrar" })).toHaveAttribute("href", "/pagamentos?aba=configurar");
  });

  it("com Mercado Pago e sem chave: envia (vai o link) e a linha avisa da chave", () => {
    show({ canSend: true, pixKey: false });
    expect(screen.getByRole("button", { name: "Enviar agora" })).toBeEnabled();
    screen.getByText(/Sem chave Pix cadastrada/);
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `pnpm vitest run tests/unit/request-deposit-item.test.tsx`
Esperado: FALHA (módulo não existe).

- [ ] **Passo 3: componente**

`src/features/messaging/ui/RequestDepositItem.tsx`:

```tsx
"use client";

import { useState } from "react";
import { IconTile } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import { maskMoney, parseMoney } from "@/lib/money";
import { validDepositCents } from "@/features/payments/deposit-request";
import { PixKeyLine } from "@/features/payments/ui/PixKeyLine";
import { SendButton, type SendState } from "./SendButton";

/**
 * "Pedir sinal" (21/12): horário sem sinal pedido e sem nada pago. Valor sugerido pela % do estabelecimento,
 * editável (máscara BR, de R$ 0,01 até o que a cliente deve). Quem envia é a folha (`onSend` com os centavos).
 */
export function RequestDepositItem({
  suggestedCents,
  maxCents,
  canSend,
  pixKey,
  blocked,
  state,
  onSend,
}: {
  suggestedCents: number;
  maxCents: number;
  /** Há como cobrar: chave Pix ou Mercado Pago ativo */
  canSend: boolean;
  pixKey: boolean;
  /** WhatsApp desconectado ou cliente com SAIR */
  blocked: boolean;
  state: SendState;
  onSend: (cents: number) => void;
}) {
  const [amount, setAmount] = useState(() => maskMoney(String(suggestedCents)));
  const cents = parseMoney(amount);
  const valid = validDepositCents(cents, maxCents);
  return (
    <section className="glass grid gap-2.5 rounded-2xl p-4" aria-labelledby="msg-deposit">
      <div className="flex items-center gap-3">
        <IconTile name="pix" tint="orange" />
        <div className="min-w-0">
          <h3 id="msg-deposit" className="text-base font-bold">
            Pedir sinal
          </h3>
          <p className="text-sm font-semibold text-muted">Garante o horário: vai o link ou a chave Pix para pagar.</p>
        </div>
      </div>
      <label className="grid gap-1">
        <span className="text-sm font-bold">Valor do sinal</span>
        <span className="flex min-h-12 items-center gap-2 rounded-xl bg-soft px-3">
          <span className="text-base font-bold text-muted">R$</span>
          <input
            aria-label="Valor do sinal"
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(maskMoney(e.target.value))}
            className="min-w-0 flex-1 bg-transparent text-base font-bold outline-none"
          />
        </span>
      </label>
      {amount && !valid ? (
        <p role="alert" className="text-sm font-semibold text-fail">
          Use um valor de R$ 0,01 até {formatBRL(maxCents)}.
        </p>
      ) : null}
      <SendButton
        state={state}
        sent={false}
        disabled={blocked || !canSend || !valid || state === "sending"}
        onClick={() => valid && onSend(cents)}
      />
      <PixKeyLine has={pixKey} />
    </section>
  );
}
```

Nota: `formatBRL` vem de `@/lib/dates` (como no resto da folha). O texto do erro casa com o teste `/até R\$\s80,00/`.

- [ ] **Passo 4: rodar o teste do componente**

Rodar: `pnpm vitest run tests/unit/request-deposit-item.test.tsx`
Esperado: PASSA.

- [ ] **Passo 5: toast do envio**

Em `src/features/messaging/ui/SendButton.tsx`, trocar `sentToast` por:

```ts
export function sentToast(
  which: "booking" | "confirm" | "deposit",
  resend: boolean,
  first: string,
  deposit: boolean,
): string {
  if (which === "deposit") return `Pedido de sinal enviado para ${first}`;
  if (which === "booking")
    return resend ? `Agendamento enviado de novo para ${first}` : `Mensagem de agendamento enviada para ${first}`;
  if (deposit)
    return resend ? `Cobrança do sinal enviada de novo para ${first}` : `Cobrança do sinal enviada para ${first}`;
  return resend ? `Mensagem enviada de novo para ${first}` : `Pedido de confirmação enviado para ${first}`;
}
```

- [ ] **Passo 6: ligar na folha**

Em `src/features/messaging/ClientMessagesSheet.tsx`:

1. Imports:
```ts
import { PixKeyLine } from "@/features/payments/ui/PixKeyLine";
import { RequestDepositItem } from "./ui/RequestDepositItem";
```
2. `type Which = "booking" | "confirm" | "deposit";` (o `Item` continua recebendo só `"booking" | "confirm"`: trocar o tipo da prop `which` do `Item` para `Exclude<Which, "deposit">`).
3. Trocar `send(which: Which)` por:
```ts
  function send(which: Which, depositCents?: number) {
    const resend = which === "booking" ? !!data?.booking.sentLabel : which === "confirm" ? !!data?.confirm.sentLabel : false;
    setAsking(null);
    setResult(null);
    setBusy(which);
    start(async () => {
      const r = await sendAppointmentMessageAction(id, which, depositCents).catch(() => null);
      setBusy(null);
      if (!r || !r.ok) {
        const code = r ? r.code : "NETWORK";
        setResult({ which, ok: false });
        notify.error(code, code === "WHATSAPP_UNAVAILABLE" || code === "NETWORK" ? () => send(which, depositCents) : undefined);
        if (
          code === "WHATSAPP_OFFLINE" ||
          code === "CLIENT_OPTED_OUT" ||
          code === "MESSAGE_JUST_SENT" ||
          code === "DEPOSIT_ALREADY_REQUESTED"
        )
          load();
        return;
      }
      setResult({ which, ok: true });
      notify.success(sentToast(which, resend, first, !!data?.confirm.deposit));
      load();
    });
  }
```
   (`asking`, `busy`, `result` já são `Which`; seguem compatíveis.)
4. No `Item` do "confirm", trocar `extra={data.confirm.deposit ? <PayoutChip /> : null}` por:
```tsx
                  extra={
                    data.confirm.deposit ? (
                      <div className="grid gap-1">
                        <PayoutChip />
                        <PixKeyLine has={data.pixKey} />
                      </div>
                    ) : null
                  }
```
5. Logo depois do `Item` "confirm" (antes de `{data.balance ? ...}`):
```tsx
                {data.request ? (
                  <RequestDepositItem
                    suggestedCents={data.request.suggestedCents}
                    maxCents={data.request.maxCents}
                    canSend={data.request.canSend}
                    pixKey={data.pixKey}
                    blocked={blocked}
                    state={busy === "deposit" ? "sending" : result?.which === "deposit" ? (result.ok ? "done" : "failed") : "idle"}
                    onSend={(cents) => send("deposit", cents)}
                  />
                ) : null}
```
   Depois do envio, `load()` traz `request: null` e `confirm.deposit` preenchido: o bloco some e o 2º item vira "Cobrar sinal" (comportamento já existente).
6. Atualizar o JSDoc do `ClientMessagesSheet` com uma linha: `"Pedir sinal" (21/12) quando o horário pendente não tem sinal pedido nem nada pago.`

- [ ] **Passo 7: rodar tudo da unidade + tipos**

Rodar: `pnpm vitest run tests/unit && pnpm typecheck && pnpm lint`
Esperado: PASSA.

- [ ] **Passo 8: commit**

```bash
git add -- src/features/messaging/ui/RequestDepositItem.tsx src/features/messaging/ui/SendButton.tsx src/features/messaging/ClientMessagesSheet.tsx tests/unit/request-deposit-item.test.tsx
git commit -m "feat(sinal): Pedir sinal em Mensagens ao cliente com aviso de chave Pix" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Linha do Pix sob "Receber o resto" no cartão

**Arquivos:**
- Modificar: `src/features/appointments/AppointmentCard.tsx` (import no topo; bloco do `PaymentSheet` ~271-327)
- Teste: e2e na Task 7 (o desenho da linha já tem unidade na Task 4)

**Interfaces:**
- Consome: `PixKeyLineFor({ appointmentId })` (Task 4).

- [ ] **Passo 1: implementar**

Import:
```ts
import { PixKeyLineFor } from "@/features/payments/ui/PixKeyLine";
```

Logo depois do fechamento `</PaymentSheet>) : null}` do bloco de pagamento, acrescentar:

```tsx
      {payment?.state === "deposit" && !stalePaid && status !== "cancelled" && status !== "no_show" ? (
        <div className="-mt-1 px-3">
          <PixKeyLineFor appointmentId={id} />
        </div>
      ) : null}
```

(`payment.state === "deposit"` é exatamente quando o gatilho diz "Receber o resto".)

- [ ] **Passo 2: conferir**

Rodar: `pnpm typecheck && pnpm lint && pnpm vitest run tests/unit`
Esperado: PASSA.

- [ ] **Passo 3: commit**

```bash
git add -- src/features/appointments/AppointmentCard.tsx
git commit -m "feat(sinal): aviso de chave Pix sob Receber o resto" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: e2e da tela

**Arquivos:**
- Modificar: `tests/e2e/sinal-pendente.spec.ts` (acrescentar dois testes no fim)

**Interfaces:**
- Consome: tela das Tasks 5 e 6. Textos: heading "Pedir sinal", campo "Valor do sinal", "Chave Pix cadastrada", "Sem chave Pix cadastrada", link "Cadastrar", botão "Enviar agora".

- [ ] **Passo 1: escrever os testes**

Acrescentar ao fim de `tests/e2e/sinal-pendente.spec.ts`:

```ts
// Pedir sinal depois de agendar: horário sem sinal pedido mostra "Pedir sinal" com a % de Ajustes › Pagamentos e a
// linha da chave Pix. O envio de verdade é coberto em tests/db/request-deposit.test.ts (o e2e não tem WhatsApp falso).
async function agendaSemSinal(page: import("@playwright/test").Page, nome: string, telefone: string) {
  await page.goto("/servicos");
  await page.getByRole("button", { name: "Criar serviço" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Nome", exact: true }).fill("Alongamento");
  await page.getByRole("dialog").getByRole("textbox", { name: /Preço/ }).fill("80,00");
  await page.getByRole("dialog").getByRole("button", { name: "Criar serviço" }).click();
  await expect(page.getByText("Serviço criado")).toBeVisible();
  await page.goto("/clientes");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  await page.getByLabel("Nome").fill(nome);
  await page.getByLabel("WhatsApp").fill(telefone);
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente cadastrado")).toBeVisible();
  const day = addDays(todayStr(), 2);
  await page.goto(`/calendario?d=${day}`);
  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  await preencheAgendar(page, { cliente: new RegExp(nome), servicos: [/Alongamento/], hora: "08:30" });
  await page.getByRole("button", { name: "Agendar", exact: true }).last().click();
  await page.getByRole("button", { name: "Fechar" }).click();
}

test("pedir sinal: aparece com o valor sugerido e diz que a chave Pix está cadastrada", async ({ page }, info) => {
  await agendaSemSinal(page, "Bia Ramos", "11912340011");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`update tenants set pix_key = 'bia@pix.com', deposit_mode = 'pix_key', deposit_pct = 30
    where id in (select tenant_id from clients where name = 'Bia Ramos')`;
  await sql.end();
  await page.reload();

  await page.getByRole("button", { name: /Bia Ramos/ }).click();
  await page.getByRole("button", { name: /Mensagens ao cliente/ }).click();
  const folha = page.getByRole("dialog", { name: "Mensagens para Bia" });
  await expect(folha.getByRole("heading", { name: "Pedir sinal" })).toBeVisible();
  await expect(folha.getByLabel("Valor do sinal")).toHaveValue("24,00");
  await expect(folha.getByText("Chave Pix cadastrada")).toBeVisible();
  if (process.env.PRINTS_DIR)
    await page.screenshot({ path: `${process.env.PRINTS_DIR}/${info.project.name}-folha-pedir-sinal.png` });
});

test("pedir sinal: sem chave Pix e sem Mercado Pago fica desabilitado com atalho para cadastrar", async ({ page }) => {
  await agendaSemSinal(page, "Cris Lima", "11912340022");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`update tenants set pix_key = null, deposit_mode = 'pix_key'
    where id in (select tenant_id from clients where name = 'Cris Lima')`;
  await sql.end();
  await page.reload();

  await page.getByRole("button", { name: /Cris Lima/ }).click();
  await page.getByRole("button", { name: /Mensagens ao cliente/ }).click();
  const folha = page.getByRole("dialog", { name: "Mensagens para Cris" });
  const bloco = folha.locator("section", { has: page.getByRole("heading", { name: "Pedir sinal" }) });
  await expect(bloco.getByRole("button", { name: "Enviar agora" })).toBeDisabled();
  await expect(bloco.getByText(/Sem chave Pix cadastrada/)).toBeVisible();
  await expect(bloco.getByRole("link", { name: "Cadastrar" })).toHaveAttribute("href", "/pagamentos?aba=configurar");
});
```

- [ ] **Passo 2: rodar**

Rodar: `pnpm test:e2e tests/e2e/sinal-pendente.spec.ts`
Esperado: os 3 testes do arquivo passam. Se o seletor do agendar mudou, ajustar só pelo helper `preencheAgendar` (não mexer na tela para o teste).

- [ ] **Passo 3: commit**

```bash
git add -- tests/e2e/sinal-pendente.spec.ts
git commit -m "test(sinal): e2e de Pedir sinal e aviso de chave Pix" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Fichas dos módulos, verificação final e graphify

**Arquivos:**
- Modificar: `docs/modulos/carteira.md` (seção "Link agendado", depois da linha de "Envio")
- Modificar: `docs/modulos/lembretes.md` (seção "Mensagens ao cliente no cartão")
- Modificar: `docs/modulos/whatsapp.md` (linha ~97, "Linha 'Mensagens ao cliente'…")

- [ ] **Passo 1: carteira.md** — nova subseção logo depois de "Link agendado (04/12, migration 0093)":

```markdown
## Pedir sinal depois de agendar (21/12, sem migration)
- "Pedir sinal" em Mensagens ao cliente (`messaging/ui/RequestDepositItem`): só para horário `pending_confirmation`, futuro, sem `deposit_requested_cents` e sem nada pago (`payments/deposit-request.canRequestDeposit`). Valor sugerido = `suggestedDeposit(owed, tenants.deposit_pct)`, editável de R$ 0,01 até o que a cliente deve.
- Envio: `payments/request-deposit.requestDepositNow` grava o pedido (só se continua sem pedido) e chama `sendDepositLinkNow` (mesmo texto, trava e Pix copia e cola). Não saiu = o pedido volta a `null`. Sem chave Pix e sem Mercado Pago = `PAY_NO_WAY` antes de gravar. Ação: `sendAppointmentMessageAction(id, "deposit", cents)` (permissão, só leitura e limite diário de mensagens manuais).
- Chave Pix: `payments/payout.hasPixKey` é a verdade única (tela e envio). Linha `payments/ui/PixKeyLine` ("Chave Pix cadastrada" / "Sem chave Pix cadastrada · Cadastrar" → `/pagamentos?aba=configurar`) sob "Pedir sinal", "Cobrar sinal" e "Receber o resto" (cartão, via `pixKeyStatusAction`). Olha a chave de quem recebe o atendimento (`receiverOf`).
- Horário já confirmado não oferece "Pedir sinal" (ficaria fora de `isReserved`).
- Testes: `tests/unit/deposit-request`, `pix-key-line`, `request-deposit-item`; `tests/db/request-deposit.test.ts`; e2e `sinal-pendente.spec.ts`.
```

- [ ] **Passo 2: lembretes.md** — na seção "Mensagens ao cliente no cartão", acrescentar o item:

```markdown
- **Pedir sinal** (21/12): 3º bloco quando o horário pendente não tem sinal pedido nem nada pago; valor editável e envio pelo caminho do link do sinal (ver [carteira.md](carteira.md)). Depois de enviado, o 2º item vira "Cobrar sinal". Linha da chave Pix sob "Pedir sinal" e "Cobrar sinal" (`AppointmentMessages.pixKey`).
```

- [ ] **Passo 3: whatsapp.md** — na linha da folha "Mensagens ao cliente" (~97), acrescentar ao fim: ` Itens: Agendamento, Pedido de confirmação/Cobrar sinal e, sem sinal pedido, Pedir sinal (21/12).`

- [ ] **Passo 4: verificação completa**

Rodar: `pnpm typecheck && pnpm lint && pnpm test` (com `DATABASE_URL` do Postgres local `_test`) e `pnpm test:e2e tests/e2e/sinal-pendente.spec.ts tests/e2e/mensagens.spec.ts tests/e2e/pagamento.spec.ts`
Esperado: tudo verde. Revisão de segurança dos arquivos tocados: `requestDepositNow` só roda depois de `mayActOnAppointment` e dentro de `withTenant`; `pixKeyStatusAction` idem; nenhum log com chave, telefone ou texto.

- [ ] **Passo 5: commit das fichas**

```bash
git add -- docs/modulos/carteira.md docs/modulos/lembretes.md docs/modulos/whatsapp.md
git commit -m "docs(sinal): fichas de Pedir sinal e aviso de chave Pix" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Passo 6: graphify**

Rodar: `graphify update .` (índice fica fora do git; nada a commitar).

- [ ] **Passo 7: avisar o Fernando**

Mexeu só na web (folha e cartão) e em `payments/scheduled-link.ts` (refatoração sem mudança de comportamento, mas o worker usa): **web e worker precisam de Redeploy** no Railway. Sem migration.

---

## Riscos conhecidos

- **Horário confirmado fica de fora** (Decisão 1). Se o Fernando quiser pedir sinal de quem já respondeu 1, precisa de uma etapa que volte o horário para pendente e acerte os lembretes.
- **Corrida curta com o worker:** entre gravar o pedido e o `sendDepositLinkNow` terminar, a rodada do 1º aviso pode pegar o horário e mandar o "sinal pendente". A trava de 12 h (`recentUnpaidWarning`, que olha `deposit_link_sent_at`) cobre o caso comum depois do envio; antes dele a janela é de milissegundos.
- **Desfazer depois de falha** só limpa se o valor ainda é o que gravamos; se o worker de instruções (`pay-instructions`) tiver mandado algo nesse meio, o pedido fica (correto: algo saiu).
- **`PayoutChip` + linha do Pix** no "Cobrar sinal" podem parecer repetidos no modo Pix; avaliar na revisão visual (Decisão 7).
