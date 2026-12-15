import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_HOURS } from "@/features/hours/slots";
import type { TeamMember } from "@/features/team/TeamList";

vi.mock("@/features/team/actions", () => ({
  addProfessional: vi.fn(),
  cancelInvite: vi.fn(),
  saveTerms: vi.fn(),
  setMemberRole: vi.fn(),
  renameProfessional: vi.fn(),
  removeProfessional: vi.fn(),
  reactivateProfessional: vi.fn(),
  inviteMember: vi.fn(),
}));
vi.mock("@/features/hours/actions", () => ({ saveWorkingHours: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
const openNewAppointment = vi.fn();
vi.mock("@/features/appointments/QuickBook", () => ({ openNewAppointment }));

const { TeamList } = await import("@/features/team/TeamList");

const terms = {
  bond: "employee" as const,
  commissionPct: 20,
  salaryCents: null,
  salonPct: null,
  rentCents: null,
  rentPeriod: null,
  payoutTo: "salon" as const,
  canOwnOffers: null,
};
const month = (received: number, balance: number) => ({
  services: 38,
  receivedCents: received,
  professionalCents: balance,
  salonCents: received - balance,
  rentCents: 0,
  salaryCents: null,
  workedDays: 18,
  direction: "pay_professional" as const,
  balanceCents: balance,
});
const member = (id: string, name: string, over: Partial<TeamMember> = {}): TeamMember => ({
  id,
  name,
  color: "rosa",
  active: true,
  access: "login",
  role: "professional",
  userId: "u-" + id,
  invitedUntil: null,
  inviteId: null,
  hours: DEFAULT_HOURS,
  terms,
  payout: null,
  month: month(294000, 58800),
  overview: {
    professionalId: id,
    now: { kind: "busy", client: "Ana", until: "15h" },
    done: 38,
    donePrev: 34,
    occupancyPct: 71,
    position: 2,
    months: [22, 25, 30, 28, 34, 38],
  },
  ...over,
});
const bia = member("p-bia", "Bia");
const lu = member("p-lu", "Lu", { month: month(10000, 2000) });
const gone = member("p-gi", "Gi", {
  active: false,
  overview: { ...bia.overview!, professionalId: "p-gi", now: { kind: "inactive" }, position: null },
});

type Props = Partial<Parameters<typeof TeamList>[0]>;
const list = (props: Props = {}) =>
  render(
    <TeamList
      team={[bia, lu, gone]}
      adminInvites={[]}
      canInviteAdmin
      commissionEnabled
      monthLabel="dezembro"
      chartLabels={["Jul", "Ago", "Set", "Out", "Nov", "Dez"]}
      teamMonths={[21, 24, 25, 24, 29, 33]}
      {...props}
    />,
  );

/** jsdom não tem matchMedia: cada teste diz se a tela é larga (duas colunas) ou celular. */
const screenIs = (wide: boolean) => {
  window.matchMedia = (q: string) =>
    ({
      matches: wide,
      media: q,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }) as unknown as MediaQueryList;
};

const rows = () => within(screen.getByRole("list", { name: "Equipe" }));
const row = (name: string) => rows().getByRole("button", { name: new RegExp(name) });
const profile = (name: string) => within(screen.getByRole("region", { name: `Perfil de ${name}` }));

describe("Equipe: lista com resumo + perfil", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    screenIs(true);
  });

  it("dona: a linha resume agora, mês e ocupação; o perfil abre no primeiro com a posição", () => {
    list();
    expect(row("Bia")).toHaveTextContent(/R\$\s588/);
    expect(row("Bia")).toHaveTextContent("a pagar · 38 atend.");
    expect(row("Bia")).toHaveTextContent("Atendendo até 15h");
    expect(row("Bia")).not.toHaveTextContent("Ana até");
    expect(row("Bia")).toHaveTextContent("71%");
    const p = profile("Bia");
    expect(p.getByText(/2º em atendimentos/)).toBeInTheDocument();
    expect(p.getByText("Atendendo · Ana até 15h")).toBeInTheDocument();
    expect(p.getByText("A pagar em dezembro")).toBeInTheDocument();
    expect(p.getByText("▲ 12%")).toBeInTheDocument();
    expect(p.getByRole("link", { name: /Ver na Gestão/ })).toHaveAttribute("href", "/gestao");
  });

  it("gerente não vê nenhum valor", () => {
    const noMoney = { terms: null, month: null, userId: null };
    const { container } = list({
      viewer: "admin",
      canInviteAdmin: false,
      team: [
        { ...bia, ...noMoney },
        { ...lu, ...noMoney },
      ],
    });
    expect(container.textContent).not.toMatch(/R\$/);
    expect(row("Bia")).toHaveTextContent("38 atend.");
    expect(profile("Bia").queryByText("Como recebe")).toBeNull();
    expect(profile("Bia").queryByText("Vínculo")).toBeNull();
  });

  it("?p= já seleciona o perfil; clicar em outra linha troca, sem abrir folha", () => {
    list({ openId: "p-lu" });
    expect(profile("Lu").getByText("A pagar em dezembro")).toBeInTheDocument();
    fireEvent.click(row("Bia"));
    expect(screen.getByRole("region", { name: "Perfil de Bia" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Perfil de Lu" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("gráfico: 6 meses na linha cheia contra a média tracejada", () => {
    list();
    const chart = profile("Bia").getByRole("img", { name: /Atendimentos por mês/ });
    expect(chart.querySelectorAll("circle")).toHaveLength(6);
    expect(chart.querySelector("path[stroke-dasharray]")).not.toBeNull();
    expect(chart).toHaveTextContent("Dez");
  });

  it("desativado aparece como Desativado e fora do ranking", () => {
    list({ openId: "p-gi" });
    expect(row("Gi")).toHaveTextContent("Desativado");
    expect(profile("Gi").queryByText(/em atendimentos no mês/)).toBeNull();
  });

  it("Agendar no perfil abre o agendar com o profissional", () => {
    list();
    fireEvent.click(profile("Bia").getByRole("button", { name: "Agendar" }));
    expect(openNewAppointment).toHaveBeenCalledWith({ professionalId: "p-bia" });
  });

  it("Editar abre a folha de edição na seção", async () => {
    list();
    fireEvent.click(profile("Bia").getByRole("button", { name: /Editar Vínculo/ }));
    const sheet = within(await screen.findByRole("dialog"));
    expect(sheet.getByRole("radiogroup", { name: "Como trabalha" })).toContainElement(document.activeElement as HTMLElement);
  });

  it("celular: tocar na linha abre o perfil numa folha; Cancelar na edição volta para ele", async () => {
    screenIs(false);
    list();
    expect(screen.queryByRole("region", { name: "Perfil de Bia" })).toBeNull();
    fireEvent.click(row("Bia"));
    const sheet = within(await screen.findByRole("dialog"));
    fireEvent.click(sheet.getByRole("button", { name: /Editar Nome e cor/ }));
    expect(sheet.getByLabelText("Nome")).toHaveValue("Bia");
    fireEvent.click(sheet.getByRole("button", { name: "Cancelar" }));
    expect(sheet.getByRole("region", { name: "Perfil de Bia" })).toBeInTheDocument();
  });

  it("gerentes: linha sem agenda, convite pendente com Cancelar e o link de convidar", () => {
    list({ managers: [{ name: "Luana", role: "admin" }], adminInvites: [{ id: "i1", expiresAt: "2026-12-20T12:00:00Z" }] });
    expect(rows().getByText("não atende")).toBeInTheDocument();
    expect(rows().getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Convidar gerente" })).toBeInTheDocument();
  });
});
