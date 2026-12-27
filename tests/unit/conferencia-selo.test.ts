import { describe, expect, it, vi } from "vitest";
import type { Tx } from "@/db/client";
import { ensaio, mesmoHorario, seloDe, type Horario } from "@/features/conferencia/server";
import type { Outcome } from "@/features/wallet/rules";

const horario: Horario = {
  id: "a",
  clientId: "c1",
  clientName: "Ana",
  service: "Unha",
  professionalId: "p1",
  professional: null,
  startsAt: "2030-06-10T12:00:00.000Z",
  endsAt: "2030-06-10T13:00:00.000Z",
  status: "confirmed",
  priceCents: 9000,
  paidCents: 3000,
  temPacote: false,
  baixaCents: 0,
  awaitingOwner: false,
  hasPhone: true,
  optedOut: false,
  cancelNoticeOn: true,
};
const wallet: Outcome = { toCredit: 3000, retained: 0, sessionBack: false, late: false };

describe("selo da conferência", () => {
  it("mesmos dados, mesmo selo", () => {
    expect(seloDe({ ...horario }, { ...wallet })).toBe(seloDe(horario, wallet));
  });

  it.each([
    ["status", { status: "done" as const }],
    ["começo", { startsAt: "2030-06-10T14:00:00.000Z" }],
    ["fim", { endsAt: "2030-06-10T14:00:00.000Z" }],
    ["serviço", { service: "Escova" }],
    ["valor", { priceCents: 9500 }],
    ["pago", { paidCents: 0 }],
    ["cliente", { clientId: "c2" }],
    ["profissional", { professionalId: "p2" }],
  ])("mudou %s: selo diferente", (_, mudanca) => {
    expect(seloDe({ ...horario, ...mudanca }, wallet)).not.toBe(seloDe(horario, wallet));
  });

  it("parte do horário: vale sem saber o destino do dinheiro", () => {
    const selo = seloDe(horario, wallet);
    expect(mesmoHorario(horario, selo)).toBe(true);
    expect(mesmoHorario(horario, seloDe(horario, null))).toBe(true);
    for (const mudanca of [{ startsAt: "2030-06-11T12:00:00.000Z" }, { clientId: "c2" }, { professionalId: "p2" }])
      expect(mesmoHorario({ ...horario, ...mudanca }, selo)).toBe(false);
    expect(mesmoHorario(horario, "")).toBe(false);
  });

  it.each([
    ["crédito", { toCredit: 300 }],
    ["sinal retido", { retained: 2700 }],
    ["sessão", { sessionBack: true }],
  ])("mudou o efeito (%s): selo diferente", (_, mudanca) => {
    expect(seloDe(horario, { ...wallet, ...mudanca })).not.toBe(seloDe(horario, wallet));
  });

  it("sem acerto de dinheiro é diferente de um acerto zerado", () => {
    expect(seloDe(horario, null)).not.toBe(seloDe(horario, { toCredit: 0, retained: 0, sessionBack: false, late: false }));
  });
});

describe("ensaio", () => {
  // Savepoint falso: registra se o erro chegou ao `transaction`, que é o que faz o banco desfazer
  const fake = () => {
    const log: string[] = [];
    const tx = {
      transaction: async (fn: (sp: unknown) => Promise<unknown>) => {
        try {
          const r = await fn("sp");
          log.push("gravou");
          return r;
        } catch (e) {
          log.push("desfez");
          throw e;
        }
      },
    } as unknown as Tx;
    return { tx, log };
  };

  it("devolve o resultado e sempre desfaz", async () => {
    const { tx, log } = fake();
    const fn = vi.fn(async () => 42);
    expect(await ensaio(tx, fn)).toBe(42);
    expect(fn).toHaveBeenCalledWith("sp");
    expect(log).toEqual(["desfez"]);
  });

  it("erro de verdade continua subindo", async () => {
    const { tx, log } = fake();
    await expect(ensaio(tx, async () => Promise.reject(new Error("banco caiu")))).rejects.toThrow("banco caiu");
    expect(log).toEqual(["desfez"]);
  });
});
