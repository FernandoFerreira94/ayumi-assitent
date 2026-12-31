import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Cena } from "@/components/entrada/Cena";
import { Palco } from "@/components/entrada/Palco";

function semMovimento(ligado: boolean) {
  window.matchMedia = ((media: string) => ({
    matches: ligado && media.includes("prefers-reduced-motion"),
    media,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
}

function Tela({ passo }: { passo: string }) {
  return (
    <Palco>
      <Cena key={passo} pose="espia" titulo={`Título ${passo}`} acoes={<button type="button">Continuar {passo}</button>}>
        <input id={`campo-${passo}`} name={`campo-${passo}`} defaultValue="texto" />
        <input type="password" name="senha" defaultValue="segredo" />
      </Cena>
    </Palco>
  );
}

const fantasmas = () => document.querySelectorAll("[data-fantasma]");

beforeEach(() => {
  vi.useFakeTimers();
  semMovimento(false);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("palco da entrada", () => {
  it("trocar a cena mantém o mesmo mascote", () => {
    const { rerender } = render(<Tela passo="a" />);
    const antes = document.querySelector("[data-mascote]");
    expect(antes).not.toBeNull();
    rerender(<Tela passo="b" />);
    expect(document.querySelector("[data-mascote]")).toBe(antes);
  });

  it("a cena que sai vira uma cópia inerte, sem id nem name, que o leitor de tela não vê", () => {
    const { rerender } = render(<Tela passo="a" />);
    rerender(<Tela passo="b" />);
    const f = document.querySelector("[data-fantasma]")!;
    expect(f).not.toBeNull();
    expect(f.getAttribute("aria-hidden")).toBe("true");
    expect(f.hasAttribute("inert")).toBe(true);
    expect(f.querySelector("[id]")).toBeNull();
    expect(f.querySelector("[name]")).toBeNull();
    // o texto digitado vai junto; a senha não
    const [texto, senha] = f.querySelectorAll("input");
    expect(texto!.value).toBe("texto");
    expect(senha!.value).toBe("");
    expect(screen.getAllByRole("heading")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Título b" })).toBeTruthy();
  });

  it("a cópia some depois de 260 ms", () => {
    const { rerender } = render(<Tela passo="a" />);
    rerender(<Tela passo="b" />);
    expect(fantasmas()).toHaveLength(1);
    act(() => void vi.advanceTimersByTime(260));
    expect(fantasmas()).toHaveLength(0);
  });

  it("duas trocas seguidas deixam no máximo uma cópia", async () => {
    const { rerender } = render(<Tela passo="a" />);
    rerender(<Tela passo="b" />);
    rerender(<Tela passo="c" />);
    await Promise.resolve();
    expect(fantasmas().length).toBeLessThanOrEqual(1);
    act(() => void vi.advanceTimersByTime(260));
    expect(fantasmas()).toHaveLength(0);
  });

  it("o foco vai ao título da cena nova na troca, e não na primeira vez", () => {
    const { rerender } = render(<Tela passo="a" />);
    expect(document.activeElement).toBe(document.body);
    rerender(<Tela passo="b" />);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Título b" }));
  });

  it("com reduzir movimento não cria cópia", () => {
    semMovimento(true);
    const { rerender } = render(<Tela passo="a" />);
    rerender(<Tela passo="b" />);
    expect(fantasmas()).toHaveLength(0);
  });

  it("a cópia da cena mantém as cores dos desenhos (degradê por id dentro do svg)", () => {
    const Desenho = ({ passo }: { passo: string }) => (
      <Palco>
        <Cena key={passo} pose="espia" titulo={passo}>
          <svg>
            <linearGradient id="cor" />
            <circle fill="url(#cor)" />
          </svg>
          <p id="fora">texto</p>
        </Cena>
      </Palco>
    );
    const { rerender } = render(<Desenho passo="a" />);
    rerender(<Desenho passo="b" />);
    expect(document.querySelector("[data-fantasma] #cor")).not.toBeNull();
    expect(document.querySelector("[data-fantasma] #fora")).toBeNull();
  });
});
