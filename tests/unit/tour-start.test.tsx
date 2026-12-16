import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/ajustes" }));
vi.mock("@/components/brand/Mascot", () => ({ Mascot: () => null }));
vi.mock("@/features/tour/actions", () => ({ finishTour: vi.fn(async () => {}) }));

const { Tour, startTour } = await import("@/features/tour/Tour");
const { TOUR_STEPS } = await import("@/features/tour/steps");
/** Título do 1º balão (o texto é da main; o teste só quer saber se o tour abriu) */
const FIRST = TOUR_STEPS[0]!.title;

/**
 * "Rever o tour do app" logo depois de abrir Ajustes: o botão hidrata antes do Tour (que fica noutro Suspense do
 * layout) e o pedido não pode se perder (CI do PR #312).
 */
describe("startTour", () => {
  it("pedido feito antes do Tour montar abre o tour quando ele monta", async () => {
    startTour();
    render(<Tour autoStart={false} />);
    expect(await screen.findByRole("heading", { name: FIRST })).toBeInTheDocument();
  });

  it("com o Tour já montado, abre na hora (e o pedido não fica guardado para a próxima montagem)", () => {
    const { unmount } = render(<Tour autoStart={false} />);
    expect(screen.queryByRole("heading", { name: FIRST })).toBeNull();
    act(() => startTour());
    expect(screen.getByRole("heading", { name: FIRST })).toBeInTheDocument();
    unmount();
    render(<Tour autoStart={false} />);
    expect(screen.queryByRole("heading", { name: FIRST })).toBeNull();
  });
});

describe("ReplayTourButton", () => {
  it("antes da hidratação vem desabilitado (o toque não se perde em HTML sem React); no cliente, habilitado", async () => {
    const { renderToString } = await import("react-dom/server");
    const { ReplayTourButton } = await import("@/features/tour/ReplayTourButton");
    expect(renderToString(<ReplayTourButton />)).toMatch(/disabled=""/);
    render(<ReplayTourButton />);
    expect(screen.getByRole("button", { name: "Rever o tour do app" })).toBeEnabled();
  });
});
