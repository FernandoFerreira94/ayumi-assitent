import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { DayRangePicker, nextRange, type PickedRange } from "@/components/ui/DayRangePicker";

describe("nextRange", () => {
  it("primeiro toque marca o começo, o segundo o fim, o resto recomeça", () => {
    expect(nextRange(null, "2027-01-05")).toEqual({ from: "2027-01-05", to: null });
    expect(nextRange({ from: "2027-01-05", to: null }, "2027-01-14")).toEqual({ from: "2027-01-05", to: "2027-01-14" });
    expect(nextRange({ from: "2027-01-05", to: null }, "2027-01-05")).toEqual({ from: "2027-01-05", to: "2027-01-05" });
    expect(nextRange({ from: "2027-01-05", to: null }, "2027-01-03")).toEqual({ from: "2027-01-03", to: null });
    expect(nextRange({ from: "2027-01-05", to: "2027-01-14" }, "2027-01-20")).toEqual({ from: "2027-01-20", to: null });
  });
});

function Picker({ maxDays = 90 }: { maxDays?: number }) {
  const [value, setValue] = useState<PickedRange | null>(null);
  return <DayRangePicker value={value} onChange={setValue} min="2027-01-04" maxDays={maxDays} />;
}

// O nome acessível do dia é "5, terça" (mais o que ele é no período)
const day = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}(,|$)`) });
const tap = (name: string) => fireEvent.click(day(name));

describe("DayRangePicker", () => {
  it("abre no mês do primeiro dia permitido e desliga os anteriores", () => {
    render(<Picker />);
    expect(screen.getByText("Janeiro de 2027")).toBeInTheDocument();
    expect(day("3, domingo")).toBeDisabled();
    expect(day("4, segunda")).toBeEnabled();
  });

  it("diz qual dia é hoje, quando informado", () => {
    render(<DayRangePicker value={null} onChange={() => {}} min="2027-01-04" today="2027-01-04" maxDays={90} />);
    expect(day("4, segunda")).toHaveAccessibleName("4, segunda, hoje");
  });

  it("com só o começo marcado, desliga o que passa do limite; com o período completo, libera", () => {
    render(<Picker maxDays={10} />);
    tap("5, terça");
    expect(day("14, quinta")).toBeEnabled();
    expect(day("15, sexta")).toBeDisabled();
    tap("14, quinta");
    expect(day("15, sexta")).toBeEnabled();
  });

  it("marca as pontas e diz no nome quais dias estão no período", () => {
    render(<Picker />);
    tap("5, terça");
    tap("8, sexta");
    expect(day("5, terça")).toHaveAttribute("aria-pressed", "true");
    expect(day("8, sexta")).toHaveAttribute("aria-pressed", "true");
    expect(day("6, quarta")).toHaveAccessibleName("6, quarta, no período");
    expect(day("6, quarta")).toHaveAttribute("aria-pressed", "false");
    expect(day("9, sábado")).toHaveAccessibleName("9, sábado");
  });

  it("trocar de mês mantém o período", () => {
    render(<Picker />);
    tap("5, terça");
    fireEvent.click(screen.getByRole("button", { name: "Próximo mês" }));
    tap("10, quarta"); // 10/02
    fireEvent.click(screen.getByRole("button", { name: "Mês anterior" }));
    expect(day("5, terça")).toHaveAttribute("aria-pressed", "true");
    expect(day("20, quarta")).toHaveAccessibleName("20, quarta, no período");
  });
});
