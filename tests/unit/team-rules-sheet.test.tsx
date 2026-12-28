import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FEATURES } from "@/features/salon/features";

const save = vi.hoisted(() => vi.fn(async () => ({ ok: true as const, data: undefined })));
const seen = vi.hoisted(() => vi.fn(async () => ({ ok: true as const, data: undefined })));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/features/salon/actions", () => ({ saveFeatures: save, markTeamRulesSeen: seen, setPayrollPeriod: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));

const { TeamRules } = await import("@/features/team/TeamRules");

const abre = () => fireEvent.click(screen.getByRole("button", { name: /Regras da equipe/ }));

describe("folha Regras da equipe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.matchMedia ??= (q: string) =>
      ({
        matches: false,
        media: q,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
      }) as unknown as MediaQueryList;
  });

  it("a linha abre a folha e marca o passo uma vez", async () => {
    render(<TeamRules features={DEFAULT_FEATURES} initialOpen={false} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(seen).not.toHaveBeenCalled();
    abre();
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await waitFor(() => expect(seen).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("switch", { name: "Calendário do estabelecimento" })).toBeNull();
    expect(screen.queryByText("Fechamento da equipe")).toBeNull();
  });

  it("ligar a comissão salva e mostra o fechamento; clientes também salva", async () => {
    render(<TeamRules features={DEFAULT_FEATURES} initialOpen />);
    fireEvent.click(screen.getByRole("switch", { name: "Comissão automática" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ commissionEnabled: true }));
    expect(screen.getByText("Fechamento da equipe")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "Profissional vê todos os clientes" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ professionalSeesAllClients: true }));
  });

  it("erro ao salvar: volta a chave e mostra o toast", async () => {
    save.mockResolvedValueOnce({ ok: false, code: "FORBIDDEN" } as never);
    render(<TeamRules features={DEFAULT_FEATURES} initialOpen />);
    const comissao = screen.getByRole("switch", { name: "Comissão automática" });
    fireEvent.click(comissao);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("FORBIDDEN"));
    expect(comissao).toHaveAttribute("aria-checked", "false");
  });
});
