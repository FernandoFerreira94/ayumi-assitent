import { describe, expect, it } from "vitest";
import { effectiveFor, priceRange, whoDoes, type ProLite, type ServiceLite } from "@/features/services/by-professional";

const pro = (id: string, bond: ProLite["bond"], active = true): ProLite => ({ id, name: id, color: "lav", bond, active });
const pros = [pro("ana", "employee"), pro("bia", "partner"), pro("carla", "rent"), pro("ze", "employee", false)];
const servico = (extra: Partial<ServiceLite> = {}): ServiceLite => ({
  id: "s1",
  priceCents: 4000,
  durationMin: 30,
  assignAll: true,
  ownerProfessionalId: null,
  ...extra,
});
const link = (professionalId: string, priceCents: number | null = null, durationMin: number | null = null) => ({
  serviceId: "s1",
  professionalId,
  priceCents,
  durationMin,
});
const ids = (list: ProLite[]) => list.map((p) => p.id);

describe("whoDoes", () => {
  it("Todas = ativas que não são de Aluguel", () => {
    expect(ids(whoDoes(servico(), [], pros))).toEqual(["ana", "bia"]);
  });

  it("Escolher ignora a ligação de quem é de Aluguel", () => {
    const s = servico({ assignAll: false });
    expect(ids(whoDoes(s, [link("bia"), link("carla")], pros))).toEqual(["bia"]);
  });

  it("serviço próprio é só da dona", () => {
    expect(ids(whoDoes(servico({ ownerProfessionalId: "carla" }), [], pros))).toEqual(["carla"]);
  });

  it("ligação de outro serviço não conta", () => {
    const s = servico({ assignAll: false });
    expect(whoDoes(s, [{ ...link("ana"), serviceId: "s2" }], pros)).toEqual([]);
  });
});

describe("effectiveFor", () => {
  it("sem valor próprio usa o do serviço", () => {
    expect(effectiveFor(servico(), link("ana"))).toEqual({ priceCents: 4000, durationMin: 30 });
    expect(effectiveFor(servico())).toEqual({ priceCents: 4000, durationMin: 30 });
  });

  it("preço dela 0 vale como cortesia", () => {
    expect(effectiveFor(servico(), link("ana", 0, 45))).toEqual({ priceCents: 0, durationMin: 45 });
  });
});

describe("priceRange", () => {
  it("vai do menor ao maior entre quem faz", () => {
    expect(priceRange(servico(), [link("bia", 5500, 40)], pros)).toEqual({
      minCents: 4000,
      maxCents: 5500,
      minDur: 30,
      maxDur: 40,
    });
  });

  it("sem ninguém = valores do serviço", () => {
    expect(priceRange(servico({ assignAll: false }), [], pros)).toEqual({
      minCents: 4000,
      maxCents: 4000,
      minDur: 30,
      maxDur: 30,
    });
  });
});
