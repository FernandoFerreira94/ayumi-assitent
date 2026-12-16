import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/brand/Mascot", () => ({ Mascot: () => null }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/features/salon/actions", () => ({
  saveOnboardingSalon: vi.fn(async () => ({ ok: true, data: undefined })),
}));
vi.mock("@/features/salon/AddressCard", () => ({ AddressCard: () => null }));

import { saveOnboardingSalon } from "@/features/salon/actions";
import { EntrySalon } from "@/features/onboarding/EntrySalon";

const address = { cep: "", street: "", number: "", complement: "", district: "", city: "", state: "" };
const salon = () =>
  render(
    <EntrySalon
      person={{ firstName: "Carla", lastName: "Mendes" }}
      initial={{ name: "Studio Carla", businessPhone: "", segments: ["nail_designer"] }}
      address={address}
      phoneFromWhatsapp={false}
      profileOnly={false}
      onBack={() => undefined}
      onSaved={() => undefined}
    />,
  );

/** Passo Salão do primeiro acesso: "Você trabalha só ou com equipe?" (opcional; "com equipe" liga o passo a passo). */
// A entrada tem a folha "Como funciona?" (vaul); jsdom não tem matchMedia
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

describe("EntrySalon: só ou com equipe", () => {
  it("sem resposta: não manda nada (salão de uma pessoa segue igual)", async () => {
    const user = userEvent.setup();
    salon();
    expect(screen.getByRole("radiogroup", { name: "Você trabalha só ou com equipe?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Salvar e continuar/ }));
    const fd = vi.mocked(saveOnboardingSalon).mock.calls.at(-1)![0] as FormData;
    expect(fd.has("team")).toBe(false);
  });

  it("com equipe: explica o passo a passo e manda team=team", async () => {
    const user = userEvent.setup();
    salon();
    await user.click(screen.getByRole("radio", { name: "Com equipe" }));
    expect(screen.getByText(/passo a passo para montar a equipe/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Salvar e continuar/ }));
    const fd = vi.mocked(saveOnboardingSalon).mock.calls.at(-1)![0] as FormData;
    expect(fd.get("team")).toBe("team");
  });
});
