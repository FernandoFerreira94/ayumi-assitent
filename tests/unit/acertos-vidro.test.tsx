import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const provas = vi.hoisted(() => ({
  loadOpenProofs: vi.fn(),
  acceptProofAction: vi.fn(),
  dismissProofAction: vi.fn(),
  requestDifferenceAction: vi.fn(),
}));
vi.mock("@/features/deposit-proofs/actions", () => provas);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/liquid-glass/glass-layer", () => ({ GlassLayer: () => null, followGlass: () => {} }));

import { SelectCurto } from "@/components/ui/SelectCurto";
import { ProofHost } from "@/features/deposit-proofs/ProofHost";
import { setGlass } from "@/features/glass/useGlass";

window.matchMedia ??= ((q: string) =>
  ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

afterEach(() => act(() => setGlass(false)));

describe("comprovante do sinal", () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
    provas.loadOpenProofs.mockResolvedValue({
      ok: true,
      data: [
        {
          id: "p1",
          status: "unreadable",
          reason: null,
          client: "Maria Souza",
          clientId: "c1",
          service: "Pé e mão",
          when: "sexta às 14:00",
          amountCents: null,
          leftCents: 3000,
          requestedCents: 3000,
          hasImage: true,
          isPdf: false,
          differencePreview: null,
        },
      ],
    });
  });

  it("em vidro, tocar amplia, tocar de novo volta, e esconder recomeça pequeno", async () => {
    setGlass(true);
    render(<ProofHost />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver comprovante" }));
    fireEvent.click(screen.getByRole("button", { name: "Comprovante enviado por Maria: ampliar" }));
    const grande = screen.getByRole("button", { name: "Comprovante enviado por Maria: diminuir" });
    expect(grande.querySelector("img")!.className).not.toContain("max-h-");
    fireEvent.click(grande);
    expect(screen.getByRole("button", { name: /ampliar$/ }).querySelector("img")!.className).toContain("max-h-");
    fireEvent.click(screen.getByRole("button", { name: /ampliar$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Esconder comprovante" }));
    fireEvent.click(screen.getByRole("button", { name: "Ver comprovante" }));
    expect(screen.getByRole("button", { name: /ampliar$/ })).toBeInTheDocument();
  });

  it("sem a chave, segue a imagem de sempre", async () => {
    render(<ProofHost />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver comprovante" }));
    expect(screen.getByRole("img", { name: "Comprovante enviado por Maria" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /ampliar/ })).toBeNull();
  });
});

describe("SelectCurto sem formulário", () => {
  it("aceita texto como valor e não cria input oculto", () => {
    setGlass(true);
    const onChange = vi.fn();
    const { container } = render(
      <SelectCurto
        label="Período"
        value="week"
        options={[
          { value: "week", label: "por semana" },
          { value: "month", label: "por mês" },
        ]}
        onChange={onChange}
      />,
    );
    expect(container.querySelector("input")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Período: por semana" }));
    fireEvent.click(screen.getByRole("option", { name: "por mês" }));
    expect(onChange).toHaveBeenCalledWith("month");
  });
});
