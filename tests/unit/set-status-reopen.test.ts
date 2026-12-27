// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setStatus } from "@/features/appointments/core";
import type { Status } from "@/features/appointments/schema";
import { recordPayment, settleStatusChange } from "@/features/wallet/core";

/** O que está pago no atendimento; o acerto de cancelar/faltar tira daqui e voltar devolve */
const ledger = vi.hoisted(() => ({ paid: 0, credit: 0 }));

vi.mock("@/features/clients/birthday-gift", () => ({ syncGiftWithStatus: vi.fn() }));
vi.mock("@/features/consumption/core", () => ({ undoConsumption: vi.fn() }));
vi.mock("@/features/wallet/core", async (original) => ({
  ...(await original<typeof import("@/features/wallet/core")>()),
  appointmentPaidCents: vi.fn(async () => ledger.paid),
  recordPayment: vi.fn(),
  reverseAppointmentPayments: vi.fn(),
  settleStatusChange: vi.fn(async (_tx: unknown, _a: unknown, prev: string) => {
    if (prev === "cancelled" || prev === "no_show") ledger.paid += ledger.credit;
    return null;
  }),
}));

/** Cada consulta devolve a mesma linha: o que `setStatus` e o retorno previsto leem dela */
function fakeTx(status: Status) {
  const row = {
    startsAt: new Date("2020-01-05T10:00:00-03:00"),
    status,
    serviceId: "S1",
    returnDays: null,
    tenantId: "t1",
    clientId: "C1",
    priceCents: 10000,
    paymentMethod: null,
  };
  const query: unknown = new Proxy(() => query, {
    get: (_, key) => (key === "then" ? (done: (rows: unknown[]) => void) => done([row]) : query),
  });
  const tx = { select: () => query, update: () => query, transaction: (fn: (sp: unknown) => unknown) => fn(tx) };
  return tx as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(ledger, { paid: 0, credit: 3000 });
});

describe("voltar de cancelado ou falta para concluído não conta o dinheiro duas vezes", () => {
  it.each(["cancelled", "no_show"] as const)("de %s: desfaz o acerto antes de calcular o que falta", async (before) => {
    await setStatus(fakeTx(before), "A1", "done");
    expect(recordPayment).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.objectContaining({ amountCents: 7000 }));
    expect(settleStatusChange).toHaveBeenCalledTimes(1);
  });

  it("tudo já pago antes de cancelar: nada a receber", async () => {
    ledger.credit = 10000;
    await setStatus(fakeTx("cancelled"), "A1", "done");
    expect(recordPayment).not.toHaveBeenCalled();
  });
});
