import { describe, expect, it } from "vitest";
import {
  chargedTotal,
  recipeToItems,
  splitByKind,
  usedItemsDraft,
  type UsedItem,
} from "@/features/consumption/rules";

const P = (o: Partial<{ active: boolean; archived: boolean; priceCents: number | null }> = {}) => ({
  active: true,
  archived: false,
  priceCents: 4500,
  ...o,
});

describe("recipeToItems", () => {
  it("vira itens de origem receita, com o preço do produto", () => {
    const items = recipeToItems([{ productId: "a", qty: 2, kind: "client" }], new Map([["a", P()]]));
    expect(items).toEqual([{ productId: "a", qty: 2, kind: "client", origin: "recipe", priceCents: 4500 }]);
  });

  it("descarta produto arquivado, inativo ou que não existe mais", () => {
    const recipe = [
      { productId: "arq", qty: 1, kind: "salon" as const },
      { productId: "off", qty: 1, kind: "salon" as const },
      { productId: "sumiu", qty: 1, kind: "salon" as const },
      { productId: "ok", qty: 1, kind: "salon" as const },
    ];
    const products = new Map([
      ["arq", P({ archived: true })],
      ["off", P({ active: false })],
      ["ok", P()],
    ]);
    expect(recipeToItems(recipe, products).map((i) => i.productId)).toEqual(["ok"]);
  });

  it("descarta item Cliente sem preço, mas mantém Salão sem preço", () => {
    const recipe = [
      { productId: "c", qty: 1, kind: "client" as const },
      { productId: "s", qty: 1, kind: "salon" as const },
    ];
    const products = new Map([
      ["c", P({ priceCents: null })],
      ["s", P({ priceCents: null })],
    ]);
    expect(recipeToItems(recipe, products).map((i) => i.productId)).toEqual(["s"]);
  });
});

describe("chargedTotal e splitByKind", () => {
  const items: UsedItem[] = [
    { productId: "a", qty: 2, kind: "client", origin: "manual", priceCents: 4500 },
    { productId: "b", qty: 1, kind: "salon", origin: "recipe", priceCents: null },
  ];
  it("soma só o que é do cliente", () => expect(chargedTotal(items)).toBe(9000));
  it("separa por tipo", () => {
    const { client, salon } = splitByKind(items);
    expect(client.map((i) => i.productId)).toEqual(["a"]);
    expect(salon.map((i) => i.productId)).toEqual(["b"]);
  });
});

describe("usedItemsDraft", () => {
  const item = (qty: number) => ({ productId: "a", qty, kind: "salon", origin: "manual" });
  it("aceita 1 e 99", () => {
    expect(usedItemsDraft.safeParse([item(1), { ...item(99), productId: "b" }]).success).toBe(true);
  });
  it.each([0, -1, 100, 1.5])("recusa quantidade %s com a mensagem do campo", (qty) => {
    const r = usedItemsDraft.safeParse([item(qty)]);
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toBe("Quantidade de 1 a 99");
  });
  it("recusa o mesmo produto e tipo repetido", () => {
    expect(usedItemsDraft.safeParse([item(1), item(2)]).success).toBe(false);
  });
});
