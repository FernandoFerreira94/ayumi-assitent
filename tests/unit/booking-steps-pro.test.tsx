import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/feedback/toast", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));
vi.mock("@/features/wallet/actions", () => ({
  loadPackageTemplates: () => Promise.resolve({ ok: true, data: { templates: [], validDays: 90 } }),
  loadClientPackages: () =>
    Promise.resolve({ ok: true, data: { packages: [], boughtTemplateIds: [], pendingServiceIds: [], creditCents: 0, optedOut: false } }),
  loadRunningPromotions: () => Promise.resolve({ ok: true, data: [] }),
  sellPackageAction: vi.fn(),
  packageLinkShortcutsAction: vi.fn(),
  resendPackageLinkAction: vi.fn(),
  createPackageTemplateAction: vi.fn(),
  updatePackageTemplateAction: vi.fn(),
}));
const slotsFor = vi.fn(() => Promise.resolve({ ok: true, data: { slots: ["10:00"], reserved: [], closed: false } }));
const hint = vi.fn(() =>
  Promise.resolve({ ok: true, data: { suggestedId: "p2", nextFree: { p1: "14:30", p2: null } } }),
);
vi.mock("@/features/appointments/actions", () => ({
  bookingExtras: () =>
    Promise.resolve({ ok: true, data: { recentClientIds: [], linkEnabled: false, message: { sends: false } } }),
  bookingConflict: () => Promise.resolve({ ok: true, data: null }),
  bookingSlots: (...a: unknown[]) => slotsFor(...(a as [])),
  bookingProfessionalHint: (...a: unknown[]) => hint(...(a as [])),
}));
vi.mock("@/features/clients/birthday-actions", () => ({
  loadBirthdayGift: () => Promise.resolve({ ok: true, data: null }),
}));
vi.mock("@/features/payments/actions", () => ({ payoutAction: () => Promise.resolve({ kind: "none" }) }));

import { BookingSteps, type BookingStepsProps } from "@/features/appointments/BookingSteps";
import { addDays, todayStr } from "@/lib/dates";

Element.prototype.scrollTo ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

const professionals = [
  { id: "p1", label: "Ana", color: "lav" as const },
  { id: "p2", label: "Bia", color: "rosa" as const },
];

function open(over: Partial<BookingStepsProps> = {}) {
  render(
    <BookingSteps
      formDomId="f"
      clients={[{ id: "c1", label: "Carla", hint: "", noPhone: true }] as never}
      services={[
        { id: "escova", label: "Escova", priceCents: 8000, durationMin: 60 },
        { id: "unha", label: "Unha", priceCents: 5000, durationMin: 60 },
      ]}
      date="2099-12-11"
      clientId="c1"
      depositPct={30}
      working={false}
      fieldErr={null}
      onSubmit={vi.fn()}
      professionals={professionals}
      professionalId="p1"
      {...over}
    />,
  );
}
const dots = () => [...screen.getByRole("list", { name: /Passo/ }).querySelectorAll("li")].map((li) => li.textContent);

describe("agendar com o passo Quem vai atender?", () => {
  beforeEach(() => vi.clearAllMocks());

  it("com 2+ profissionais são 5 passos e a sugerida vem marcada com 'Atende ela'", async () => {
    open();
    expect(dots()).toEqual(["Cliente", "Profissional", "Serviço", "Quando", "Conferir"]);
    expect(screen.getByRole("heading", { name: "Quem vai atender?" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Bia.*Atende ela/, pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ana.*14:30/ })).toHaveAttribute("aria-pressed", "false");
    expect(hint).toHaveBeenCalledWith("c1");
  });

  it("escolher leva ao serviço; no Quando? sai o seletor e fica a pílula dela", async () => {
    open({ serviceIds: ["escova"] });
    fireEvent.click(await screen.findByRole("button", { name: /Ana/ }));
    expect(screen.getByRole("heading", { name: "Quando?" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Quem atende" })).toBeNull();
    expect(screen.getByRole("button", { name: "Trocar profissional: Ana" })).toBeInTheDocument();
    expect(slotsFor).toHaveBeenLastCalledWith("2099-12-11", ["escova"], null, "p1");
  });

  it("vindo da coluna (profissional + horário) o passo é pulado", () => {
    open({ time: "10:00", professionalId: "p2" });
    expect(screen.getByRole("heading", { name: "Qual serviço?" })).toBeInTheDocument();
  });

  it("com uma profissional só o passo não existe", () => {
    open({ professionals: [professionals[0]!] });
    expect(dots()).toEqual(["Cliente", "Serviço", "Quando", "Conferir"]);
    expect(screen.getByRole("heading", { name: "Qual serviço?" })).toBeInTheDocument();
    expect(hint).not.toHaveBeenCalled();
  });
});

describe("serviços de quem vai atender", () => {
  beforeEach(() => vi.clearAllMocks());
  const servicesByPro = {
    p1: [{ id: "escova", label: "Escova", priceCents: 9900, durationMin: 45 }],
    p2: [{ id: "unha", label: "Unha", priceCents: 5000, durationMin: 60 }],
  };

  it("mostra só o que ela faz, com o preço dela", () => {
    open({ time: "10:00", professionalId: "p1", servicesByPro });
    expect(screen.getByRole("button", { name: /Escova.*99,00/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Unha/ })).toBeNull();
  });

  it("escolher outra profissional tira o serviço que ela não faz e volta a perguntar", async () => {
    open({ serviceIds: ["escova"], servicesByPro });
    fireEvent.click(await screen.findByRole("button", { name: /Bia/ }));
    expect(screen.getByRole("heading", { name: "Qual serviço?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Unha/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("sem nenhum serviço ligado a ela, explica", () => {
    open({ time: "10:00", professionalId: "p1", servicesByPro: { p1: [], p2: [] } });
    expect(screen.getByText(/Nenhum serviço ligado/)).toBeInTheDocument();
  });
});

describe("Quando? sem vaga hoje", () => {
  beforeEach(() => vi.clearAllMocks());
  const semVaga = () => slotsFor.mockResolvedValue({ ok: true, data: { slots: [], reserved: [], closed: true } });
  const props = { date: todayStr(), professionals: [], professionalId: undefined, serviceIds: ["escova"] };
  const dias = () => new Set((slotsFor.mock.calls as unknown as string[][]).map((c) => c[0]));

  it("dia padrão: procura o próximo dia com vaga", async () => {
    semVaga();
    open(props);
    await waitFor(() => expect(dias()).toContain(addDays(todayStr(), 1)));
  });

  it("dia que a pessoa está olhando (Calendário): fica nele, para o encaixe", async () => {
    semVaga();
    open({ ...props, keepDay: true });
    expect(await screen.findByRole("button", { name: /Outro horário|Escolher horário/ })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 100));
    expect([...dias()]).toEqual([todayStr()]);
  });
});
