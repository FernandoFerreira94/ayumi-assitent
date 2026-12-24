import { describe, expect, it } from "vitest";
import { appointmentHref, confirmations, deltaPct, groupUpcoming, pickNext, sameDayPrevMonth, sameTimeNext, untilLabel, upcoming } from "@/features/dashboard/rules";

const at = (h: string) => new Date(`2026-11-18T${h}:00-03:00`);
const row = (s: string, e: string, status: "confirmed" | "done" | "pending_confirmation" | "no_show" | "reschedule_requested" | "cancelled") => ({
  startsAt: at(s),
  endsAt: at(e),
  status,
});

describe("pickNext", () => {
  const rows = [row("08:00", "09:00", "done"), row("10:00", "11:00", "confirmed"), row("11:00", "12:00", "pending_confirmation"), row("13:00", "14:00", "no_show")];
  it("pega quem está sendo atendida agora", () => {
    const r = pickNext(rows, at("10:30"))!;
    expect(r.current).toBe(true);
    expect(r.row.startsAt).toEqual(at("10:00"));
    expect(r.after?.startsAt).toEqual(at("11:00"));
  });
  it("pega a próxima e ignora concluído e falta", () => {
    const r = pickNext(rows, at("09:10"))!;
    expect(r.current).toBe(false);
    expect(r.row.startsAt).toEqual(at("10:00"));
  });
  it("null quando não sobra ninguém", () => {
    expect(pickNext(rows, at("12:30"))).toBeNull();
  });
});

describe("untilLabel", () => {
  it("formata minutos e horas", () => {
    expect(untilLabel(at("10:20"), at("10:00"))).toBe("em 20 min");
    expect(untilLabel(at("12:05"), at("10:00"))).toBe("em 2h05");
    expect(untilLabel(at("12:00"), at("10:00"))).toBe("em 2h");
    expect(untilLabel(at("09:00"), at("10:00"))).toBe("agora");
  });
});

describe("confirmations", () => {
  it("conta confirmados (inclui concluídos) e sem resposta, sem contar falta", () => {
    const c = confirmations([{ status: "confirmed" }, { status: "done" }, { status: "pending_confirmation" }, { status: "reschedule_requested" }, { status: "no_show" }]);
    expect(c).toEqual({ total: 4, confirmed: 2, waiting: 1, reschedule: 1 });
  });
});

describe("deltaPct e sameDayPrevMonth", () => {
  it("compara com o mês anterior", () => {
    expect(deltaPct(112, 100)).toBe(12);
    expect(deltaPct(50, 0)).toBeNull();
  });
  it("limita ao último dia do mês anterior e vira o ano", () => {
    expect(sameDayPrevMonth("2026-03-31")).toBe("2026-02-28");
    expect(sameDayPrevMonth("2026-01-15")).toBe("2025-12-15");
  });
});

describe("upcoming", () => {
  const withId = (id: string, r: ReturnType<typeof row>) => ({ ...r, id });
  it("conta os abertos futuros e lista os outros sem o next", () => {
    const rows = [
      withId("a", row("08:00", "09:00", "done")),
      withId("b", row("10:00", "11:00", "confirmed")),
      withId("c", row("11:00", "12:00", "pending_confirmation")),
      withId("d", row("13:00", "14:00", "reschedule_requested")),
    ];
    const r = upcoming(rows, at("09:30"), "b");
    expect(r.count).toBe(3);
    expect(r.later.map((x) => x.id)).toEqual(["c", "d"]);
  });
  it("atendimento em andamento conta", () => {
    const rows = [withId("a", row("10:00", "11:00", "confirmed")), withId("b", row("12:00", "13:00", "confirmed"))];
    const r = upcoming(rows, at("10:30"), "a");
    expect(r.count).toBe(2);
    expect(r.later.map((x) => x.id)).toEqual(["b"]);
  });
  it("só concluídos/falta não conta ninguém", () => {
    const rows = [withId("a", row("08:00", "09:00", "done")), withId("b", row("10:00", "11:00", "no_show")), withId("c", row("12:00", "13:00", "cancelled"))];
    expect(upcoming(rows, at("07:00"), null)).toEqual({ count: 0, later: [] });
  });
  it("limita a lista a 5", () => {
    const rows = Array.from({ length: 8 }, (_, i) => withId(`r${i}`, row(`1${i}:00`, `1${i}:30`, "confirmed")));
    const r = upcoming(rows, at("09:00"), "r0");
    expect(r.count).toBe(8);
    expect(r.later).toHaveLength(5);
    expect(r.later[0].id).toBe("r1");
  });
});

