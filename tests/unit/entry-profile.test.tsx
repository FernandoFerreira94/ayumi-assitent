import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/brand/Mascot", () => ({ Mascot: () => null }));
vi.mock("@/components/feedback/toast", () => ({
  notify: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("@/features/salon/actions", () => ({
  saveOnboardingSalon: vi.fn(),
}));
vi.mock("@/features/salon/AddressCard", () => ({
  AddressCard: ({ compact }: { compact?: boolean }) => (
    <div data-testid="address-card">{compact ? "endereço opcional" : "endereço"}</div>
  ),
}));

import { saveOnboardingSalon } from "@/features/salon/actions";
import { EntrySalon } from "@/features/onboarding/EntrySalon";
import { EntryYou } from "@/features/onboarding/EntryYou";
import { notify } from "@/components/feedback/toast";
import type { StudioAddress } from "@/features/salon/address";

const emptyAddress: StudioAddress = {
  cep: "",
  street: "",
  number: "",
  complement: "",
  district: "",
  city: "",
  state: "",
};

describe("EntryYou", () => {
  it("pré-preenche nome e sobrenome (ex.: conta Google) e junta ao continuar", async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(
      <EntryYou initial={{ firstName: "Carla", lastName: "Mendes" }} profileOnly={false} onContinue={onContinue} />,
    );
    expect(screen.getByRole("textbox", { name: "Nome" })).toHaveValue("Carla");
    expect(screen.getByRole("textbox", { name: "Sobrenome" })).toHaveValue("Mendes");
    await user.click(screen.getByRole("button", { name: /Continuar/ }));
    expect(onContinue).toHaveBeenCalledWith({ firstName: "Carla", lastName: "Mendes" });
  });

  it("exige nome e sobrenome antes de seguir", async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(<EntryYou initial={{ firstName: "", lastName: "" }} profileOnly={false} onContinue={onContinue} />);
    await user.click(screen.getByRole("button", { name: /Continuar/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Informe seu nome");
    expect(onContinue).not.toHaveBeenCalled();

    await user.type(screen.getByRole("textbox", { name: "Nome" }), "Carla");
    await user.click(screen.getByRole("button", { name: /Continuar/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Informe seu sobrenome");
    expect(onContinue).not.toHaveBeenCalled();
  });
});

describe("EntrySalon", () => {
  const person = { firstName: "Carla", lastName: "Mendes" };

  it("exige nome do salão e segmento; telefone e endereço podem ficar vazios", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    vi.mocked(saveOnboardingSalon).mockResolvedValue({ ok: true, data: undefined });
    render(
      <EntrySalon
        person={person}
        initial={{ name: "", businessPhone: "", segments: [] }}
        address={emptyAddress}
        phoneFromWhatsapp={false}
        profileOnly={false}
        onBack={() => undefined}
        onSaved={onSaved}
      />,
    );
    expect(screen.getByTestId("address-card")).toHaveTextContent("endereço opcional");
    await user.click(screen.getByRole("button", { name: /Salvar e continuar/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Dê um nome ao estabelecimento");
    expect(saveOnboardingSalon).not.toHaveBeenCalled();

    await user.type(screen.getByRole("textbox", { name: "Nome do estabelecimento" }), "Studio Carla");
    await user.click(screen.getByRole("button", { name: /Salvar e continuar/ }));
    // Sem telefone não trava: o próximo aviso já é o do segmento
    expect(screen.getByRole("alert")).toHaveTextContent("Marque pelo menos um segmento");
    expect(onSaved).not.toHaveBeenCalled();
    // A tela devolve o foco ao campo do aviso num requestAnimationFrame: sem esperar, ele roubava o foco no meio da digitação abaixo
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

    // Telefone digitado errado continua avisando
    await user.type(screen.getByRole("textbox", { name: /Telefone do estabelecimento/ }), "123");
    await user.click(screen.getByRole("button", { name: /Salvar e continuar/ }));
    // waitFor: sob carga (suíte inteira com banco) o aviso novo chega depois do clique
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Confira o telefone com DDD"));
  });

  it("salva sem telefone do salão", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    vi.mocked(saveOnboardingSalon).mockClear().mockResolvedValue({ ok: true, data: undefined });
    render(
      <EntrySalon
        person={person}
        initial={{ name: "Studio Carla", businessPhone: "", segments: ["nail_designer"] }}
        address={emptyAddress}
        phoneFromWhatsapp={false}
        profileOnly={true}
        onBack={() => undefined}
        onSaved={onSaved}
      />,
    );
    await user.click(screen.getByRole("button", { name: /Salvar e continuar/ }));
    expect(saveOnboardingSalon).toHaveBeenCalledTimes(1);
    const fd = vi.mocked(saveOnboardingSalon).mock.calls[0]![0] as FormData;
    expect(fd.get("businessPhone")).toBe("");
    expect(onSaved).toHaveBeenCalledWith("Studio Carla");
  });

  it("salva nome juntado e segue sem endereço quando os obrigatórios estão ok", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    vi.mocked(saveOnboardingSalon).mockResolvedValue({ ok: true, data: undefined });
    render(
      <EntrySalon
        person={person}
        initial={{ name: "Studio Carla", businessPhone: "(12) 98765-4321", segments: ["nail_designer"] }}
        address={emptyAddress}
        phoneFromWhatsapp={false}
        profileOnly={true}
        onBack={() => undefined}
        onSaved={onSaved}
      />,
    );
    await user.click(screen.getByRole("button", { name: /Salvar e continuar/ }));
    expect(saveOnboardingSalon).toHaveBeenCalledTimes(1);
    const fd = vi.mocked(saveOnboardingSalon).mock.calls[0]![0] as FormData;
    expect(fd.get("firstName")).toBe("Carla");
    expect(fd.get("lastName")).toBe("Mendes");
    expect(fd.get("name")).toBe("Studio Carla");
    expect(fd.get("businessPhone")).toBe("(12) 98765-4321");
    expect(fd.getAll("segments")).toEqual(["nail_designer"]);
    expect(notify.success).toHaveBeenCalledWith("Dados do estabelecimento salvos");
    expect(onSaved).toHaveBeenCalledWith("Studio Carla");
  });
});
