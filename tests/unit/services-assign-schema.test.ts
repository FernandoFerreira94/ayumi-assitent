import { describe, expect, it } from "vitest";
import { mayEditService } from "@/features/services/by-professional";
import { assignField } from "@/features/services/schema";

const ID = "11111111-1111-4111-8111-111111111111";

describe("campo assign", () => {
  it("ausente = Todas", () => {
    for (const raw of [null, undefined, ""]) expect(assignField.parse(raw)).toEqual({ all: true, pros: [] });
  });

  it("lê o JSON, com preço 0 e vazio", () => {
    const value = { all: false, pros: [{ id: ID, priceCents: 0, durationMin: null }] };
    expect(assignField.parse(JSON.stringify(value))).toEqual(value);
  });

  it("recusa JSON quebrado, tempo fora do passo e preço negativo", () => {
    const one = (extra: object) =>
      JSON.stringify({ all: true, pros: [{ id: ID, priceCents: null, durationMin: null, ...extra }] });
    expect(assignField.safeParse("{").success).toBe(false);
    expect(assignField.safeParse(one({ durationMin: 20 })).success).toBe(false);
    expect(assignField.safeParse(one({ priceCents: -1 })).success).toBe(false);
  });
});

describe("mayEditService", () => {
  const salon = { ownerProfessionalId: null };
  const carlas = { ownerProfessionalId: "carla" };
  const owner = { role: "owner", professionalId: null } as const;
  const admin = { role: "admin", professionalId: null } as const;
  const ana = { role: "professional", professionalId: "ana" } as const;
  const carla = { role: "professional", professionalId: "carla" } as const;

  it("serviço do estabelecimento: dona e gerente", () => {
    expect(mayEditService(owner, null, salon)).toBe(true);
    expect(mayEditService(admin, null, salon)).toBe(true);
    expect(mayEditService(ana, "employee", salon)).toBe(false);
    expect(mayEditService(carla, "rent", salon)).toBe(false);
  });

  it("serviço próprio: só a dona dele, e só enquanto aluga", () => {
    expect(mayEditService(carla, "rent", carlas)).toBe(true);
    expect(mayEditService(carla, "employee", carlas)).toBe(false);
    expect(mayEditService(owner, null, carlas)).toBe(false);
    expect(mayEditService(admin, null, carlas)).toBe(false);
    expect(mayEditService(ana, "rent", carlas)).toBe(false);
  });
});
