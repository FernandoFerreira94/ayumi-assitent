import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pacote = {
  id: "p1",
  name: "4 cortes",
  serviceIds: ["corte"],
  sessionsTotal: 4,
  priceCents: 18000,
  expiresOn: null,
  left: 4,
  professionalIds: ["bia"],
  professionalNames: ["Bia"],
};
const promo = {
  id: "promo1",
  name: "Dia da Ana",
  discount: { kind: "pct", value: 20 },
  serviceIds: ["corte"],
  label: "20%",
  left: null,
  maxClients: null,
  professionalIds: ["ana"],
};
const world = vi.hoisted(() => ({ packages: [] as unknown[], promos: [] as unknown[], slots: ["10:00"], sells: true }));

vi.mock("@/features/wallet/actions", () => ({
  loadClientPackages: vi.fn(async () => ({
    ok: true,
    data: { packages: world.packages, boughtTemplateIds: [], pendingServiceIds: [], creditCents: 0, optedOut: false },
  })),
  loadPackageTemplates: vi.fn(async () =>
    world.sells ? { ok: true, data: { templates: [], validDays: 90 } } : { ok: false, code: "FORBIDDEN" },
  ),
  loadRunningPromotions: vi.fn(async () => ({ ok: true, data: world.promos })),
}));
vi.mock("@/features/clients/birthday-actions", () => ({ loadBirthdayGift: vi.fn(async () => ({ ok: true, data: null })) }));
vi.mock("@/features/appointments/actions", () => ({
  bookingExtras: vi.fn(async () => ({ ok: false })),
  bookingSlots: vi.fn(async () => ({ ok: true, data: { slots: world.slots, closed: false } })),
  bookingConflict: vi.fn(async () => ({ ok: true, data: null })),
  bookingProfessionalHint: vi.fn(async () => ({ ok: false })),
}));

import { BookingSteps } from "@/features/appointments/BookingSteps";

const AVISO = "Este pacote vale só com a Bia. Com a Ana o serviço é cobrado normal e a sessão fica guardada.";

function booking(professionalId: string) {
  return render(
    <BookingSteps
      formDomId="f"
      clients={[{ id: "c1", label: "Maria" }]}
      services={[{ id: "corte", label: "Corte", priceCents: 5000, durationMin: 30 }]}
      date="2031-05-05"
      time="10:00"
      clientId="c1"
      serviceIds={["corte"]}
      depositPct={30}
      professionals={[
        { id: "ana", label: "Ana", color: "lav" },
        { id: "bia", label: "Bia", color: "rosa" },
      ]}
      professionalId={professionalId}
      working={false}
      fieldErr={null}
      onSubmit={() => {}}
    />,
  );
}

const chosenPro = (container: HTMLElement) =>
  container.querySelector<HTMLInputElement>('input[name="professionalId"]')!.value;

describe("agendar: pacote só com outra profissional", () => {
  beforeEach(() => {
    world.packages = [pacote];
    world.promos = [];
    world.slots = ["10:00"];
    world.sells = true;
    window.matchMedia ??= (q: string) =>
      ({
        matches: false,
        media: q,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
      }) as unknown as MediaQueryList;
    Element.prototype.scrollTo ??= () => {};
  });

  it("explica o porquê, não oferece usar a sessão e troca a profissional no botão", async () => {
    const { container } = booking("ana");
    expect(await screen.findByText(AVISO)).toBeInTheDocument();
    expect(screen.getByText("Só com Bia")).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Usar sessão do pacote" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Trocar para a Bia" }));
    expect(chosenPro(container)).toBe("bia");
    expect(await screen.findByRole("switch", { name: "Usar sessão do pacote" })).toBeInTheDocument();
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it("horário ocupado com a outra: volta ao Quando com ela já marcada", async () => {
    world.slots = ["15:00"];
    const { container } = booking("ana");
    await userEvent.click(await screen.findByRole("button", { name: "Trocar para a Bia" }));
    expect(await screen.findByRole("button", { name: "Trocar profissional: Bia" })).toBeInTheDocument();
    expect(chosenPro(container)).toBe("bia");
  });

  it("sem poder vender pacote (lista recusada) não oferece um no Conferir", async () => {
    world.packages = [];
    world.sells = false;
    booking("ana");
    await screen.findByRole("button", { name: "Confirmar agendamento" });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("button", { name: "Oferecer pacote" })).toBeNull();
  });

  it("promoção de outra profissional não aparece", async () => {
    world.packages = [];
    world.promos = [promo];
    booking("bia");
    await screen.findByRole("button", { name: "Confirmar agendamento" });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("group", { name: "Promoção" })).toBeNull();
  });

  it("promoção da profissional escolhida aparece", async () => {
    world.packages = [];
    world.promos = [promo];
    booking("ana");
    expect(await screen.findByRole("group", { name: "Promoção" })).toBeInTheDocument();
  });
});
