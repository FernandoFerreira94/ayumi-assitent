// Tudo que muda dentro do sistema quando a chave da App Store é ligada. Desligada: install-guide.test.tsx.
import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_HOURS } from "@/features/hours/slots";
import { InstallGuide, InstallSheet } from "@/features/install/InstallGuide";
import type { InstallState } from "@/features/install/useInstall";
import { EntryFlow } from "@/features/onboarding/EntryFlow";
import { abrirFichas, GUIA } from "@/features/suporte-ia/guia";
import { ProfessionalSetupFlow } from "@/features/team/setup/ProfessionalSetupFlow";

vi.mock("@/features/install/app-store.json", () => ({
  default: { live: true, url: "https://apps.apple.com/br/app/id6851317208" },
}));
let current: InstallState | null = null;
vi.mock("@/features/install/useInstall", () => ({ useInstall: () => current }));
vi.mock("@/components/brand/Mascot", () => ({ Mascot: () => null }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));
vi.mock("@/features/team/setup-actions", () => ({ saveMyProfile: vi.fn(async () => ({ ok: true })), saveMyPix: vi.fn(async () => ({ ok: true })), finishSetup: vi.fn() }));
vi.mock("@/features/team/actions", () => ({ setProfessionalPhoto: vi.fn() }));
vi.mock("@/features/hours/actions", () => ({ saveWorkingHours: vi.fn() }));
vi.mock("@/features/salon/actions", () => ({ saveOnboardingSalon: vi.fn() }));
vi.mock("@/features/salon/address-actions", () => ({ lookupCep: vi.fn() }));
vi.mock("@/features/salon/mascot-actions", () => ({ saveMascot: vi.fn() }));
vi.mock("@/features/onboarding/actions", () => ({ finishOnboarding: vi.fn() }));
vi.mock("@/features/contacts/share-actions", () => ({ declineContacts: vi.fn() }));
vi.mock("@/features/contacts/BringClientsCard", () => ({ BringClientsCard: () => null }));
vi.mock("@/features/contacts/ImportSheet", () => ({ ImportSheet: () => null }));
vi.mock("@/features/reminders/MessagesCenter", () => ({ MessagesCenter: () => null }));
vi.mock("@/features/owner-notices/enable-location", () => ({ enableDeviceLocation: vi.fn() }));
vi.mock("@/features/push/enable", () => ({ enablePush: vi.fn() }));
vi.mock("@/features/push/use-push-state", () => ({ usePushState: () => "unsupported" }));

window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

const APPLE = "Baixar na App Store";
const GOOGLE = "Disponível no Google Play";
const state = (platform: InstallState["platform"], canPrompt = false): InstallState => ({ platform, canPrompt, prompt: async () => {} });
const sheet = (s: InstallState) => render(<InstallSheet install={s} open onOpenChange={() => {}} />);

beforeEach(() => {
  current = null;
});

describe("folha de instalar", () => {
  it("iPhone: Baixe o Bubbly, selo da Apple e nenhum passo do Safari", () => {
    sheet(state("ios"));
    expect(screen.getByRole("dialog", { name: "Baixe o Bubbly" })).toBeTruthy();
    expect(screen.getByRole("link", { name: APPLE })).toBeTruthy();
    expect(screen.queryByRole("link", { name: GOOGLE })).toBeNull();
    expect(document.body.textContent).not.toMatch(/Adicionar à Tela de Início|Instagram/);
  });
  it("computador: os dois selos, por aparelho, sem passos nem dica do Instagram", () => {
    sheet(state("other"));
    expect(screen.getByRole("region", { name: "No iPhone" }).querySelector(`[aria-label="${APPLE}"]`)).not.toBeNull();
    expect(screen.getByRole("region", { name: "No Android" }).querySelector(`[aria-label="${GOOGLE}"]`)).not.toBeNull();
    expect(document.body.textContent).not.toMatch(/Adicionar à Tela de Início|Instagram|siga os passos/);
  });
  it("computador com instalador do Chrome mantém Instalar agora", () => {
    sheet(state("other", true));
    expect(screen.getByText("Instalar agora")).toBeTruthy();
  });
});

describe("botão de instalar", () => {
  const guide = (platform: InstallState["platform"], compact = false) => {
    current = state(platform);
    return render(<InstallGuide compact={compact} />);
  };
  it("login no iPhone: nada (o selo mora no fim da página)", () => {
    expect(guide("ios", true).container.innerHTML).toBe("");
  });
  it("ajustes no iPhone: o selo", () => {
    guide("ios");
    expect(screen.getByRole("link", { name: APPLE })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("ajustes no computador: os dois selos", () => {
    guide("other");
    expect(screen.getByRole("link", { name: APPLE })).toBeTruthy();
    expect(screen.getByRole("link", { name: GOOGLE })).toBeTruthy();
  });
});

it("fim da entrada no iPhone, mesmo pelo Instagram: Baixe o Bubbly na App Store", () => {
  current = state("ios");
  Object.defineProperty(navigator, "userAgent", { value: "iPhone Instagram 300.0", configurable: true });
  const props = {
    firstName: "Carla",
    person: { firstName: "Carla", lastName: "" },
    salon: { name: "Studio", businessPhone: "", phoneFromWhatsapp: false, segments: [] },
    profileComplete: true,
    onboardingPending: true,
    initialWeek: DEFAULT_HOURS,
    startAt: "install",
  } as unknown as ComponentProps<typeof EntryFlow>;
  render(<EntryFlow {...props} />);
  expect(screen.getByRole("heading", { name: "Baixe o Bubbly na App Store" })).toBeTruthy();
  expect(screen.getByRole("link", { name: APPLE })).toBeTruthy();
});

it("cadastro do profissional no iPhone: o selo, mesmo com instalador disponível", async () => {
  current = state("ios", true);
  render(
    <ProfessionalSetupFlow
      salonName="Studio Bia"
      mode="salon"
      me={{ id: "p1", name: "Bia", fullName: "Beatriz", birthDate: "", instagram: null, phone: "", email: "", profession: null, hasPhoto: false }}
      pix={{ type: "phone", key: "", holder: "" }}
      week={DEFAULT_HOURS}
      services={[]}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
  await screen.findByRole("heading", { name: "Onde você recebe" });
  fireEvent.click(screen.getByRole("button", { name: "Salvar e continuar" }));
  await screen.findByRole("heading", { name: "Seu horário e serviços" });
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
  await screen.findByRole("heading", { name: "Tudo pronto, Bia!" });
  expect(screen.getByRole("link", { name: APPLE })).toBeTruthy();
  expect(screen.queryByText("Instalar o app")).toBeNull();
});

it("o guia do suporte manda o iPhone para a App Store", () => {
  const r = abrirFichas(["instalar-app"], "owner");
  const ficha = r.ok ? r.data[0]! : null;
  expect(ficha!.passos[0]).toBe("No iPhone, baixe o Bubbly na App Store, pelo botão Baixar na App Store que aparece na tela de entrada.");
  expect(ficha!.passos).toHaveLength(2);
  expect(ficha!.resumo).toBe("iPhone pela App Store; Android pelo Google Play.");
  expect(JSON.stringify(GUIA)).not.toMatch(/Tela de Início|tela de início|tela inicial do celular \(iPhone\)/);
});
