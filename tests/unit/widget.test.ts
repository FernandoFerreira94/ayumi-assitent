import { describe, expect, it } from "vitest";
import { buildWidgetPayload } from "@/features/widget/core";

const at = (iso: string) => new Date(`${iso}-03:00`);
const row = (s: string, e: string, over = {}) => ({
  startsAt: at(s),
  endsAt: at(e),
  status: "confirmed" as const,
  clientName: "Marina Alves",
  serviceName: "Manicure em gel",
  priceCents: 9000,
  ...over,
});
const now = at("2026-12-15T13:10:00");

describe("payload do widget", () => {
  it("separa hoje e amanhã e só leva o necessário", () => {
    const p = buildWidgetPayload(
      [
        row("2026-12-15T14:30:00", "2026-12-15T15:30:00"),
        row("2026-12-16T09:00:00", "2026-12-16T10:00:00", { clientName: "Paula Reis" }),
      ],
      now,
    );
    expect(p).toMatchObject({ v: 1, visto: "13h10", vistoEm: now.getTime() });
    expect(p.dias[0]).toEqual({
      de: at("2026-12-15T00:00:00").getTime(),
      ate: at("2026-12-16T00:00:00").getTime(),
      itens: [
        {
          i: at("2026-12-15T14:30:00").getTime(),
          f: at("2026-12-15T15:30:00").getTime(),
          hora: "14h30",
          fim: "15h30",
          cliente: "Marina",
          servico: "Manicure em gel",
          aberto: true,
        },
      ],
    });
    expect(p.dias[1].itens[0]!.cliente).toBe("Paula");
    expect(JSON.stringify(p)).not.toMatch(/Alves|\b9000\b/);
  });
  it("falta sai da lista; atendido fica como fechado", () => {
    const s = "2026-12-15T09:00:00",
      e = "2026-12-15T10:00:00";
    const p = buildWidgetPayload([row(s, e, { status: "no_show" }), row(s, e, { status: "done" })], now);
    expect(p.dias[0].itens.map((x) => x.aberto)).toEqual([false]);
  });
  it("leva o expediente e os livres; sem expediente ou com vários profissionais, não leva", () => {
    const day = { opens: "09:00", closes: "19:00" };
    const livres = [{ start: 18 * 60, end: 19 * 60 }];
    const p = buildWidgetPayload([], now, [{ day, livres }, "varios"]);
    expect(p.dias[0].turno).toEqual({
      i: at("2026-12-15T09:00:00").getTime(),
      f: at("2026-12-15T19:00:00").getTime(),
      livres: [{ i: at("2026-12-15T18:00:00").getTime(), f: at("2026-12-15T19:00:00").getTime() }],
    });
    expect(p.dias[1]).not.toHaveProperty("turno");
    expect(buildWidgetPayload([], now, [{ day: null, livres: [] }]).dias[0]).not.toHaveProperty("turno");
  });
});
