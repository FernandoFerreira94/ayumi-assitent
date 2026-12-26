import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { claimWelcome, markWelcomeSent, state, sendText } = vi.hoisted(() => ({
  claimWelcome: vi.fn(),
  markWelcomeSent: vi.fn(),
  state: vi.fn(),
  sendText: vi.fn(),
}));
vi.mock("@/features/welcome/claim", () => ({ claimWelcome, markWelcomeSent }));
vi.mock("@/features/messaging/evolution-admin", () => ({ adminFromEnv: () => ({ state }) }));
vi.mock("@/features/support/messaging", () => ({ supportMessaging: () => ({ sendText }) }));

import { sendWelcomeWhatsapp, welcomeText } from "@/features/welcome/whatsapp";

const input = { tenantId: "t1", phoneE164: "+5511999999999", firstName: "Carla" };

describe("welcomeText", () => {
  it("monta o texto com o nome, a estrela e sem número de suporte", () => {
    expect(welcomeText("Carla")).toBe(
      "Oie, Carla! Aqui é a Bubbly 🫧\n\nSua conta foi criada com sucesso! ⭐\n\nPara acessar, é só entrar pelo link: https://app.bubbly.app.br\n\nA equipe Bubbly fica feliz por ter você com a gente!",
    );
  });
  it("sem nome", () => {
    expect(welcomeText("  ").startsWith("Oie! Aqui é a Bubbly 🫧")).toBe(true);
  });
});

describe("sendWelcomeWhatsapp", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.mockResolvedValue("open");
    claimWelcome.mockResolvedValue(true);
    sendText.mockResolvedValue(undefined);
  });
  it("desconectado: não reserva nem envia", async () => {
    state.mockResolvedValue("close");
    expect(await sendWelcomeWhatsapp(input)).toBe(false);
    expect(claimWelcome).not.toHaveBeenCalled();
    expect(sendText).not.toHaveBeenCalled();
  });
  it("já reservado: não envia", async () => {
    claimWelcome.mockResolvedValue(false);
    expect(await sendWelcomeWhatsapp(input)).toBe(false);
    expect(sendText).not.toHaveBeenCalled();
  });
  it("falha no envio não lança", async () => {
    sendText.mockRejectedValue(new Error("boom"));
    expect(await sendWelcomeWhatsapp(input)).toBe(false);
    expect(markWelcomeSent).not.toHaveBeenCalled();
  });
  it("enviado: marca", async () => {
    expect(await sendWelcomeWhatsapp(input)).toBe(true);
    expect(sendText).toHaveBeenCalledTimes(1);
    expect(sendText.mock.calls[0][0]).toBe("+5511999999999");
    expect(markWelcomeSent).toHaveBeenCalledWith("t1", "whatsapp");
  });
});
