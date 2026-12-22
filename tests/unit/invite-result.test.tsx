import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { InviteSendResult } from "@/features/team/actions";

vi.mock("@/features/team/actions", () => ({ resendInvite: vi.fn(), inviteDelivery: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

const { InviteResult } = await import("@/features/team/InviteResult");
const show = (over: Partial<InviteSendResult>) =>
  render(
    <InviteResult
      professionalId="p1"
      name="Bia"
      phone="(12) 98123-4567"
      result={{
        inviteId: "i1",
        status: "failed",
        code: "WHATSAPP_INVALID_NUMBER",
        url: "https://x/convite/t",
        whatsappUrl: "https://wa.me/5512981234567?text=oi",
        message: "oi",
        channel: "whatsapp",
        email: null,
        ...over,
      }}
      onDone={() => {}}
    />,
  );

describe("resultado do convite", () => {
  it("enviado: Pronto e Copiar link", () => {
    show({ status: "sent", code: null });
    expect(screen.getByText("Convite enviado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pronto" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copiar link" })).toBeInTheDocument();
  });

  it("e-mail enviado: mostra para onde saiu", () => {
    show({ status: "sent", code: null, channel: "both", email: { status: "sent", masked: "b•••@gmail.com" } });
    expect(screen.getByText("Convite enviado para b•••@gmail.com")).toBeInTheDocument();
  });

  it("não chegou: número editável e os três caminhos", () => {
    show({});
    expect(screen.getByText("Não chegou")).toBeInTheDocument();
    expect(screen.getByLabelText("WhatsApp de Bia")).toHaveValue("(12) 98123-4567");
    expect(screen.getByRole("button", { name: "Corrigir e reenviar" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir WhatsApp" })).toHaveAttribute(
      "href",
      "https://wa.me/5512981234567?text=oi",
    );
    expect(screen.getByRole("button", { name: "Copiar link" })).toBeInTheDocument();
  });

  it("WhatsApp do salão desconectado: sem campo de número", () => {
    show({ code: "WHATSAPP_OFFLINE" });
    expect(screen.getByText("O WhatsApp do estabelecimento está desconectado")).toBeInTheDocument();
    expect(screen.queryByLabelText("WhatsApp de Bia")).toBeNull();
    expect(screen.getByRole("link", { name: "Abrir WhatsApp" })).toBeInTheDocument();
  });
});
