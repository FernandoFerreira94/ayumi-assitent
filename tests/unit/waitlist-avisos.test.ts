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

describe("avisos da lista de espera: oferta pelo WhatsApp", () => {
  const now = new Date("2030-05-15T12:00:00-03:00");
  const r = row(["Ana", "Bia"]);
  const key = `e0|${r.slotStart.toISOString()}`;
  const at = new Date(now.getTime() - 3 * 60_000).toISOString();

  it("oferta aberta mostra 'Oferta enviada há 3 min' e leva a oferta", () => {
    const [a] = waitlistAvisos([r], new Map([[key, { stage: "offered" as const, at }]]), now);
    expect(a.hint).toBe("Oferta enviada há 3 min · Ana");
    expect(a.waitlist?.offer).toEqual({ stage: "offered", at });
  });
  it("recusada ainda conta como aberta; tomada por outra volta à frase da fila", () => {
    const [a] = waitlistAvisos([r], new Map([[key, { stage: "declined" as const, at }], ]), now);
    expect(a.hint).toBe("Oferta enviada há 3 min · Ana");
    const [b] = waitlistAvisos([r], new Map([[key, { stage: "taken" as const, at }]]), now);
    expect(b.hint).toBe("2 pessoas querem: Ana, Bia");
  });
  it("sem oferta: nula, e a fila inteira vai para a folha com os dias de espera", () => {
    const withDates: Row = { ...r, entries: r.entries.map((e) => ({ ...e, createdAt: new Date(now.getTime() - 6 * 86_400_000) })) };
    const [a] = waitlistAvisos([withDates], new Map(), now);
    expect(a.waitlist?.offer).toBeNull();
    expect(a.waitlist?.entries.map((e) => [e.id, e.days])).toEqual([["e0", 6], ["e1", 6]]);
  });
});
