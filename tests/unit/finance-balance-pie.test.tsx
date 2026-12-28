// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BalancePie } from "../../src/features/finance/BalancePie";
import { balancePie } from "../../src/features/finance/balance-pie";

afterEach(cleanup);

describe("balancePie", () => {
  it("divide os ganhos entre sobra e despesa", () => {
    expect(balancePie(428000, 165000)).toEqual({
      state: "split",
      leftCents: 263000,
      leftPct: 61,
      spentPct: 39,
      overCents: 0,
    });
    expect(balancePie(32500, 0)).toMatchObject({ state: "split", leftPct: 100, spentPct: 0 });
  });
  it("não arredonda para 100% nem 0% quando há as duas partes", () => {
    expect(balancePie(100000, 100)).toMatchObject({ leftPct: 99, spentPct: 1 });
    expect(balancePie(100000, 99900)).toMatchObject({ leftPct: 1, spentPct: 99 });
    expect(balancePie(100000, 100000)).toMatchObject({ state: "split", leftPct: 0, spentPct: 100 });
  });
  it("marca passou e vazio", () => {
    expect(balancePie(120000, 154000)).toMatchObject({ state: "over", leftCents: 0, overCents: 34000 });
    expect(balancePie(0, 5000)).toMatchObject({ state: "over", overCents: 5000 });
    expect(balancePie(0, 0)).toMatchObject({ state: "empty" });
  });
});

describe("BalancePie", () => {
  it("mostra a sobra e troca para despesas pela legenda", () => {
    render(<BalancePie receivedCents={428000} spentCents={165000} />);
    expect(screen.getByText("61%")).toBeTruthy();
    expect(screen.getByText("sobrou")).toBeTruthy();
    const despesas = screen.getByRole("button", { name: /Despesas/ });
    fireEvent.click(despesas);
    expect(screen.getByText("39%")).toBeTruthy();
    expect(despesas.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(despesas);
    expect(screen.getByText("61%")).toBeTruthy();
    expect(despesas.getAttribute("aria-pressed")).toBe("false");
  });
  it("avisa quando as despesas passam dos ganhos", () => {
    render(<BalancePie receivedCents={120000} spentCents={154000} />);
    expect(screen.getByText("Passou")).toBeTruthy();
    expect(screen.getByText(/As despesas passaram dos ganhos em R\$\s340,00\./)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("o anel se desenha por uma máscara só quando há movimento", () => {
    const { container, rerender } = render(<BalancePie receivedCents={120000} spentCents={154000} />);
    expect(container.querySelector("mask .pie-draw")).not.toBeNull();
    rerender(<BalancePie receivedCents={0} spentCents={0} />);
    expect(container.querySelector(".pie-draw")).toBeNull();
  });
  it("mês vazio", () => {
    render(<BalancePie receivedCents={0} spentCents={0} />);
    expect(screen.getByText("Sem movimento")).toBeTruthy();
    expect(screen.queryByText(/passaram/)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
