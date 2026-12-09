import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sendNow = vi.fn();
const resend = vi.fn();
const setAt = vi.fn();
const cancel = vi.fn();

vi.mock("@/components/feedback/toast", () => ({ notify: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/features/wallet/actions", () => ({
  sendPackageLinkNowAction: (...a: unknown[]) => sendNow(...a),
  resendPackageLinkAction: (...a: unknown[]) => resend(...a),
  setPackageLinkAtAction: (...a: unknown[]) => setAt(...a),
  cancelPackageSaleAction: (...a: unknown[]) => cancel(...a),
}));

import { PackagePayBadge, type PackagePayInfo } from "@/features/wallet/ui/PackagePayBadge";
import { addDays, todayStr } from "@/lib/dates";

const base: PackagePayInfo = {
  id: "p1",
  payState: "paid",
  awaitingCents: null,
  linkAt: null,
  priceCents: 22500,
  left: 5,
  sessionsTotal: 5,
  expiresOn: addDays(todayStr(), 90),
};
const btn = (name: string) => screen.getByRole("button", { name });
const onChanged = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  for (const f of [sendNow, resend, setAt, cancel]) f.mockResolvedValue({ ok: true, data: {} });
});

describe("PackagePayBadge", () => {
  it("pago: selo Ativo e a linha com sessões e validade", () => {
    render(<PackagePayBadge pkg={base} clientFirstName="Ana" onChanged={onChanged} />);
    expect(screen.getByText("Ativo")).toBeInTheDocument();
    expect(screen.getByText("R$ 225,00 pago · 5 de 5 sessões · vence em 90 dias")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("agendado: selo, linha com dia e hora e as três ações", async () => {
    // 12:00 UTC = 09:00 em São Paulo; 9 de dezembro de 2025 é terça
    render(
      <PackagePayBadge
        pkg={{ ...base, payState: "scheduled", awaitingCents: 22500, linkAt: "2025-12-09T12:00:00Z", left: 0 }}
        clientFirstName="Ana"
        onChanged={onChanged}
      />,
    );
    expect(screen.getByText("🕘 Link agendado")).toBeInTheDocument();
    expect(screen.getByText("R$ 225,00 · sai ter, 09/12 às 09:00 pelo WhatsApp")).toBeInTheDocument();
    expect(Array.from(document.querySelectorAll("button")).map((b) => b.textContent)).toEqual([
      "Enviar agora",
      "Mudar horário",
      "Cancelar",
    ]);
    fireEvent.click(btn("Enviar agora"));
    await waitFor(() => expect(sendNow).toHaveBeenCalledWith("p1"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("agendado: Mudar horário abre os botões de dia e hora e salva", async () => {
    render(
      <PackagePayBadge
        pkg={{ ...base, payState: "scheduled", awaitingCents: 22500, linkAt: "2025-12-09T12:00:00Z", left: 0 }}
        clientFirstName="Ana"
        onChanged={onChanged}
      />,
    );
    fireEvent.click(btn("Mudar horário"));
    const days = screen.getByRole("group", { name: "Dia do link" }).querySelectorAll("button");
    fireEvent.click(days[0]!);
    fireEvent.click(btn("Salvar"));
    await waitFor(() =>
      expect(setAt).toHaveBeenCalledWith(
        "p1",
        expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
        expect.stringMatching(/^\d\d:\d\d$/),
      ),
    );
  });

  it("aguardando: selo amarelo, linha e as duas ações; cancelar pede confirmação", async () => {
    render(
      <PackagePayBadge
        pkg={{ ...base, payState: "awaiting", awaitingCents: 22500, left: 0 }}
        clientFirstName="Ana"
        onChanged={onChanged}
      />,
    );
    expect(screen.getByText("Aguardando pagamento")).toBeInTheDocument();
    expect(screen.getByText("R$ 225,00 · sessões liberam quando ela pagar")).toBeInTheDocument();
    expect(Array.from(document.querySelectorAll("button")).map((b) => b.textContent)).toEqual([
      "Reenviar link",
      "Cancelar venda",
    ]);
    fireEvent.click(btn("Reenviar link"));
    await waitFor(() => expect(resend).toHaveBeenCalledWith("p1"));
    await waitFor(() => expect(btn("Cancelar venda")).toBeEnabled());
    fireEvent.click(btn("Cancelar venda"));
    expect(cancel).not.toHaveBeenCalled();
    fireEvent.click(btn("Sim, cancelar"));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith("p1"));
  });

  it("pago usa o valor realmente pago", () => {
    render(<PackagePayBadge pkg={{ ...base, paidCents: 20000 }} clientFirstName="Ana" onChanged={onChanged} />);
    expect(screen.getByText("R$ 200,00 pago · 5 de 5 sessões · vence em 90 dias")).toBeInTheDocument();
  });

  it("cancelar: grupo sem alerta, texto por estado, foco vai e volta", () => {
    render(
      <PackagePayBadge
        pkg={{ ...base, payState: "scheduled", awaitingCents: 22500, linkAt: "2025-12-09T12:00:00Z", left: 0 }}
        clientFirstName="Ana"
        onChanged={onChanged}
      />,
    );
    fireEvent.click(btn("Cancelar"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Confirmar cancelamento da venda" })).toBeInTheDocument();
    expect(screen.getByText("Cancelar essa venda? O link agendado não será enviado.")).toBeInTheDocument();
    expect(btn("Voltar")).toHaveFocus();
    fireEvent.click(btn("Voltar"));
    expect(btn("Cancelar")).toHaveFocus();
  });

  it("aguardando: o texto avisa que o link já enviado deixa de valer", () => {
    render(
      <PackagePayBadge pkg={{ ...base, payState: "awaiting", awaitingCents: 22500, left: 0 }} clientFirstName="Ana" onChanged={onChanged} />,
    );
    fireEvent.click(btn("Cancelar venda"));
    expect(screen.getByText("Cancelar essa venda? O link já enviado deixa de valer.")).toBeInTheDocument();
  });

  it("mudar horário abre com o horário atual marcado e o foco no bloco novo", () => {
    render(
      <PackagePayBadge
        pkg={{ ...base, payState: "scheduled", awaitingCents: 22500, linkAt: "2025-12-09T12:00:00Z", left: 0 }}
        clientFirstName="Ana"
        onChanged={onChanged}
      />,
    );
    fireEvent.click(btn("Mudar horário"));
    expect(screen.getByRole("button", { name: "ter, 9/12" })).toHaveAttribute("aria-pressed", "true");
    expect(btn("09:00")).toHaveAttribute("aria-pressed", "true");
    expect(btn("12:00")).toBeEnabled();
    expect(screen.getByRole("button", { name: "ter, 9/12" })).toHaveFocus();
    fireEvent.click(btn("Voltar"));
    expect(btn("Mudar horário")).toHaveFocus();
  });
});
