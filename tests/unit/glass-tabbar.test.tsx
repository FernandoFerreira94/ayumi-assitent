import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TabBar } from "@/components/nav/TabBar";
import { setGlass } from "@/features/glass/useGlass";

vi.mock("@/components/liquid-glass/glass-layer", () => ({ GlassLayer: () => <i data-testid="vidro" /> }));
vi.mock("next/navigation", () => ({ usePathname: () => "/agenda", useRouter: () => ({ push: vi.fn() }) }));
const media = (match: RegExp | null) =>
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: !!match?.test(q), media: q, addEventListener() {}, removeEventListener() {} }));
afterEach(() => {
  cleanup();
  setGlass(false);
  vi.unstubAllGlobals();
});

describe("barra de baixo com vidro", () => {
  it("sem a chave não há vidro nem marca de host", () => {
    media(null);
    const { container } = render(<TabBar />);
    expect(container.querySelector("[data-glass-host]")).toBeNull();
    expect(screen.queryByTestId("vidro")).toBeNull();
  });
  it("com a chave, barra e + têm vidro e os links continuam", async () => {
    media(null);
    setGlass(true);
    render(<TabBar />);
    // Cada vidro vem de um arquivo à parte: espera os dois, não só o primeiro que chegar
    await vi.waitFor(() => expect(screen.getAllByTestId("vidro")).toHaveLength(2), 5000);
    expect(screen.getByRole("link", { name: "Painel" })).toHaveAttribute("href", "/agenda");
    expect(screen.getByRole("button", { name: "Criar" })).toBeInTheDocument();
  });
  it("no Painel, arrastar de lado oferece a próxima tela da barra", async () => {
    media(null);
    setGlass(true);
    const { container } = render(<TabBar />);
    await vi.waitFor(() => expect(container.querySelector(".passa-gota")).toHaveTextContent("Calendário"), 5000);
  });
  it("com transparência reduzida ou mais contraste, não liga o vidro", () => {
    media(/transparency|contrast/);
    setGlass(true);
    const { container } = render(<TabBar />);
    expect(screen.queryByTestId("vidro")).toBeNull();
    expect(container.querySelector("[data-glass-host]")).toBeNull();
  });
});
