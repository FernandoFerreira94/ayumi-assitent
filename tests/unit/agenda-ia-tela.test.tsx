import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const save = vi.hoisted(() => vi.fn());
vi.mock("@/features/agenda-ia/actions", () => ({ saveAgentAction: save }));

import { AgentIntro } from "@/features/agenda-ia/ui/AgentIntro";
import { AgentScreen } from "@/features/agenda-ia/ui/AgentScreen";
import type { AgentView } from "@/features/agenda-ia/view";
import { settingsGroups, type SettingsFacts } from "@/features/settings/summary";

const view = (over: Partial<AgentView> = {}): AgentView => ({
  access: "ready",
  onSale: false,
  whatsappOn: true,
  platformOn: true,
  config: { enabled: false, guestsOn: false, levels: { book: "auto", reschedule: "auto", cancel: "ask" }, rules: "" },
  usage: { used: 0, limit: 150, state: "ok", resetsOn: "junho" },
  ...over,
});
const main = () => screen.getByRole("switch", { name: "A IA atende no WhatsApp" });

describe("Ajustes > Agenda automática", () => {
  beforeEach(() => save.mockReset().mockResolvedValue({ ok: true }));

  it("liga e grava só o que mudou", async () => {
    render(<AgentScreen view={view()} />);
    await userEvent.click(main());
    expect(save).toHaveBeenCalledWith({ enabled: true });
    expect(main()).toHaveAttribute("aria-checked", "true");
  });

  it("falha ao salvar volta o interruptor", async () => {
    save.mockResolvedValue({ ok: false, code: "UNKNOWN" });
    render(<AgentScreen view={view()} />);
    await userEvent.click(main());
    await waitFor(() => expect(main()).toHaveAttribute("aria-checked", "false"));
  });

  it("WhatsApp desconectado trava o interruptor e oferece conectar", () => {
    render(<AgentScreen view={view({ whatsappOn: false })} />);
    expect(main()).toBeDisabled();
    expect(screen.getByRole("link", { name: "Conectar WhatsApp" })).toHaveAttribute("href", "/ajustes/whatsapp");
  });

  it("chave geral desligada avisa que ainda não atende", () => {
    render(<AgentScreen view={view({ platformOn: false })} />);
    expect(screen.getByText(/Ainda não está atendendo/)).toBeInTheDocument();
  });

  it("no fim das conversas diz até quando parou", () => {
    render(<AgentScreen view={view({ usage: { used: 150, limit: 150, state: "capped", resetsOn: "junho" } })} />);
    expect(screen.getByText(/parou de atender até 1º de junho/)).toBeInTheDocument();
  });

  it("sem o pacote, o app do iPhone não fala em plano nem preço", () => {
    const { container, rerender } = render(<AgentIntro iosStore />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(container.textContent).not.toMatch(/R\$|plano|assinar/i);
    rerender(<AgentIntro iosStore={false} />);
    expect(screen.getByRole("link", { name: "Ver plano" })).toHaveAttribute("href", "/ajustes/plano");
  });

  it("a linha vem logo após Agendamento online e só quando há o que mostrar", () => {
    const facts = {
      whatsapp: { connected: false, number: null },
      google: false,
      iphone: false,
      locationOn: false,
      week: [],
      reminders: { first: false, hours: 24, secondHours: null },
      wallet: { depositPct: 30, cancelNoticeHours: 24 },
      replies: 0,
      online: { on: false, slug: null },
      plan: null,
    } as unknown as SettingsFacts;
    const lines = (agentStatus: string | null) =>
      settingsGroups({ ...facts, agentStatus }, "owner").find((g) => g.title === "Regras do atendimento")!.lines.map((l) => l.section);
    expect(lines("Desligada")).toEqual(["mensagens", "expediente", "agendamento", "agendaIa", "pagamentos"]);
    expect(lines(null)).not.toContain("agendaIa");
  });
});
