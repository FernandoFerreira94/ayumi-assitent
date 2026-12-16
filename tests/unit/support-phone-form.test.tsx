import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SupportPhoneForm } from "@/features/support/ui/SupportPhoneForm";

const save = vi.fn();
vi.mock("@/features/support/admin-actions", () => ({ saveSupportPhone: (i: unknown) => save(i) }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

const field = () => screen.getByLabelText("WhatsApp do suporte") as HTMLInputElement;
const button = () => screen.getByRole("button", { name: "Salvar" }) as HTMLButtonElement;

describe("campo do WhatsApp do suporte", () => {
  beforeEach(() => save.mockReset());

  it("começa com o número atual e o Salvar desligado", () => {
    render(<SupportPhoneForm current="+5512992184940" />);
    expect(field().value).toBe("(12) 99218-4940");
    expect(button().disabled).toBe(true);
  });

  it("número colado com +55 não perde dígitos", () => {
    render(<SupportPhoneForm current="+5512992184940" />);
    fireEvent.change(field(), { target: { value: "+55 11 98765-4321" } });
    expect(field().value).toBe("(11) 98765-4321");
    expect(button().disabled).toBe(false);
  });

  it("recusa do servidor marca o campo e explica", async () => {
    save.mockResolvedValue({ ok: false, code: "VALIDATION", field: "phone" });
    render(<SupportPhoneForm current="+5512992184940" />);
    fireEvent.change(field(), { target: { value: "(00) 99218-4940" } });
    fireEvent.click(button());
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Confira o número com DDD."));
    expect(field().getAttribute("aria-invalid")).toBe("true");
  });
});
