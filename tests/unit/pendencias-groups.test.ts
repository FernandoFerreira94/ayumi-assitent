import { describe, expect, it } from "vitest";
import { flattenPendencias, groupPendencias } from "@/features/appointments/pendencias-groups";
import type { Pendencias } from "@/features/appointments/pendencias";

type Row = Pendencias["toClose"][number];

const row = (id: string, professionalId: string, hour = 10) =>
  ({ id, professionalId, startsAt: new Date(`2026-12-14T${String(hour).padStart(2, "0")}:00:00-03:00`) }) as Row;

const pend = (p: Partial<Pendencias>): Pendencias => ({
  toClose: [],
  toConfirm: [],
  unsynced: [],
  toReschedule: [],
  ...p,
});

const pro = (id: string, active = true) => ({ id, name: id, color: null, active });

describe("pendências por profissional", () => {
  it("ordena remarcar, fechar, confirmar, google e por horário dentro do tipo", () => {
    const items = flattenPendencias(
      pend({
        unsynced: [row("g", "ana")],
        toConfirm: [row("c2", "ana", 15), row("c1", "ana", 9)],
        toClose: [row("f", "ana")],
        toReschedule: [row("r", "ana")],
      }),
    );
    expect(items.map((i) => `${i.kind}:${i.row.id}`)).toEqual([
      "remarcar:r",
      "fechar:f",
      "confirmar:c1",
      "confirmar:c2",
      "google:g",
    ]);
  });

  it("mostra a ativa sem pendência e a inativa só quando tem", () => {
    const { groups } = groupPendencias(
      pend({ toClose: [row("a1", "ana")], toConfirm: [row("a2", "ana"), row("d1", "duda")] }),
      [pro("ana"), pro("bia"), pro("carla", false), pro("duda", false)],
      true,
    );
    expect(groups.map((g) => [g.name, g.items.length, g.toClose])).toEqual([
      ["ana", 2, 1],
      ["bia", 0, 0],
      ["duda", 1, 0],
    ]);
  });

  it("o mesmo atendimento em dois tipos aparece duas vezes no bloco", () => {
    const same = row("x", "ana");
    const { groups } = groupPendencias(pend({ toConfirm: [same], unsynced: [same] }), [pro("ana")], true);
    expect(groups[0].items.map((i) => i.kind)).toEqual(["confirmar", "google"]);
  });

  it("sem agrupamento devolve só a lista", () => {
    const res = groupPendencias(pend({ toClose: [row("a", "ana")] }), [pro("ana")], false);
    expect(res.grouped).toBe(false);
    expect(res.groups).toEqual([]);
    expect(res.items).toHaveLength(1);
  });
});
