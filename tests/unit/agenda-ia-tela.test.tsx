import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const save = vi.hoisted(() => vi.fn());
vi.mock("@/features/agenda-ia/actions", () => ({ saveAgentAction: save }));
vi.mock("@/features/agenda-ia/test-actions", () => ({ testAgentAction: vi.fn() }));

import { AgentIntro } from "@/features/agenda-ia/ui/AgentIntro";
import { AgentScreen } from "@/features/agenda-ia/ui/AgentScreen";
import type { AgentView } from "@/features/agenda-ia/view";
import { settingsGroups, type SettingsFacts } from "@/features/settings/summary";

// O jsdom não tem captura de ponteiro, que a gaveta usa no toque
Element.prototype.setPointerCapture ??= () => {};

const view = (over: Partial<AgentView> = {}): AgentView => ({
  access: "ready",
  onSale: false,
  whatsappOn: true,
  platformOn: true,
  config: { enabled: false, guestsOn: false, levels: { book: "auto", reschedule: "auto", cancel: "ask" }, rules: "", rulesOn: true, tone: "acolhedora", emoji: "poucos" },
  tested: true,
  guests: [],
  usage: { used: 0, limit: 150, state: "ok", resetsOn: "junho" },
  ...over,
});
const main = () => screen.getByRole("switch", { name: "A IA atende no WhatsApp" });

describe("Ajustes > Agenda automática", () => {
  beforeEach(() => save.mockReset().mockResolvedValue({ ok: true }));

  it("escolher o jeito de falar grava e muda o exemplo", async () => {
    render(<AgentScreen view={view()} />);
    await userEvent.click(screen.getByRole("button", { name: /Jeito de falar/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Delicada" }));
    expect(save).toHaveBeenCalledWith({ tone: "delicada" });
    expect(screen.getByText(/Claro, com prazer/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Nenhum" }));
    expect(save).toHaveBeenCalledWith({ emoji: "nenhum" });
  });

  it("falhou ao salvar o jeito: volta ao anterior", async () => {
    save.mockResolvedValue({ ok: false, code: "UNKNOWN" });
    render(<AgentScreen view={view()} />);
    await userEvent.click(screen.getByRole("button", { name: /Jeito de falar/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Direta" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Acolhedora" })).toHaveAttribute("aria-pressed", "true"));
  });

  it("as regras ligam e desligam, e o texto abre pelo nome", async () => {
    render(<AgentScreen view={view()} />);
    await userEvent.click(screen.getByRole("switch", { name: "Usar minhas regras" }));
    expect(save).toHaveBeenCalledWith({ rulesOn: false });
    await userEvent.click(screen.getByRole("button", { name: /Minhas regras/ }));
    expect(await screen.findByRole("textbox", { name: "Minhas regras" })).toBeInTheDocument();
  });

  it("liga e grava só o que mudou", async () => {
    render(<AgentScreen view={view()} />);
    await userEvent.click(main());
    expect(save).toHaveBeenCalledWith({ enabled: true });
    expect(main()).toHaveAttribute("aria-checked", "true");
  });

  it("na primeira vez, propõe testar antes; Ligar agora liga", async () => {
    render(<AgentScreen view={view({ tested: false })} />);
    await userEvent.click(main());
    expect(save).not.toHaveBeenCalled();
    expect(await screen.findByRole("dialog", { name: "Teste antes de ligar" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ligar agora" }));
    expect(save).toHaveBeenCalledWith({ enabled: true });
  });

  it("Testar abre a conversa de teste sem ligar", async () => {
    render(<AgentScreen view={view({ tested: false })} />);
    await userEvent.click(main());
    await userEvent.click(await screen.findByRole("button", { name: "Testar" }));
    expect(await screen.findByText("Teste: nada é gravado nem enviado")).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it("chave geral desligada não oferece teste; quem espera resposta aparece com link", () => {
    const guests = [{ id: "g", phone: "(11) 93333-4444", waUrl: "https://wa.me/5511933334444", when: "10/12 às 10:00" }];
    render(<AgentScreen view={view({ platformOn: false, guests })} />);
    expect(screen.queryByRole("button", { name: "Testar a IA" })).toBeNull();
    expect(screen.getByRole("link", { name: "Abrir no WhatsApp" })).toHaveAttribute("href", "https://wa.me/5511933334444");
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
      salon: { name: "Studio", street: null, number: null },
      online: { on: false, slug: null },
      plan: null,
    } as unknown as SettingsFacts;
    const lines = (agentStatus: string | null) =>
      settingsGroups({ ...facts, agentStatus }, "owner").find((g) => g.aba === "atendimento")!.lines.map((l) => l.section);
    expect(lines("Desligada")).toEqual(["mensagens", "expediente", "agendamento", "agendaIa", "pagamentos"]);
    expect(lines(null)).not.toContain("agendaIa");
  });
});
