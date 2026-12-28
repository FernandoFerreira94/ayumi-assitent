import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LeadRow } from "@/features/comandos-dono/leads";
import { LeadList } from "@/features/comandos-dono/ui/LeadList";

const deleteLead = vi.fn();
const error = vi.fn();
vi.mock("@/features/comandos-dono/admin-actions", () => ({ deleteLead: (id: string) => deleteLead(id) }));
vi.mock("@/features/native/lock", () => ({ confirmIdentity: async () => true }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: (...a: unknown[]) => error(...a) } }));

const lead = (o: Partial<LeadRow> = {}): LeadRow => ({
  id: "l1", name: "Maria Júlia", phone: "+5512988887777", email: null, note: null, tenantId: null,
  grantDays: 30, grantAppliedAt: null, welcomedAt: new Date(), createdAt: new Date(), ...o,
});

describe("contatos salvos", () => {
  beforeEach(() => {
    deleteLead.mockReset().mockResolvedValue({ ok: true });
    error.mockReset();
  });
  afterEach(cleanup);

  it("mostra nome, telefone e situação", () => {
    render(<LeadList leads={[lead(), lead({ id: "l2", name: "Ana", tenantId: "t1", welcomedAt: null })]} />);
    expect(screen.getByText("(12) 98888-7777 · 30 dias reservados · Boas-vindas enviadas")).toBeTruthy();
    expect(screen.getByText("(12) 98888-7777 · Conta criada")).toBeTruthy();
  });

  it("vazia", () => {
    render(<LeadList leads={[]} />);
    expect(screen.getByText("Nenhum contato salvo ainda.")).toBeTruthy();
  });

  it("excluir pede confirmação", async () => {
    render(<LeadList leads={[lead()]} />);
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
    expect(deleteLead).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Excluir contato" }));
    await waitFor(() => expect(screen.queryByText("Maria Júlia")).toBeNull());
    expect(deleteLead).toHaveBeenCalledWith("l1");
  });

  it("erro mantém o contato", async () => {
    deleteLead.mockResolvedValue({ ok: false, code: "UNKNOWN" });
    render(<LeadList leads={[lead()]} />);
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
    fireEvent.click(screen.getByRole("button", { name: "Excluir contato" }));
    await waitFor(() => expect(error).toHaveBeenCalled());
    expect(screen.getByText("Maria Júlia")).toBeTruthy();
  });
});
