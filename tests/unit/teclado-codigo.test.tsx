import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TecladoCodigo from "@/components/ui/TecladoCodigo";

vi.mock("@/components/ui/vidro-motor", () => ({}));
vi.mock("@/components/liquid-glass/glass-layer", async (original) => ({
  ...(await original<object>()),
  GlassLayer: () => null,
}));

const confere = vi.fn();
const Tela = ({ disabled = false }: { disabled?: boolean }) => {
  const [code, setCode] = useState("");
  return <TecladoCodigo label="Código" value={code} onChange={setCode} onComplete={confere} disabled={disabled} />;
};
const comDedo = (dedo: boolean) =>
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: dedo && /coarse/.test(q),
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
const casas = () => screen.getByLabelText<HTMLInputElement>("Código");
const toca = (nome: string) => fireEvent.click(screen.getByRole("button", { name: nome }));

afterEach(() => {
  confere.mockClear();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "clipboard");
});

describe("TecladoCodigo", () => {
  it("no computador ficam só as casas, com o teclado físico", () => {
    comDedo(false);
    render(<Tela />);
    expect(screen.queryByRole("group", { name: "Teclado do código" })).toBeNull();
    expect(casas().inputMode).toBe("numeric");
  });

  it("no celular o teclado do aparelho não abre; as teclas escrevem, apagam e o último número confere", () => {
    comDedo(true);
    render(<Tela />);
    expect(casas().inputMode).toBe("none");
    for (const d of "129") toca(d);
    toca("Apagar");
    expect(casas()).toHaveValue("12");
    for (const d of "345") toca(d);
    expect(confere).not.toHaveBeenCalled();
    toca("6");
    expect(confere).toHaveBeenCalledExactlyOnceWith("123456");
    toca("7");
    expect(casas()).toHaveValue("123456");
  });

  it("Colar acha o código dentro da mensagem do WhatsApp", async () => {
    comDedo(true);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { readText: async () => "Seu código é 482913. Vale 10 minutos." },
    });
    render(<Tela />);
    await act(async () => toca("Colar"));
    expect(casas()).toHaveValue("482913");
    expect(confere).toHaveBeenCalledExactlyOnceWith("482913");
  });

  it("sem permissão para ler, leva para as casas, onde dá para colar", async () => {
    comDedo(true);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { readText: () => Promise.reject(new Error()) },
    });
    render(<Tela />);
    await act(async () => toca("Colar"));
    expect(casas()).toHaveFocus();
    expect(confere).not.toHaveBeenCalled();
  });

  it("conferindo, as teclas não escrevem", () => {
    comDedo(true);
    render(<Tela disabled />);
    toca("1");
    expect(casas()).toHaveValue("");
  });
});
