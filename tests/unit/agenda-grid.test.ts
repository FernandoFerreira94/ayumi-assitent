import { describe, expect, it } from "vitest";
import {
  conflictReason,
  daySpan,
  dragSpan,
  nextFree,
  professionalColumns,
  outsideHours,
  gridWindow,
  layoutColumns,
  snap,
  weekOf,
  withoutHeld,
  type Occupant,
} from "@/features/appointments/agenda-grid";

const h = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

describe("grade da agenda do dia", () => {
  it("janela é 06–23 e estica em hora cheia para caber atendimento fora dela", () => {
    expect(gridWindow([])).toEqual({ start: h("06:00"), end: h("23:00") });
    expect(
      gridWindow([
        { start: h("05:30"), end: h("06:15") },
        { start: h("23:00"), end: h("23:45") },
      ]),
    ).toEqual({
      start: h("05:00"),
      end: h("24:00"),
    });
  });

  it("semana vai de domingo a sábado, inclusive virando o mês", () => {
    expect(weekOf("2026-11-13")).toEqual([
      "2026-11-08",
      "2026-11-09",
      "2026-11-10",
      "2026-11-11",
      "2026-11-12",
      "2026-11-13",
      "2026-11-14",
    ]);
    expect(weekOf("2026-12-01")[0]).toBe("2026-11-29");
  });

  it("encaixa de 15 em 15 minutos", () => {
    expect(snap(h("10:07"))).toBe(h("10:00"));
    expect(snap(h("10:08"))).toBe(h("10:15"));
  });

  it("blocos sobrepostos dividem a largura; os que não encostam ficam inteiros", () => {
    const lay = layoutColumns([
      { id: "a", start: h("10:00"), end: h("11:00") },
      { id: "b", start: h("10:30"), end: h("11:30") },
      { id: "c", start: h("11:00"), end: h("12:00") },
      { id: "d", start: h("13:00"), end: h("14:00") },
    ]);
    expect(lay.get("a")).toEqual({ col: 0, cols: 2 });
    expect(lay.get("b")).toEqual({ col: 1, cols: 2 });
    // c começa quando a acaba: reaproveita a primeira coluna do mesmo grupo
    expect(lay.get("c")).toEqual({ col: 0, cols: 2 });
    expect(lay.get("d")).toEqual({ col: 0, cols: 1 });
  });

  it("conflito diz o motivo (outro atendimento ou bloqueio); fora do expediente é só aviso", () => {
    const hours = { start: h("09:00"), end: h("19:00") };
    const others: Occupant[] = [
      { id: "x", kind: "appointment", label: "Ana Souza", start: h("10:00"), end: h("11:00") },
      { id: "p", kind: "block", label: "Almoço", start: h("12:00"), end: h("13:00") },
    ];
    const at = (s: string, e: string) => ({ id: "me", start: h(s), end: h(e) });
    expect(conflictReason(at("08:30", "09:30"), others)).toBeNull();
    expect(conflictReason(at("10:30", "11:30"), others)).toBe("Choca com Ana às 10:00");
    expect(conflictReason(at("11:30", "12:15"), others)).toBe("Choca com almoço");
    expect(conflictReason(at("11:00", "12:00"), others)).toBeNull();
    // o próprio bloco não conta como conflito
    expect(conflictReason({ id: "x", start: h("10:15"), end: h("11:15") }, others)).toBeNull();
    expect(outsideHours(at("08:30", "09:30"), hours)).toBe(true);
    expect(outsideHours(at("18:30", "19:15"), hours)).toBe(true);
    expect(outsideHours(at("10:00", "11:00"), hours)).toBe(false);
    expect(outsideHours(at("18:00", "19:00"), hours)).toBe(false);
    expect(outsideHours(at("10:00", "11:00"), null)).toBe(true);
  });

  it("arrastar move inteiro; as bolinhas mudam começo ou fim, com no mínimo 15 min", () => {
    const win = { start: h("08:00"), end: h("20:00") };
    const from = { start: h("10:00"), end: h("11:00") };
    expect(dragSpan("move", from, 40, win)).toEqual({ start: h("10:45"), end: h("11:45") });
    expect(dragSpan("move", from, 1000, win)).toEqual({ start: h("19:00"), end: h("20:00") });
    expect(dragSpan("bottom", from, -120, win)).toEqual({ start: h("10:00"), end: h("10:15") });
    expect(dragSpan("top", from, -30, win)).toEqual({ start: h("09:30"), end: h("11:00") });
    expect(dragSpan("top", from, 90, win)).toEqual({ start: h("10:45"), end: h("11:00") });
  });

  it("expediente vira minutos e o Agendar acha o próximo horário livre", () => {
    expect(daySpan(null)).toBeNull();
    const hours = daySpan({ opens: "09:00", closes: "18:00" });
    expect(hours).toEqual({ start: h("09:00"), end: h("18:00") });
    const others: Occupant[] = [
      { id: "x", kind: "appointment", label: "Ana", start: h("09:00"), end: h("10:15") },
      { id: "p", kind: "block", label: "Almoço", start: h("11:00"), end: h("13:00") },
    ];
    expect(nextFree(0, 60, hours, others)).toBe(h("13:00"));
    expect(nextFree(0, 45, hours, others)).toBe(h("10:15"));
    // hoje, 14:20: começa na próxima meia hora
    expect(nextFree(h("14:20"), 60, hours, others)).toBe(h("14:30"));
    expect(nextFree(h("17:30"), 60, hours, others)).toBeNull();
    expect(nextFree(0, 60, null, [])).toBeNull();
  });
});

describe("colunas por profissional", () => {
  const { cols, place } = professionalColumns(
    [
      { id: "a", start: 600, end: 645, professionalId: "p1" },
      { id: "b", start: 600, end: 660, professionalId: "p2" },
      { id: "c", start: 610, end: 640, professionalId: "p2" },
      { id: "feriado", start: 720, end: 780, professionalId: null },
      { id: "velha", start: 900, end: 930, professionalId: "inativa" },
    ],
    ["p1", "p2"],
  );

  it("cria coluna extra no fim para atendimento de profissional fora das ativas", () => {
    expect(cols).toEqual(["p1", "p2", "inativa"]);
    expect(place.get("velha")).toMatchObject({ pro: 2 });
  });

  it("divide em subcolunas só dentro da coluna da profissional", () => {
    expect(place.get("a")).toEqual({ pro: 0, col: 0, cols: 1 });
    expect(place.get("b")).toMatchObject({ pro: 1, col: 0, cols: 2 });
    expect(place.get("c")).toMatchObject({ pro: 1, col: 1, cols: 2 });
  });

  it("bloqueio do estabelecimento todo ocupa todas as colunas", () => {
    expect(place.get("feriado")).toMatchObject({ all: true });
  });
});

describe("esticar num dia bloqueado", () => {
  const from = { start: h("10:00"), end: h("11:00") };
  const others: Occupant[] = [
    { id: "ferias", kind: "block", label: "Viagem", start: 0, end: 1440 },
    { id: "almoco", kind: "block", label: "Almoço", start: h("11:00"), end: h("12:00") },
    { id: "ana", kind: "appointment", label: "Ana", start: h("10:30"), end: h("11:30") },
  ];
  it("tira só o bloqueio que já cobria o atendimento", () => {
    expect(withoutHeld(others, from).map((o) => o.id)).toEqual(["almoco", "ana"]);
  });
});
