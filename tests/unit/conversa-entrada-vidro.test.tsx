import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GlassSync } from "@/features/glass/GlassSync";
import { glassOnDevice } from "@/features/glass/aparelho";
import { setGlass } from "@/features/glass/useGlass";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { CampoVidro } from "@/components/ui/CampoVidro";
import { SubscribersView } from "@/features/admin/ui/SubscribersView";
import type { OverviewRow } from "@/features/admin/types";
import { SupportThread } from "@/features/support/ui/SupportThread";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

beforeEach(() => act(() => setGlass(false)));

describe("vidro na tela de entrar", () => {
  it("o aparelho lembra a conta com a chave e esquece quando entra outra sem ela", () => {
    const { rerender } = render(<GlassSync on />);
    expect(document.cookie).toContain("bubbly-vidro=1");
    rerender(<GlassSync on={false} />);
    expect(document.cookie).not.toContain("bubbly-vidro=1");
  });

  it("LIQUID_GLASS manda mais que o aparelho", () => {
    expect(glassOnDevice(undefined, {})).toBe(true);
    expect(glassOnDevice("1", { LIQUID_GLASS: "off" })).toBe(false);
    expect(glassOnDevice("1", { LIQUID_GLASS: "admin" })).toBe(true);
    expect(glassOnDevice(undefined, { LIQUID_GLASS: "admin" })).toBe(false);
  });

  it("ligar o vidro com a página aberta não troca o campo: texto e foco ficam", () => {
    render(
      <CampoVidro>
        <input aria-label="E-mail" />
      </CampoVidro>,
    );
    const campo = screen.getByLabelText("E-mail") as HTMLInputElement;
    campo.focus();
    campo.value = "ana@exemplo.com";
    act(() => setGlass(true));
    expect(screen.getByLabelText("E-mail")).toBe(campo);
    expect(campo).toHaveValue("ana@exemplo.com");
    expect(campo).toHaveFocus();
    expect(campo.parentElement).toHaveClass("campo-vidro");
  });
});

it("suporte em vidro: o campo fica dentro da rolagem e envia igual", async () => {
  setGlass(true);
  const send = vi.fn().mockResolvedValue({ ok: true, data: null });
  render(<SupportThread me="customer" messages={[]} send={send} label="Mensagem para o suporte" empty="Nada ainda" />);
  const campo = screen.getByLabelText("Mensagem para o suporte");
  expect(campo.closest("[aria-live=polite]")).not.toBeNull();
  const enviar = screen.getByRole("button", { name: "Enviar" });
  expect(enviar).toBeDisabled();
  fireEvent.change(campo, { target: { value: "Oi" } });
  fireEvent.click(enviar);
  await waitFor(() => expect(send).toHaveBeenCalledWith("Oi"));
  expect(campo).toHaveValue("");
});

describe("páginas em Assinantes", () => {
  const rows = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      tenantId: `t${i}`,
      salonName: `Salão ${String(i + 1).padStart(2, "0")}`,
      ownerName: "Dona",
      planName: "Individual",
      planKind: "individual",
      status: "active",
      mrrCents: 3990,
      paymentMethod: "card",
      nextDueAt: null,
      trialEndsAt: null,
      daysPastDue: 0,
      seats: 1,
    })) as unknown as OverviewRow[];
  const nomes = () => within(screen.getAllByRole("list").at(-1)!).getAllByRole("link").map((l) => l.textContent!.slice(0, 8));

  it("com mais de 20 mostra 10 por vez; buscar volta à primeira página", async () => {
    setGlass(true);
    const { rerender } = render(<SubscribersView rows={rows(21)} />);
    expect(nomes()).toHaveLength(10);
    rerender(<SubscribersView rows={rows(42)} />);
    fireEvent.click(await screen.findByRole("button", { name: "Próxima página" }));
    expect(nomes()[0]).toBe("Salão 11");
    expect(screen.getByText(/42 estabelecimentos, mostrando de 11 a 20/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Salão" } });
    expect(nomes()[0]).toBe("Salão 01");
  });

  it("lista curta ou conta sem a chave: tudo de uma vez", () => {
    setGlass(true);
    const { unmount } = render(<SubscribersView rows={rows(20)} />);
    expect(nomes()).toHaveLength(20);
    unmount();
    act(() => setGlass(false));
    render(<SubscribersView rows={rows(42)} />);
    expect(nomes()).toHaveLength(42);
  });
});
