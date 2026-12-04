import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FreeHeat } from "@/features/management/ui/FreeHeat";

describe("FreeHeat", () => {
  it("célula sem valor diz 'sem dado' também no title; com valor, a % ocupada", () => {
    render(
      <FreeHeat
        heat={[
          { weekday: 2, shift: "manha", pct: null },
          { weekday: 3, shift: "manha", pct: 40 },
        ]}
      />,
    );
    expect(screen.getByLabelText("Ter de manhã: sem dado")).toHaveAttribute("title", "Ter de manhã: sem dado");
    expect(screen.getByLabelText("Qua de manhã: 40% ocupado")).toHaveAttribute("title", "Qua de manhã: 40% ocupado");
  });
});
