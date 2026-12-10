import { describe, expect, it } from "vitest";
import { waitlistAvisos } from "@/features/notifications/core";

type Row = Parameters<typeof waitlistAvisos>[0][number];
// 2030-05-16 é quinta
const row = (names: string[], time = "14:00"): Row => ({
  slotStart: new Date(`2030-05-16T${time}:00-03:00`),
  date: "2030-05-16",
  time,
  serviceId: "s1",
  serviceIds: ["s1"],
  serviceName: "Limpeza de pele",
  entries: names.map((n, i) => ({ id: `e${i}`, clientId: `c${i}`, clientName: `${n} Souza` })),
});
const text = (r: Row) => {
  const [a] = waitlistAvisos([r]);
  return `${a.title}. ${a.hint}`;
};

describe("avisos da lista de espera", () => {
  it("uma pessoa", () => expect(text(row(["Ana"]))).toBe("Abriu qui 16/05 · 14h. Ana quer esse horário"));
  it("duas pessoas", () => expect(text(row(["Ana", "Bia"]))).toBe("Abriu qui 16/05 · 14h. 2 pessoas querem: Ana, Bia"));
  it("três pessoas listam todas", () =>
    expect(text(row(["Ana", "Bia", "Cris"]))).toBe("Abriu qui 16/05 · 14h. 3 pessoas querem: Ana, Bia, Cris"));
  it("quatro pessoas resumem", () =>
    expect(text(row(["Ana", "Bia", "Cris", "Dani"]))).toBe("Abriu qui 16/05 · 14h. 4 pessoas querem: Ana, Bia e mais 2"));
  it("hora quebrada mostra os minutos", () =>
    expect(text(row(["Ana"], "14:30"))).toBe("Abriu qui 16/05 · 14h30. Ana quer esse horário"));
  it("tom info, ações da 1ª da fila e texto do convite", () => {
    const [a] = waitlistAvisos([row(["Ana", "Bia"])]);
    expect(a.tone).toBe("info");
    expect(a.waitlist).toMatchObject({
      clientId: "c0",
      entryId: "e0",
      date: "2030-05-16",
      time: "14:00",
      serviceIds: ["s1"],
      chatText: "Oi, Ana! Abriu um horário na quinta, 16/05, às 14h para Limpeza de pele. Quer que eu reserve para você?",
    });
  });
});
