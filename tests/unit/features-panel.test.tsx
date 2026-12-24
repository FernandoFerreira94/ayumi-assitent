import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FEATURES } from "@/features/salon/features";

const save = vi.hoisted(() => vi.fn(async () => ({ ok: true as const, data: undefined })));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/features/salon/actions", () => ({ saveFeatures: save }));
vi.mock("@/components/feedback/toast", () => ({ notify: toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { FeaturesPanel } = await import("@/features/salon/FeaturesPanel");

/** Ajustes > Recursos (prancha tela 5): plano no topo, três interruptores, atalhos do que já funciona, "em breve" sem interruptor. */
describe("FeaturesPanel", () => {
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

  it("plano Individual ou Empresa, com o selo de teste", () => {
    const { rerender } = render(<FeaturesPanel plan="individual" features={DEFAULT_FEATURES} />);
    expect(screen.getByText("Individual")).toBeInTheDocument();
    expect(screen.getByText(/liberado para teste/i)).toBeInTheDocument();
    rerender(<FeaturesPanel plan="empresa" features={DEFAULT_FEATURES} />);
    expect(screen.getByText("Empresa")).toBeInTheDocument();
  });

  it("liga e desliga a comissão e as clientes da profissional, com toast", async () => {
    render(<FeaturesPanel plan="empresa" features={DEFAULT_FEATURES} />);
    const comissao = screen.getByRole("switch", { name: "Comissão automática" });
    expect(comissao).toHaveAttribute("aria-checked", "false");
    fireEvent.click(comissao);
    await waitFor(() => expect(save).toHaveBeenCalledWith({ commissionEnabled: true }));
    expect(comissao).toHaveAttribute("aria-checked", "true");
    expect(toast.success).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("switch", { name: "Profissional vê todos os clientes" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ professionalSeesAllClients: true }));

    const cal = screen.getByRole("switch", { name: "Calendário do estabelecimento" });
    expect(cal).toHaveAttribute("aria-checked", "true");
    fireEvent.click(cal);
    await waitFor(() => expect(save).toHaveBeenCalledWith({ ownerCalendarAll: false }));
  });

  it("erro ao salvar: volta o interruptor e mostra o toast de erro", async () => {
    save.mockResolvedValueOnce({ ok: false, code: "FORBIDDEN" } as never);
    render(<FeaturesPanel plan="empresa" features={DEFAULT_FEATURES} />);
    const comissao = screen.getByRole("switch", { name: "Comissão automática" });
    fireEvent.click(comissao);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("FORBIDDEN"));
    expect(comissao).toHaveAttribute("aria-checked", "false");
  });

  it("Calendário do salão avisa que vale para os próximos e os alterados", () => {
    render(<FeaturesPanel plan="empresa" features={DEFAULT_FEATURES} />);
    expect(screen.getByText("Vale para os próximos atendimentos e os que forem alterados.")).toBeInTheDocument();
  });

  it("IA no WhatsApp leva a Ajustes > IA", () => {
    render(<FeaturesPanel plan="empresa" features={DEFAULT_FEATURES} />);
    expect(screen.getByRole("link", { name: /IA no WhatsApp/ })).toHaveAttribute("href", "/ajustes/mensagens#ia");
  });

  it.each([
    [/Link de agendamento/, "/ajustes/agendamento"],
    [/Sinal online/, "/pagamentos?aba=configurar"],
    [/Lista de espera/, "/vagas"],
    [/Aniversário/, "/ajustes/mensagens#aniversario"],
  ])("o que já funciona leva à própria tela: %s", (name, href) => {
    render(<FeaturesPanel plan="empresa" features={DEFAULT_FEATURES} />);
    expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    expect(within(screen.getByRole("list", { name: "Em breve" })).queryByText(name)).toBeNull();
  });

  it("em breve: só o que não existe, e a lista não tem interruptor", () => {
    render(<FeaturesPanel plan="empresa" features={DEFAULT_FEATURES} />);
    const soon = screen.getByRole("list", { name: "Em breve" });
    expect(within(soon).getAllByRole("listitem")).toHaveLength(3);
    for (const t of ["Avaliação", "Anamnese", "Agenda automática"])
      expect(within(soon).getByText(t)).toBeInTheDocument();
    expect(within(soon).queryAllByRole("switch")).toHaveLength(0);
    expect(screen.getAllByRole("switch")).toHaveLength(3);
  });
});
