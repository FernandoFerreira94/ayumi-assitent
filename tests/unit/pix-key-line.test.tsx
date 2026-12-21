import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/payments/actions", () => ({ pixKeyStatusAction: vi.fn(), payoutAction: vi.fn() }));
const { PixKeyLine } = await import("@/features/payments/ui/PixKeyLine");

describe("PixKeyLine", () => {
  it("com chave: só informa, sem atalho", () => {
    const html = renderToStaticMarkup(<PixKeyLine has />);
    expect(html).toContain("Chave Pix cadastrada");
    expect(html).not.toContain("href");
    expect(html).toContain("text-xs");
  });
  it("sem chave: avisa e leva para Pagamentos", () => {
    const html = renderToStaticMarkup(<PixKeyLine has={false} />);
    expect(html).toContain("Sem chave Pix cadastrada");
    expect(html).toContain('href="/pagamentos?aba=configurar"');
    expect(html).toContain("Cadastrar");
  });
});
