import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_HOURS } from "@/features/hours/slots";

const addProfessionalFull = vi.fn();
vi.mock("@/features/team/actions", () => ({ addProfessionalFull, resendInvite: vi.fn(), inviteDelivery: vi.fn() }));
vi.mock("@/features/hours/actions", () => ({ saveWorkingHours: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

const { NewProfessionalForm } = await import("@/features/team/NewProfessionalForm");
const form = () => render(<NewProfessionalForm salonWeek={DEFAULT_HOURS} onDone={() => {}} />);

describe("Novo profissional", () => {
  it("CLT mostra os cartões do salão; Parceria mostra um só", () => {
    form();
    expect(screen.getByText("Serviços: tabela do salão")).toBeInTheDocument();
    expect(screen.getByText("Horários: expediente do salão")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Parceria/ }));
    expect(screen.getByText("Horários e serviços: ele monta")).toBeInTheDocument();
    expect(screen.queryByText("Serviços: tabela do salão")).toBeNull();
  });

  it("máscaras de telefone e data; envia a data em ISO e a profissão escolhida", async () => {
    addProfessionalFull.mockResolvedValue({ ok: false, code: "PHONE_IN_TEAM", field: "phone" });
    form();
    fireEvent.change(screen.getByLabelText("WhatsApp"), { target: { value: "12981234567" } });
    fireEvent.change(screen.getByLabelText("Nascimento"), { target: { value: "12041996" } });
    fireEvent.click(screen.getByRole("radio", { name: "Manicure" }));
    expect(screen.getByLabelText("WhatsApp")).toHaveValue("(12) 98123-4567");
    expect(screen.getByLabelText("Nascimento")).toHaveValue("12/04/1996");
    fireEvent.click(screen.getByRole("button", { name: "Salvar e enviar convite" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Esse número já é de alguém da equipe");
    expect(screen.getByLabelText("WhatsApp")).toHaveAttribute("aria-invalid", "true");
    expect(addProfessionalFull).toHaveBeenCalledWith(
      expect.objectContaining({ birthDate: "1996-04-12", profession: "Manicure", bond: "employee" }),
    );
  });
});
