import { describe, expect, it } from "vitest";
import { parsePackageSale } from "@/features/wallet/package-sale";

const T = "3f2b8c1e-0a5d-4e7b-9c11-2d4f6a8b0c13";
const base = {
  templateId: T,
  mode: "full",
  via: "paid",
  method: "pix",
  priceCents: 45000,
  depositCents: null,
  linkDate: null,
  linkTime: null,
  restDate: null,
  restTime: null,
};
const parse = (o: object) => parsePackageSale(JSON.stringify({ ...base, ...o }));

describe("parsePackageSale", () => {
  it("campo ausente é null", () => {
    expect(parsePackageSale(null)).toBeNull();
    expect(parsePackageSale(undefined)).toBeNull();
    expect(parsePackageSale("")).toBeNull();
  });

  it("full + paid", () => {
    expect(parse({})).toEqual(base);
  });

  it("full + link ignora a forma de pagamento", () => {
    expect(parse({ via: "link", method: "pix" })).toMatchObject({ mode: "full", via: "link", method: null });
  });

  it("later: link agendado com data e hora", () => {
    expect(parse({ mode: "later", via: "link", method: null, linkDate: "2030-08-05", linkTime: "09:00" })).toMatchObject(
      { mode: "later", via: "link", linkDate: "2030-08-05", linkTime: "09:00" },
    );
  });

  it("split + link e split + paid, com e sem data do restante", () => {
    const split = parse({ mode: "split", via: "link", method: null, depositCents: 15000 });
    expect(split).toMatchObject({ mode: "split", via: "link", depositCents: 15000, restDate: null, restTime: null });
    expect(parse({ mode: "split", depositCents: 15000, restDate: "2030-08-20", restTime: "10:30" })).toMatchObject({
      via: "paid",
      method: "pix",
      restDate: "2030-08-20",
      restTime: "10:30",
    });
  });

  it("aceita o objeto já lido", () => {
    expect(parsePackageSale({ ...base })).toEqual(base);
  });

  it("recusa o que não fecha", () => {
    expect(parsePackageSale("{quebrado")).toBe("invalid");
    expect(parsePackageSale(42)).toBe("invalid");
    expect(parse({ mode: "split" })).toBe("invalid"); // sem sinal
    expect(parse({ mode: "split", depositCents: 45000 })).toBe("invalid"); // sinal não menor que o preço
    expect(parse({ depositCents: 100 })).toBe("invalid"); // sinal só no split
    expect(parse({ mode: "later", via: "link", method: null, linkDate: "2030-08-05" })).toBe("invalid"); // sem hora
    expect(parse({ mode: "later", via: "paid", linkDate: "2030-08-05", linkTime: "09:00" })).toBe("invalid"); // later é link
    expect(parse({ via: "paid", method: null })).toBe("invalid"); // pago exige forma
    expect(parse({ method: "boleto" })).toBe("invalid");
    expect(parse({ priceCents: 0 })).toBe("invalid");
    expect(parse({ priceCents: 10.5 })).toBe("invalid");
    expect(parse({ templateId: "x" })).toBe("invalid");
    expect(parse({ mode: "split", depositCents: 100, restDate: "2030-08-20" })).toBe("invalid"); // data sem hora
    expect(parse({ restDate: "2030-08-20", restTime: "10:00" })).toBe("invalid"); // restante só no split
    expect(parse({ linkDate: "2030-08-20", linkTime: "10:00" })).toBe("invalid"); // data do link só no later
  });
});
