import { describe, expect, it } from "vitest";
import { linkResentToast } from "@/features/payments/link-sent-text";

describe("linkResentToast", () => {
  it("com prazo, diz até quando vale e que o anterior não abre mais", () => {
    expect(linkResentToast("sex, 12/12 às 10:00", { replacesOld: true })).toBe(
      "Vale até sex, 12/12 às 10:00. O anterior não abre mais.",
    );
  });

  it("com prazo e sem link anterior, só diz até quando vale", () => {
    expect(linkResentToast("sex, 12/12 às 10:00")).toBe("Vale até sex, 12/12 às 10:00.");
  });

  it("modo Pix (sem prazo): não deixa frase de validade vazia", () => {
    expect(linkResentToast("", { replacesOld: true })).toBeUndefined();
    expect(linkResentToast("")).toBeUndefined();
  });
});
