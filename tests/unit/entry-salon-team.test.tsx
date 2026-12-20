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

/** Passo Salão do primeiro acesso: a equipe só entra com o plano Empresa, então nada é perguntado aqui. */
// A entrada tem a folha "Como funciona?" (vaul); jsdom não tem matchMedia
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

describe("EntrySalon: sem pergunta da equipe", () => {
  it("não pergunta sobre equipe e não manda team (toda conta nova começa no Individual)", async () => {
    const user = userEvent.setup();
    salon();
    expect(screen.queryByText("Você trabalha só ou com equipe?")).toBeNull();
    await user.click(screen.getByRole("button", { name: /Salvar e continuar/ }));
    const fd = vi.mocked(saveOnboardingSalon).mock.calls.at(-1)![0] as FormData;
    expect(fd.has("team")).toBe(false);
  });
});
