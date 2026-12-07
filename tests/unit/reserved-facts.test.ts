import { describe, expect, it } from "vitest";
import { reservedFacts } from "@/features/appointments/reserved-facts";

const base = {
  client: "Ana",
  service: "Corte",
  startsAt: "2026-12-09T12:00:00.000Z", // qua 09:00 (UTC-3)
  endsAt: "2026-12-09T13:00:00.000Z",
  leftCents: 3000,
  full: false,
  linkExpiresAt: null,
  linkAt: null,
};
const now = new Date("2026-12-07T15:00:00.000Z"); // seg 12:00

describe("reservedFacts", () => {
  it("sem link aberto: aguardando pagamento", () => {
    const f = reservedFacts(base, now);
    expect(f.title).toBe("Horário reservado para Ana");
    expect(f.when).toContain("09:00–10:00 · Corte");
    expect(f.pay).toBe("Sinal R$ 30,00 · aguardando pagamento".replace("R$ ", "R$ "));
  });

  it("link aberto: mostra quando vence; pedido total diz Pagamento", () => {
    const f = reservedFacts({ ...base, full: true, linkExpiresAt: "2026-12-07T21:00:00.000Z" }, now);
    expect(f.pay).toBe("Pagamento R$ 30,00 · link vence hoje às 18:00");
  });

  it("link agendado: mostra o dia em que sai", () => {
    const f = reservedFacts({ ...base, linkAt: "2026-12-08T12:00:00.000Z" }, now);
    expect(f.pay).toBe("Sinal R$ 30,00 · link sai amanhã às 09:00");
  });
});
