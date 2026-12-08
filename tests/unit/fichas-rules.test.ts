import { describe, expect, it } from "vitest";
import {
  NEW_LASH,
  colorData,
  fichaKindsFor,
  fichaSummary,
  lashData,
  lengthRange,
  nudgeLength,
  parseFicha,
  sameData,
} from "@/features/fichas/rules";

const color = { base: "6.0", target: "7.1", products: [{ name: "Tinta", amount: 30, unit: "g" as const }] };

describe("fichaKindsFor", () => {
  it("mapeia segmentos para tipos de ficha em ordem fixa", () => {
    expect(fichaKindsFor(["lash_designer", "colorista"])).toEqual(["lash", "color"]);
    expect(fichaKindsFor(["colorista", "lash_designer"])).toEqual(["lash", "color"]);
    expect(fichaKindsFor(["cabeleireiro"])).toEqual(["color"]);
    expect(fichaKindsFor(["nail_designer"])).toEqual([]);
  });
});

describe("lashData", () => {
  it("recusa comprimento fora de 6 a 16 e mapa com 4 partes", () => {
    expect(lashData.safeParse({ ...NEW_LASH, right: [5, 9, 10, 11, 12] }).success).toBe(false);
    expect(lashData.safeParse({ ...NEW_LASH, right: [8, 9, 10, 11, 17] }).success).toBe(false);
    expect(lashData.safeParse({ ...NEW_LASH, right: [8, 9, 10, 11] }).success).toBe(false);
  });
  it("aceita left null e efeito opcional", () => {
    expect(lashData.safeParse({ ...NEW_LASH, left: null }).success).toBe(true);
    expect(lashData.safeParse({ ...NEW_LASH, effect: "gatinho" }).success).toBe(true);
  });
  it("limita notes a 500 caracteres", () => {
    expect(lashData.safeParse({ ...NEW_LASH, notes: "a".repeat(500) }).success).toBe(true);
    expect(lashData.safeParse({ ...NEW_LASH, notes: "a".repeat(501) }).success).toBe(false);
  });
});

describe("colorData", () => {
  it("exige de 1 a 8 produtos", () => {
    expect(colorData.safeParse({ ...color, products: [] }).success).toBe(false);
    const nine = Array.from({ length: 9 }, () => color.products[0]);
    expect(colorData.safeParse({ ...color, products: nine }).success).toBe(false);
  });
  it("recusa pauseMin 0 e aceita sem whitePct", () => {
    expect(colorData.safeParse({ ...color, pauseMin: 0 }).success).toBe(false);
    expect(colorData.safeParse(color).success).toBe(true);
  });
});

describe("parseFicha", () => {
  it("devolve null para dado inválido e o dado para válido", () => {
    expect(parseFicha("lash", { foo: 1 })).toBeNull();
    expect(parseFicha("lash", NEW_LASH)).toEqual(NEW_LASH);
    expect(parseFicha("color", color)).toEqual(color);
  });
});

describe("nudgeLength", () => {
  it("ajusta o direito e respeita o limite 16", () => {
    expect(nudgeLength(NEW_LASH, "right", 4, 1).right[4]).toBe(13);
    const max = { ...NEW_LASH, right: [8, 9, 10, 11, 16] };
    expect(nudgeLength(max, "right", 4, 1).right[4]).toBe(16);
    const min = { ...NEW_LASH, right: [6, 9, 10, 11, 12] };
    expect(nudgeLength(min, "right", 0, -1).right[0]).toBe(6);
  });
  it("copia o direito ao mexer no esquerdo com left null, sem mutar", () => {
    const out = nudgeLength(NEW_LASH, "left", 0, -1);
    expect(out.left).toEqual([7, 9, 10, 11, 12]);
    expect(out.right).toEqual([8, 9, 10, 11, 12]);
    expect(NEW_LASH.left).toBeNull();
  });
});

describe("resumos", () => {
  it("fichaSummary lash", () => {
    expect(fichaSummary("lash", NEW_LASH)).toBe("Volume brasileiro, D 0,07");
    expect(fichaSummary("lash", { ...NEW_LASH, effect: "gatinho" })).toBe("Volume brasileiro, Gatinho, D 0,07");
  });
  it("fichaSummary color", () => {
    expect(fichaSummary("color", { ...color, pauseMin: 35 })).toBe("6.0 → 7.1 · 35 min");
    expect(fichaSummary("color", color)).toBe("6.0 → 7.1");
  });
  it("lengthRange", () => {
    expect(lengthRange(NEW_LASH)).toBe("8 a 12");
  });
});

describe("sameData", () => {
  it("ignora a ordem das chaves", () => {
    expect(sameData({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(sameData({ a: { x: 1, y: 2 } }, { a: { y: 2, x: 1 } })).toBe(true);
    expect(sameData({ a: 1 }, { a: 2 })).toBe(false);
  });
});
