import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ saveMyContact: vi.fn() }));
vi.mock("@/features/team/setup-actions", () => actions);
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

const { MyContactForm } = await import("@/features/team/MyContactForm");

describe("MyContactForm", () => {
  beforeEach(() => actions.saveMyContact.mockReset());

  it("mostra nome e telefone já preenchidos", () => {
    render(<MyContactForm fullName="Bia Souza" phone="+5511988887777" />);
    expect(screen.getByLabelText("Nome completo")).toHaveValue("Bia Souza");
    expect(screen.getByLabelText("Telefone (WhatsApp)")).toHaveValue("(11) 98888-7777");
  });

  it("número de outra pessoa da equipe: erro no campo do telefone", async () => {
    actions.saveMyContact.mockResolvedValue({ ok: false, code: "PHONE_IN_TEAM", field: "phone" });
    render(<MyContactForm fullName="Bia Souza" phone="+5511988887777" />);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Esse número já é de alguém da equipe")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/Telefone \(WhatsApp\)/)).toHaveAttribute("aria-invalid", "true"));
    expect(actions.saveMyContact).toHaveBeenCalledWith({ fullName: "Bia Souza", phone: "(11) 98888-7777" });
  });

  it("nome curto: erro no campo do nome", async () => {
    actions.saveMyContact.mockResolvedValue({ ok: false, code: "VALIDATION", field: "fullName" });
    render(<MyContactForm fullName="Bia" phone={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Escreva nome e sobrenome")).toBeInTheDocument();
  });
});
