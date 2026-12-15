import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/components/feedback/toast", () => ({
  notify: { error: vi.fn(), success: vi.fn(), undoable: vi.fn() },
}));
vi.mock("@/features/services/actions", () => ({
  saveService: vi.fn(),
  duplicateService: vi.fn(),
  reorderServices: vi.fn(),
  setServiceActive: vi.fn(),
  transferToSalon: vi.fn(),
  applyServicePrice: vi.fn(),
}));
vi.mock("@/features/consumption/ui/RecipeSection", () => ({ RecipeSection: () => null }));

import type { ProLite, ServiceLink } from "@/features/services/by-professional";
import type { CatalogService } from "@/features/services/catalog";
import { ServicesCatalog } from "@/features/services/ServicesCatalog";

window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

const pro = (id: string, name: string, bond: ProLite["bond"], active = true): ProLite => ({ id, name, color: "lav", bond, active });
const pros = [pro("ana", "Ana", "employee"), pro("bia", "Bia", "partner"), pro("carla", "Carla", "rent")];
const links: ServiceLink[] = [{ serviceId: "sob", professionalId: "bia", priceCents: 5500, durationMin: 45 }];
const service = (id: string, name: string, extra: Partial<CatalogService> = {}): CatalogService => ({
  id,
  name,
  durationMin: 30,
  priceCents: 4000,
  priceFrom: false,
  bufferMin: 0,
  color: "lav",
  notes: null,
  bookable: true,
  showInSlots: true,
  returnDays: null,
  upcoming: 0,
  assignAll: true,
  ownerProfessionalId: null,
  ...extra,
});
const services = [
  service("sob", "Sobrancelha"),
  service("cilios", "Cílios", { assignAll: false }),
  service("mani", "Manicure", { ownerProfessionalId: "carla", priceCents: 4500 }),
];
const team = { pros, links };
const show = (withTeam = true, list = services) =>
  render(<ServicesCatalog services={list} startWithNew={false} team={withTeam ? team : undefined} />);
const nbsp = (s: string) => s.replace(/\s+/g, " ");
const rowOf = (name: string) => screen.getByText(name).closest("li")!;

describe("catálogo com equipe", () => {
  it("salão de uma pessoa continua igual: sem chips nem Quem faz", () => {
    show(false);
    expect(screen.queryByRole("button", { name: "Estabelecimento" })).toBeNull();
    expect(screen.queryByText("Quem faz")).toBeNull();
    expect(screen.queryByText(/aluguel/)).toBeNull();
  });

  it("mostra a faixa de preço e separa o serviço de quem aluga, sem editar", () => {
    show();
    for (const name of ["Todos", "Estabelecimento", "Ana", "Bia", "Carla"])
      expect(screen.getByRole("button", { name, pressed: name === "Todos" })).toBeInTheDocument();
    expect(nbsp(rowOf("Sobrancelha").textContent!)).toContain("R$ 40,00 a R$ 55,00");
    expect(screen.getByText("Da Carla · aluguel")).toBeInTheDocument();
    expect(screen.getByText("ela gerencia")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar Manicure" })).toBeNull();
    expect(screen.getByRole("button", { name: "Editar Sobrancelha" })).toBeInTheDocument();
  });

  it("filtrar pela Bia mostra só o que ela faz, com o preço dela", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Bia" }));
    expect(nbsp(rowOf("Sobrancelha").textContent!)).toContain("R$ 55,00");
    expect(nbsp(rowOf("Sobrancelha").textContent!)).not.toContain("R$ 40,00");
    expect(screen.queryByText("Cílios")).toBeNull();
    expect(screen.queryByText("Manicure")).toBeNull();
  });

  it("serviço de quem deixou o aluguel ganha o botão de passar para o estabelecimento", () => {
    const left = { pros: [...pros.slice(0, 2), pro("carla", "Carla", "employee")], links };
    render(<ServicesCatalog services={services} startWithNew={false} team={left} canTransfer />);
    expect(screen.getByRole("button", { name: "Passar para o estabelecimento" })).toBeInTheDocument();
  });

  it("folha: Escolher mostra a equipe, trava quem aluga e monta o campo assign", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Editar Sobrancelha" }));
    const sheet = await screen.findByRole("dialog");
    const inside = within(sheet);
    fireEvent.click(inside.getByRole("button", { name: "Escolher" }));
    expect(inside.getByRole("checkbox", { name: "Carla" })).toBeDisabled();
    expect(inside.getByText("Aluga o espaço: tem serviços próprios")).toBeInTheDocument();
    fireEvent.click(inside.getByRole("checkbox", { name: "Ana" }));
    fireEvent.click(inside.getByRole("button", { name: "Ajustar Bia" }));
    fireEvent.change(inside.getByLabelText("Preço dela"), { target: { value: "0" } });
    const field = sheet.querySelector<HTMLInputElement>('input[name="assign"]')!;
    expect(JSON.parse(field.value)).toEqual({ all: false, pros: [{ id: "bia", priceCents: 0, durationMin: 45 }] });
  });
});
