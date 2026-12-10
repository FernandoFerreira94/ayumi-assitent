import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sendNow = vi.fn();
const resend = vi.fn();
const setAt = vi.fn();
const cancel = vi.fn();
const balance = vi.fn();
const payout = vi.fn();

vi.mock("@/components/feedback/toast", () => ({ notify: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/features/wallet/actions", () => ({
  sendPackageLinkNowAction: (...a: unknown[]) => sendNow(...a),
  resendPackageLinkAction: (...a: unknown[]) => resend(...a),
  setPackageLinkAtAction: (...a: unknown[]) => setAt(...a),
  cancelPackageSaleAction: (...a: unknown[]) => cancel(...a),
  packageBalanceAction: (...a: unknown[]) => balance(...a),
}));
vi.mock("@/features/payments/actions", () => ({ payoutAction: () => payout() }));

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
let clock = Date.now();

beforeEach(() => {
  vi.clearAllMocks();
  for (const f of [sendNow, resend, setAt, cancel, balance]) f.mockResolvedValue({ ok: true, data: {} });
  payout.mockResolvedValue({ kind: "mercadopago" });
  // A busca da forma de receber fica em cache por 20 s: cada teste anda o relógio para buscar de novo
  clock += 30_000;
  vi.spyOn(Date, "now").mockReturnValue(clock);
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

  describe("restante a receber", () => {
    const due = { ...base, balanceCents: 10500 };
    const buttons = () => Array.from(document.querySelectorAll("button")).map((b) => b.textContent);

    it("Mercado Pago e telefone: mostra o valor, por onde recebe e as duas ações", async () => {
      render(<PackagePayBadge pkg={due} clientFirstName="Ana" clientHasPhone onChanged={onChanged} />);
      expect(screen.getByText("Ativo")).toBeInTheDocument();
      expect(screen.getByText("R$ 105,00 a receber")).toBeInTheDocument();
      expect(await screen.findByText("Recebe pelo Mercado Pago")).toBeInTheDocument();
      expect(buttons()).toEqual(["Mandar link do restante", "Restante recebido"]);
    });

    it("sem Mercado Pago (chave Pix): só Restante recebido, e o chip diz a chave", async () => {
      payout.mockResolvedValue({ kind: "pix", key: "CPF final 1234" });
      render(<PackagePayBadge pkg={due} clientFirstName="Ana" clientHasPhone onChanged={onChanged} />);
      expect(await screen.findByText("Recebe na sua chave Pix · CPF final 1234")).toBeInTheDocument();
      expect(buttons()).toEqual(["Restante recebido"]);
    });

    it("sem telefone: não oferece o link", async () => {
      render(<PackagePayBadge pkg={due} clientFirstName="Ana" onChanged={onChanged} />);
      await screen.findByText("Recebe pelo Mercado Pago");
      expect(buttons()).toEqual(["Restante recebido"]);
    });

    it("Mandar link do restante chama a ação, avisa e recarrega", async () => {
      const { notify } = await import("@/components/feedback/toast");
      render(<PackagePayBadge pkg={due} clientFirstName="Ana" clientHasPhone onChanged={onChanged} />);
      fireEvent.click(await screen.findByRole("button", { name: "Mandar link do restante" }));
      await waitFor(() => expect(balance).toHaveBeenCalledWith({ id: "p1", op: "send" }));
      await waitFor(() => expect(onChanged).toHaveBeenCalled());
      expect(notify.success).toHaveBeenCalledWith("Link do restante enviado para Ana");
    });

    it("erro ao mandar o link: avisa pelo catálogo e não recarrega", async () => {
      const { notify } = await import("@/components/feedback/toast");
      balance.mockResolvedValue({ ok: false, code: "UNKNOWN" });
      render(<PackagePayBadge pkg={due} clientFirstName="Ana" clientHasPhone onChanged={onChanged} />);
      fireEvent.click(await screen.findByRole("button", { name: "Mandar link do restante" }));
      await waitFor(() => expect(notify.error).toHaveBeenCalledWith("UNKNOWN", expect.any(Function)));
      expect(onChanged).not.toHaveBeenCalled();
    });

    it("Restante recebido pergunta a forma e só grava ao confirmar", async () => {
      render(<PackagePayBadge pkg={due} clientFirstName="Ana" onChanged={onChanged} />);
      fireEvent.click(await screen.findByRole("button", { name: "Restante recebido" }));
      expect(screen.getByRole("group", { name: "Confirmar restante recebido" })).toBeInTheDocument();
      expect(btn("Confirmar")).toBeDisabled();
      fireEvent.click(btn("Dinheiro"));
      fireEvent.click(btn("Confirmar"));
      await waitFor(() => expect(balance).toHaveBeenCalledWith({ id: "p1", op: "received", method: "dinheiro" }));
      await waitFor(() => expect(onChanged).toHaveBeenCalled());
    });

    it("link do restante agendado ou vencido aparece na linha", async () => {
      const { rerender } = render(
        <PackagePayBadge
          pkg={{ ...due, balanceLinkAt: "2099-12-09T12:00:00Z" }}
          clientFirstName="Ana"
          clientHasPhone
          onChanged={onChanged}
        />,
      );
      expect(screen.getByText(/Link do restante sai/)).toBeInTheDocument();
      rerender(
        <PackagePayBadge pkg={{ ...due, balanceLinkExpired: true }} clientFirstName="Ana" clientHasPhone onChanged={onChanged} />,
      );
      expect(screen.getByText("Link do restante vencido")).toBeInTheDocument();
      await screen.findByText("Recebe pelo Mercado Pago");
    });

    it("sem restante: nada de a receber", () => {
      render(<PackagePayBadge pkg={base} clientFirstName="Ana" onChanged={onChanged} />);
      expect(screen.queryByText(/a receber/)).not.toBeInTheDocument();
    });
  });
});
