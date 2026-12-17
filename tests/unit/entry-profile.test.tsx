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
vi.mock("@/features/salon/address-actions", () => ({ lookupCep: vi.fn() }));

import { saveOnboardingSalon } from "@/features/salon/actions";
import { EntrySalon } from "@/features/onboarding/EntrySalon";
import { EntryYou } from "@/features/onboarding/EntryYou";
import { notify } from "@/components/feedback/toast";
import { maskPhone } from "@/lib/phone";
import type { StudioAddress } from "@/features/salon/address";

// A entrada tem a folha "Como funciona?" (vaul); jsdom não tem matchMedia
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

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

  it("exige o nome antes de seguir; sobrenome vazio passa", async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(<EntryYou initial={{ firstName: "", lastName: "" }} profileOnly={false} onContinue={onContinue} />);
    await user.click(screen.getByRole("button", { name: /Continuar/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Informe seu nome");
    expect(onContinue).not.toHaveBeenCalled();

    await user.type(screen.getByRole("textbox", { name: "Nome" }), "Carla");
    await user.click(screen.getByRole("button", { name: /Continuar/ }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onContinue).toHaveBeenCalledWith({ firstName: "Carla", lastName: "" });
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
    await user.click(screen.getByRole("button", { name: /Salvar e continuar/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Dê um nome ao estabelecimento");
    expect(saveOnboardingSalon).not.toHaveBeenCalled();

    await user.type(screen.getByRole("textbox", { name: "Nome do estabelecimento" }), "Studio Carla");
    await user.click(screen.getByRole("button", { name: /Salvar e continuar/ }));
    // Sem telefone não trava: o próximo aviso já é o do segmento
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Marque pelo menos um segmento"));
    expect(onSaved).not.toHaveBeenCalled();
    // O aviso leva o foco para os segmentos num requestAnimationFrame: sob carga ele chega atrasado e,
    // se chegar no meio do user.type, o "123" cai fora do telefone. Espera o foco assentar antes de digitar.
    await waitFor(() => expect(screen.getByRole("button", { name: "Segmentos" })).toHaveFocus());

    // Telefone digitado errado continua avisando
    const phone = screen.getByRole("textbox", { name: /Telefone do estabelecimento/ });
    await user.type(phone, "123");
    expect(phone).toHaveValue(maskPhone("123"));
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
    expect(onSaved).toHaveBeenCalledWith("Studio Carla", ["nail_designer"]);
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
    expect(onSaved).toHaveBeenCalledWith("Studio Carla", ["nail_designer"]);
  });

  it("endereço aberto, sem botão de cadastro e sem a pergunta de equipe", () => {
    render(
      <EntrySalon
        person={person}
        initial={{ name: "", businessPhone: "", segments: [] }}
        address={emptyAddress}
        phoneFromWhatsapp={false}
        profileOnly={false}
        onBack={() => undefined}
        onSaved={() => undefined}
      />,
    );
    expect(screen.queryByRole("button", { name: /Cadastrar endereço/ })).toBeNull();
    expect(screen.queryByText("Você trabalha só ou com equipe?")).toBeNull();
    for (const label of ["CEP", "Rua", "Número", "Complemento", "Bairro", "Cidade", "UF"])
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    expect(
      screen.getByText("Ao informar o número, você aceita receber uma mensagem de boas-vindas da Bubbly no WhatsApp."),
    ).toBeInTheDocument();
  });

  it("salva com endereço: manda os sete campos e nunca team", async () => {
    const user = userEvent.setup();
    vi.mocked(saveOnboardingSalon).mockClear().mockResolvedValue({ ok: true, data: undefined });
    render(
      <EntrySalon
        person={person}
        initial={{ name: "Studio Carla", businessPhone: "", segments: ["nail_designer"] }}
        address={{
          cep: "12245-000",
          street: "Rua das Flores",
          number: "430",
          complement: "Sala 2",
          district: "Centro",
          city: "São José dos Campos",
          state: "SP",
        }}
        phoneFromWhatsapp={false}
        profileOnly={true}
        onBack={() => undefined}
        onSaved={() => undefined}
      />,
    );
    await user.click(screen.getByRole("button", { name: /Salvar e continuar/ }));
    const fd = vi.mocked(saveOnboardingSalon).mock.calls[0]![0] as FormData;
    expect(Object.fromEntries(["cep", "street", "number", "complement", "district", "city", "state"].map((k) => [k, fd.get(k)]))).toEqual({
      cep: "12245-000",
      street: "Rua das Flores",
      number: "430",
      complement: "Sala 2",
      district: "Centro",
      city: "São José dos Campos",
      state: "SP",
    });
    expect(fd.has("team")).toBe(false);
  });

  it("endereço pela metade: erro no campo, foco nele e nada é enviado", async () => {
    const user = userEvent.setup();
    vi.mocked(saveOnboardingSalon).mockClear();
    render(
      <EntrySalon
        person={person}
        initial={{ name: "Studio Carla", businessPhone: "", segments: ["nail_designer"] }}
        address={{ ...emptyAddress, cep: "12245-000", street: "Rua das Flores", district: "Centro", city: "SJC", state: "SP" }}
        phoneFromWhatsapp={false}
        profileOnly={true}
        onBack={() => undefined}
        onSaved={() => undefined}
      />,
    );
    await user.click(screen.getByRole("button", { name: /Salvar e continuar/ }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Informe o número (ou s/n)."));
    await waitFor(() => expect(screen.getByLabelText("Número")).toHaveFocus());
    expect(saveOnboardingSalon).not.toHaveBeenCalled();
  });

  it("resposta VALIDATION do servidor no número: foco no campo e a mensagem", async () => {
    const user = userEvent.setup();
    vi.mocked(saveOnboardingSalon)
      .mockClear()
      .mockResolvedValue({ ok: false, code: "VALIDATION", field: "number" } as never);
    render(
      <EntrySalon
        person={person}
        initial={{ name: "Studio Carla", businessPhone: "", segments: ["nail_designer"] }}
        address={emptyAddress}
        phoneFromWhatsapp={false}
        profileOnly={true}
        onBack={() => undefined}
        onSaved={() => undefined}
      />,
    );
    await user.click(screen.getByRole("button", { name: /Salvar e continuar/ }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Informe o número (ou s/n)."));
    await waitFor(() => expect(screen.getByLabelText("Número")).toHaveFocus());
  });
});
