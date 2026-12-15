import { describe, expect, it } from "vitest";
import { firstName, servesLabel, whoServes, type ProInfo } from "@/features/clients/serves";

const pro = (id: string, name: string): [string, ProInfo] => [id, { id, name, color: null, active: true }];
const pros = new Map<string, ProInfo>([pro("a", "Ana Paula"), pro("b", "Bia"), pro("c", "Carla")]);
const row = (professionalId: string, done: number, day: number) => ({
  clientId: "x",
  professionalId,
  done,
  lastAt: new Date(Date.UTC(2026, 0, day)),
});

describe("whoServes", () => {
  it("ordena por concluídos e, no empate, pelo atendimento mais recente", () => {
    const list = whoServes([row("a", 1, 1), row("b", 3, 1), row("c", 1, 9)], null, pros);
    expect(list.map((s) => s.professionalId)).toEqual(["b", "c", "a"]);
  });

  it("põe por último quem só cadastrou, sem duplicar quem já atende", () => {
    expect(whoServes([row("a", 0, 1)], "b", pros)).toEqual([
      { professionalId: "a", name: "Ana", color: null, done: 0, onlyCreated: false },
      { professionalId: "b", name: "Bia", color: null, done: 0, onlyCreated: true },
    ]);
    expect(whoServes([row("a", 2, 1)], "a", pros)).toHaveLength(1);
  });

  it("descarta profissional que não é do salão", () => {
    expect(whoServes([row("z", 5, 1)], "y", pros)).toEqual([]);
  });
});

describe("servesLabel", () => {
  const names = (...list: string[]) => list.map((name) => ({ name }));
  it("resume quem atende", () => {
    expect(servesLabel([])).toBe("Sem profissional ainda");
    expect(servesLabel(names("Ana"))).toBe("Com Ana");
    expect(servesLabel(names("Ana", "Bia"))).toBe("Ana e Bia");
    expect(servesLabel(names("Ana", "Bia", "Carla", "Duda"))).toBe("Ana, Bia +2");
  });
});

describe("firstName", () => {
  it("usa só o primeiro nome", () => {
    expect(firstName("Ana Paula Souza")).toBe("Ana");
    expect(firstName("  ")).toBe("?");
  });
});
