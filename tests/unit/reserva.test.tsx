import { render, screen } from "@testing-library/react";
import { lazy } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Reserva } from "@/components/ui/Reserva";

afterEach(() => vi.restoreAllMocks());

const missing = () => {
  const e = new Error("Failed to load chunk /_next/static/chunks/x.js");
  e.name = "ChunkLoadError";
  return Promise.reject(e);
};

describe("Reserva", () => {
  it("arquivo que não baixou deixa a peça de sempre", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const Glass = lazy<() => null>(missing);
    render(<Reserva fallback={<button>Salvar</button>}><Glass /></Reserva>);
    expect(await screen.findByRole("button", { name: "Salvar" })).toBeInTheDocument();
  });

  it("com `failed`, troca o carregando", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const Glass = lazy<() => null>(missing);
    render(<Reserva fallback={<p>carregando</p>} failed={<p>a de sempre</p>}><Glass /></Reserva>);
    expect(await screen.findByText("a de sempre")).toBeInTheDocument();
  });

  it("erro de verdade na peça continua subindo", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const Broken = () => {
      throw new Error("quebrou");
    };
    expect(() => render(<Reserva fallback={null}><Broken /></Reserva>)).toThrow("quebrou");
  });
});
