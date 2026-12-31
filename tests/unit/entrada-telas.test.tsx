import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/features/salon/mascot-actions", () => ({ saveMascot: vi.fn() }));
vi.mock("@/features/salon/actions", () => ({ saveOnboardingSalon: vi.fn() }));
vi.mock("@/features/salon/address-actions", () => ({ lookupCep: vi.fn() }));
vi.mock("@/features/hours/actions", () => ({ saveWorkingHours: vi.fn() }));
vi.mock("@/features/holidays/actions", () => ({ saveHolidaysOff: vi.fn() }));
vi.mock("@/features/onboarding/actions", () => ({ finishOnboarding: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/features/contacts/share-actions", () => ({ declineContacts: vi.fn() }));
vi.mock("@/features/contacts/ImportSheet", () => ({ ImportSheet: () => null }));
vi.mock("@/features/reminders/MessagesCenter", () => ({ MessagesCenter: () => <p>Central aberta</p> }));
vi.mock("@/features/owner-notices/enable-location", () => ({ enableDeviceLocation: vi.fn() }));
vi.mock("@/lib/auth-client", () => ({ authClient: {} }));
const granted = vi.hoisted(() => vi.fn());
vi.mock("@/features/owner-notices/device-location", () => ({ locationGranted: granted }));

import { EntryFlow } from "@/features/onboarding/EntryFlow";
import type { MessageSettings } from "@/features/reminders/core";

window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

type Props = ComponentProps<typeof EntryFlow>;
const tudoLigado = new Proxy({}, { get: () => true }) as MessageSettings;
const fluxo = (p: Partial<Props> = {}) =>
  render(
    <EntryFlow
      firstName="Carla"
      person={{ firstName: "Carla", lastName: "" }}
      salon={{ name: "", businessPhone: "", phoneFromWhatsapp: false, segments: [] }}
      address={{ cep: "", street: "", number: "", complement: "", district: "", city: "", state: "" }}
      profileComplete={false}
      onboardingPending
      initialWeek={[]}
      holidaysOff={null}
      messages={tudoLigado}
      messageAddress=""
      whatsappOn={false}
      googleConnected={false}
      locationOn={false}
      publicKey={null}
      startAt="you"
      googleFailed={false}
      iphoneCard={null}
      isProfessional={false}
      soloSalon
      {...p}
    />,
  );
const titulo = () => screen.getByRole("heading", { level: 1 }).textContent;

describe("primeiro acesso: uma tela só, com o mascote trocando de lugar", () => {
  beforeEach(() => {
    localStorage.clear();
    granted.mockReset().mockResolvedValue(false);
  });

  it("de Você para o estabelecimento o mascote é o mesmo elemento", async () => {
    const user = userEvent.setup();
    fluxo();
    const mascote = document.querySelector("[data-mascote]");
    expect(mascote).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    expect(titulo()).toBe("Onde você atende?");
    expect(document.querySelector("[data-mascote]")).toBe(mascote);
    expect(document.querySelectorAll("[data-cena]")).toHaveLength(1);
  });

  it("o título de Você usa o nome salvo e não muda enquanto a pessoa digita", async () => {
    const user = userEvent.setup();
    const { unmount } = fluxo({ person: { firstName: "", lastName: "" } });
    expect(titulo()).toBe("Como você se chama?");
    await user.type(screen.getByRole("textbox", { name: "Nome" }), "Bia");
    expect(titulo()).toBe("Como você se chama?");
    unmount();
    localStorage.clear();
    fluxo();
    expect(titulo()).toBe("Posso te chamar de Carla?");
  });

  it("assistente: 6 opções, e Ver todos abre as categorias no mesmo lugar", async () => {
    const user = userEvent.setup();
    fluxo({ startAt: "assistant" });
    expect(titulo()).toBe("Prazer, Carla!");
    expect(screen.getByRole("list", { name: "Assistentes" }).querySelectorAll("button")).toHaveLength(6);
    await user.click(screen.getByRole("button", { name: "Ver todos" }));
    for (const name of ["Masculino", "Feminino", "Animais"]) expect(screen.getByRole("tab", { name })).toBeInTheDocument();
  });

  it("agenda: voltou do Google sem conectar, avisa e segue só com o Bubbly", () => {
    fluxo({ startAt: "calendar", googleFailed: true });
    expect(screen.getByRole("status")).toHaveTextContent("Google não conectado");
    expect(screen.getByRole("button", { name: "Usar só a agenda do Bubbly" })).toBeEnabled();
  });

  it("localização: enquanto o aparelho não responde, a tela da agenda continua no palco", async () => {
    const user = userEvent.setup();
    let responde: (v: boolean) => void = () => {};
    granted.mockReturnValue(new Promise<boolean>((r) => (responde = r)));
    fluxo({ startAt: "calendar" });
    await user.click(screen.getByRole("button", { name: "Usar só a agenda do Bubbly" }));
    expect(titulo()).toBe("Juntar com a agenda do celular?");
    await act(async () => responde(false));
    await waitFor(() => expect(titulo()).toBe("Quer saber se vai chover?"));
  });
});
