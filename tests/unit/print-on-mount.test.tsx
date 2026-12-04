import { render } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PrintOnMount } from "@/app/(print)/gestao/imprimir/PrintOnMount";

describe("PrintOnMount", () => {
  afterEach(() => vi.restoreAllMocks());

  it("abre a impressão uma vez só, mesmo no StrictMode (efeito rodado duas vezes em dev)", () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    render(
      <StrictMode>
        <PrintOnMount />
      </StrictMode>,
    );
    expect(print).toHaveBeenCalledTimes(1);
  });
});
