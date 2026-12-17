import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_HOURS } from "@/features/hours/slots";

const ok = { ok: true };
const saveMyProfile = vi.fn(async () => ok);
const saveMyPix = vi.fn(async () => ok);
const finishSetup = vi.fn(async () => ok);
vi.mock("@/features/team/setup-actions", () => ({ saveMyProfile, saveMyPix, finishSetup }));
vi.mock("@/features/team/actions", () => ({ setProfessionalPhoto: vi.fn() }));
vi.mock("@/features/hours/actions", () => ({ saveWorkingHours: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));

// useInstall e a folha do expediente usam matchMedia, que o jsdom não tem
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList);

const { ProfessionalSetupFlow } = await import("@/features/team/setup/ProfessionalSetupFlow");

const flow = (mode: "salon" | "own") =>
  render(
    <ProfessionalSetupFlow
      salonName="Studio Bia"
      mode={mode}
      me={{
        id: "p1",
        name: "Bia",
        fullName: "Beatriz dos Santos",
        birthDate: "1998-05-20",
        instagram: null,
        phone: "(12) 98123-4567",
        email: "bia@exemplo.com",
        profession: "Manicure",
        hasPhoto: false,
      }}
      pix={{ type: "phone", key: "", holder: "Beatriz dos Santos" }}
      week={DEFAULT_HOURS}
      services={[{ id: "s1", name: "Esmaltação", durationMin: 40 }]}
    />,
  );

async function toHoursStep() {
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
  await screen.findByRole("heading", { name: "Onde você recebe" });
  fireEvent.change(screen.getByLabelText("Chave"), { target: { value: "12981234567" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar e continuar" }));
  await screen.findByRole("heading", { name: "Seu horário e serviços" });
}

describe("Primeiro acesso do profissional", () => {
  it("CLT mostra horário só leitura e os serviços do salão", async () => {
    flow("salon");
    expect(screen.getByRole("heading", { name: "Confira seus dados" })).toBeInTheDocument();
    await toHoursStep();
    expect(saveMyProfile).toHaveBeenCalledWith({ fullName: "Beatriz dos Santos", birthDate: "1998-05-20", instagram: "" });
    expect(saveMyPix).toHaveBeenCalledWith({ type: "phone", key: "(12) 98123-4567", holder: "Beatriz dos Santos" });
    expect(screen.getByText("Esmaltação")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
  });

  it("parceria mostra Editar, Voltar retorna e o último passo termina", async () => {
    flow("own");
    await toHoursStep();
    expect(screen.getByRole("button", { name: "Editar" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    await screen.findByRole("heading", { name: "Onde você recebe" });
    fireEvent.click(screen.getByRole("button", { name: "Salvar e continuar" }));
    await screen.findByRole("heading", { name: "Seu horário e serviços" });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByRole("heading", { name: "Tudo pronto, Bia!" });
    fireEvent.click(screen.getByRole("button", { name: "Abrir minha agenda" }));
    await waitFor(() => expect(finishSetup).toHaveBeenCalled());
  });
});
