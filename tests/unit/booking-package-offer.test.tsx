import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadTemplates = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/feedback/toast", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));
vi.mock("@/features/wallet/actions", () => ({
  loadPackageTemplates: (...a: unknown[]) => loadTemplates(...a),
  sellPackageAction: vi.fn(),
  packageLinkShortcutsAction: vi.fn(),
  resendPackageLinkAction: vi.fn(),
  createPackageTemplateAction: vi.fn(),
  updatePackageTemplateAction: vi.fn(),
  loadClientPackages: vi.fn(),
  loadRunningPromotions: vi.fn(),
}));
vi.mock("@/features/appointments/actions", () => ({}));
vi.mock("@/features/clients/birthday-actions", () => ({ loadBirthdayGift: vi.fn() }));

import { ServiceStep } from "@/features/appointments/BookingSteps";
import type { PackageOnHand } from "@/features/wallet/session-use";
import type { TemplateView } from "@/features/wallet/views";

window.matchMedia ??= ((q: string) =>
  ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

const services = [
  { id: "escova", label: "Escova", priceCents: 8000, durationMin: 60 },
  { id: "unha", label: "Unha", priceCents: 5000, durationMin: 60 },
];
const template = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Escova 4x",
  status: "running",
  serviceIds: ["escova"],
  pricedCents: 24000,
  sessionsTotal: 4,
  saveCents: 8000,
  fullCents: 32000,
  offPct: 25,
  left: null,
  promo: "",
  preview: "",
  services: [],
} as unknown as TemplateView;
const active: PackageOnHand = {
  id: "p1",
  name: "Escova 6x",
  serviceIds: ["escova"],
  sessionsTotal: 6,
  priceCents: 36000,
  expiresOn: null,
  left: 5,
};

function step(
  over: {
    offerTo?: { id: string; name: string } | null;
    packages?: PackageOnHand[];
    offers?: TemplateView[];
    pendingServiceIds?: string[];
  } = {},
) {
  render(
    <ServiceStep
      headRef={{ current: null }}
      services={services}
      packages={over.packages ?? []}
      promos={[]}
      offers={over.offers ?? [template]}
      pendingServiceIds={over.pendingServiceIds ?? []}
      offerTo={over.offerTo === undefined ? { id: "c1", name: "Ana Souza" } : over.offerTo}
      phone="(11) 99999-0000"
      linkEnabled={false}
      onSold={vi.fn()}
      value={[]}
      onChange={vi.fn()}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  loadTemplates.mockResolvedValue({ ok: true, data: { templates: [template] } });
});

describe("selo Pacote à venda no passo Qual serviço?", () => {
  it("sem cliente escolhida não mostra o selo", () => {
    step({ offerTo: null });
    expect(screen.queryByText(/Pacote à venda/)).not.toBeInTheDocument();
  });

  it("com cliente e pacote valendo que cobre o serviço, o cartão traz o selo", () => {
    step();
    expect(screen.getAllByText(/Pacote à venda/)).toHaveLength(1);
    expect(screen.getByText(/Pacote à venda · Escova 4x · 4 sessões · R\$\s*240,00/)).toBeInTheDocument();
  });

  it("cliente com pacote ativo do serviço vê Pacote ativo e não o selo", () => {
    step({ packages: [active] });
    expect(screen.getByText(/Pacote ativo · Escova 6x/)).toBeInTheDocument();
    expect(screen.queryByText(/Pacote à venda/)).not.toBeInTheDocument();
  });

  it("venda pendente aberta do mesmo serviço (sem sessão sobrando) não recebe o selo de novo", () => {
    step({ pendingServiceIds: ["escova"] });
    expect(screen.queryByText(/Pacote à venda/)).not.toBeInTheDocument();
  });

  it("sem pacotes à venda (já comprado o 1 por cliente, filtrado antes) não mostra o selo", () => {
    step({ offers: [] });
    expect(screen.queryByText(/Pacote à venda/)).not.toBeInTheDocument();
  });

  it("tocar no selo abre a folha com o pacote marcado", async () => {
    step();
    fireEvent.click(screen.getByRole("button", { name: /Pacote à venda/ }));
    const radio = await screen.findByRole("radio", { name: /Escova 4x/ });
    await waitFor(() => expect(radio).toHaveAttribute("aria-checked", "true"));
  });

  it("reabrir o selo volta ao pacote do selo e à forma padrão", async () => {
    const other = { ...template, id: "22222222-2222-4222-8222-222222222222", name: "Outro pacote" };
    loadTemplates.mockResolvedValue({ ok: true, data: { templates: [other, template] } });
    step();
    fireEvent.click(screen.getByRole("button", { name: /Pacote à venda/ }));
    fireEvent.click(await screen.findByRole("radio", { name: /Outro pacote/ }));
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: /Outro pacote/ })).toHaveAttribute("aria-checked", "true"),
    );
    fireEvent.keyDown(document.body, { key: "Escape" });
    // o fechamento zera a escolha (a folha pode levar uns instantes para sair da tela)
    const radio = await screen.findByRole("radio", { name: /Escova 4x/ });
    await waitFor(() => expect(radio).toHaveAttribute("aria-checked", "true"));
  });
});