describe("groupUpcoming (Empresa: um bloco por profissional)", () => {
  const pros = [
    { id: "ana", label: "Ana", color: "#e11d48" },
    { id: "bia", label: "Bia", color: "#2563eb" },
    { id: "cris", label: "Cris", color: "#16a34a" },
  ];
  type R = ReturnType<typeof row> & { id: string; professionalId: string };
  const r = (id: string, pro: string, s: string, e: string, status: Parameters<typeof row>[2] = "confirmed"): R => ({
    ...row(s, e, status),
    id,
    professionalId: pro,
  });
  const rows = [
    r("a1", "ana", "10:00", "11:00"),
    r("a2", "ana", "11:00", "12:00", "pending_confirmation"),
    r("a3", "ana", "13:00", "14:00"),
    r("a4", "ana", "14:00", "15:00"),
    r("a5", "ana", "15:00", "16:00"),
    r("a6", "ana", "16:00", "17:00"),
    r("b1", "bia", "08:00", "09:00", "done"),
    r("b2", "bia", "11:20", "12:00"),
    r("c1", "cris", "09:00", "09:30", "done"),
    r("c2", "cris", "12:00", "13:00", "cancelled"),
  ];

  it("conta por profissional, na ordem dela, com a próxima e até `max` depois", () => {
    expect(groupUpcoming(rows, at("10:30"), pros)[0].later.map((x) => x.id)).toEqual(["a2", "a3", "a4", "a5", "a6"]);
    const g = groupUpcoming(rows, at("10:30"), pros, 3);
    expect(g.map((x) => [x.professionalId, x.count])).toEqual([["ana", 6], ["bia", 1], ["cris", 0]]);
    expect(g[0].label).toBe("Ana");
    expect(g[0].color).toBe("#e11d48");
    expect(g[0].next?.row.id).toBe("a1");
    expect(g[0].next?.current).toBe(true);
    expect(g[0].later.map((x) => x.id)).toEqual(["a2", "a3", "a4"]);
    expect(g[1].next?.row.id).toBe("b2");
    expect(g[1].next?.current).toBe(false);
    expect(g[1].later).toEqual([]);
  });

  it("sem ninguém em aberto: count 0 e next null", () => {
    const g = groupUpcoming(rows, at("10:30"), pros);
    expect(g[2]).toMatchObject({ professionalId: "cris", count: 0, next: null, later: [] });
  });

  it("duas com a próxima no mesmo minuto: aviso com a hora e quantas", () => {
    const g = groupUpcoming([r("a", "ana", "11:20", "12:00"), r("b", "bia", "11:20", "12:20"), r("c", "cris", "13:00", "14:00")], at("10:00"), pros);
    expect(sameTimeNext(g)).toEqual({ time: at("11:20"), count: 2 });
  });

  it("vale o horário mais cedo quando há dois empates", () => {
    const g = groupUpcoming(
      // em ordem de horário, como o listDay entrega
      [r("c", "cris", "11:00", "12:00"), r("d", "ana", "11:00", "11:30"), r("a", "ana", "13:00", "14:00"), r("b", "bia", "13:00", "14:00")],
      at("10:00"),
      pros,
    );
    // Ana tem a próxima às 11:00 (d), Cris também: 11:00 vence 13:00
    expect(sameTimeNext(g)).toEqual({ time: at("11:00"), count: 2 });
  });

  it("uma em atendimento e outra às 11:20: sem aviso", () => {
    const g = groupUpcoming([r("a", "ana", "10:00", "11:30"), r("b", "bia", "11:20", "12:00")], at("10:30"), pros);
    expect(sameTimeNext(g)).toBeNull();
  });
});

describe("appointmentHref", () => {
  it("hoje: abre a agenda sem data, só com o agendamento", () => {
    expect(appointmentHref(at("10:00"), "a1", "2026-11-18")).toBe("/agenda?appt=a1");
  });
  it("outro dia: leva a data junto para o calendário cair no dia certo", () => {
    expect(appointmentHref(at("10:00"), "a1", "2026-11-17")).toBe("/agenda?d=2026-11-18&appt=a1");
  });
  it("escapa o id", () => {
    expect(appointmentHref(at("10:00"), "a/b", "2026-11-18")).toBe("/agenda?appt=a%2Fb");
  });
});
