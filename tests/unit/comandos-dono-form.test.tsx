import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OwnerPhoneForm } from "@/features/comandos-dono/ui/OwnerPhoneForm";

const save = vi.fn();
const off = vi.fn();
vi.mock("@/features/comandos-dono/admin-actions", () => ({
  saveOwnerPhone: (i: unknown) => save(i),
  disableOwnerCommands: () => off(),
}));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

const field = () => screen.getByLabelText("Seu número") as HTMLInputElement;

describe("campo do número que dá comandos", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sem número salvo não mostra Desligar", () => {
    render(<OwnerPhoneForm current={null} />);
    expect(field().value).toBe("");
    expect(screen.queryByRole("button", { name: "Desligar" })).toBeNull();
  });

  it("número recusado pelo servidor é explicado no campo", async () => {
    save.mockResolvedValue({ ok: false, code: "VALIDATION", field: "phone" });
    render(<OwnerPhoneForm current={null} />);
    fireEvent.change(field(), { target: { value: "11 988" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Confira o número com DDD."));
  });

  it("salvo sem o aviso sair conta isso para o dono", async () => {
    save.mockResolvedValue({ ok: true, data: { noticeSent: false } });
    render(<OwnerPhoneForm current={null} />);
    fireEvent.change(field(), { target: { value: "11988887777" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("o aviso não chegou a sair"));
  });

  it("Desligar chama a action", async () => {
    off.mockResolvedValue({ ok: true });
    render(<OwnerPhoneForm current="+5511988887777" />);
    fireEvent.click(screen.getByRole("button", { name: "Desligar" }));
    await waitFor(() => expect(off).toHaveBeenCalled());
  });
});
