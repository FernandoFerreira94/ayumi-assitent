import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  deleteAccount: vi.fn(),
  loadDeletionPlan: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
  confirm: null as null | ((t: string) => Promise<boolean>),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: m.error, success: m.success } }));
vi.mock("@/features/glass/useGlass", () => ({ useGlass: () => false }));
vi.mock("@/features/native/device-link", () => ({ unlinkDeviceOnSignOut: vi.fn() }));
vi.mock("@/features/native/lock", () => ({ confirmIdentity: vi.fn(async () => true), resetLock: vi.fn() }));
vi.mock("@/features/native/widget-core", () => ({ setLeaving: vi.fn() }));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn(async () => undefined) } }));
vi.mock("@/features/salon/actions", () => ({ deleteAccount: m.deleteAccount, loadDeletionPlan: m.loadDeletionPlan }));
vi.mock("@/components/ui/TypeToConfirmSheet", () => ({
  TypeToConfirmSheet: (p: { open: boolean; children?: React.ReactNode; onConfirm: (t: string) => Promise<boolean> }) => {
    m.confirm = p.onConfirm;
    return p.open ? <div>{p.children}</div> : null;
  },
}));

import { DeleteAccountSheet } from "@/features/salon/DeleteAccountSheet";

const END = "2027-01-21T12:00:00.000Z";

async function open(plan: unknown, variant?: "row") {
  m.loadDeletionPlan.mockResolvedValue({ ok: true, data: plan });
  render(<DeleteAccountSheet variant={variant} />);
  await act(async () => fireEvent.click(screen.getByRole("button")));
}

beforeEach(() => {
  vi.clearAllMocks();
  m.deleteAccount.mockResolvedValue({ ok: true, data: { billing: "none" } });
});

describe("aviso do plano ao excluir a conta", () => {
  it("sem plano a folha fica como antes", async () => {
    await open(null);
    expect(screen.queryByRole("region", { name: "Seu plano" })).toBeNull();
    await act(async () => void (await m.confirm!("EXCLUIR")));
    expect(m.deleteAccount).toHaveBeenCalledWith("EXCLUIR", false);
  });

  it("avisa a perda dos dias pagos e oferece só cancelar", async () => {
    await open({ renews: true, paidUntil: END, refund: false });
    const box = screen.getByRole("region", { name: "Seu plano" });
    expect(box.textContent).toContain("cobrança automática é cancelada");
    expect(box.textContent).toContain("Você perde os dias já pagos, até 21/01. Não há reembolso.");
    expect(box.textContent).not.toMatch(/R\$|Mercado/);
    expect(screen.getByRole("link", { name: "Prefiro só cancelar o plano" }).getAttribute("href")).toBe("/ajustes/plano");
    await act(async () => void (await m.confirm!("EXCLUIR")));
    expect(m.deleteAccount).toHaveBeenCalledWith("EXCLUIR", true);
  });

  it("no arrependimento fala em devolução, sem dizer que não há reembolso", async () => {
    await open({ renews: true, paidUntil: END, refund: true });
    const text = screen.getByRole("region", { name: "Seu plano" }).textContent;
    expect(text).toContain("devolvemos o valor inteiro");
    expect(text).not.toContain("Não há reembolso");
  });

  it("em só consulta não manda para a tela do plano", async () => {
    await open({ renews: true, paidUntil: null, refund: false }, "row");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("plano que apareceu depois: recarrega o aviso e não exclui", async () => {
    await open(null);
    m.deleteAccount.mockResolvedValue({ ok: false, code: "DELETE_PLAN_ACTIVE" });
    m.loadDeletionPlan.mockResolvedValue({ ok: true, data: { renews: true, paidUntil: null, refund: false } });
    await act(async () => void (await m.confirm!("EXCLUIR")));
    expect(screen.getByRole("region", { name: "Seu plano" })).toBeTruthy();
    expect(m.error).toHaveBeenCalledWith("DELETE_PLAN_ACTIVE");
  });

  it("MP não respondeu: diz que o cancelamento termina sozinho", async () => {
    await open({ renews: true, paidUntil: null, refund: false });
    m.deleteAccount.mockResolvedValue({ ok: true, data: { billing: "pending" } });
    await act(async () => void (await m.confirm!("EXCLUIR")));
    expect(m.success).toHaveBeenCalledWith("Conta excluída", expect.stringContaining("termina sozinho"));
  });
});
