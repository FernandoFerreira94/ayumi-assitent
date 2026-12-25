import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_HOURS } from "@/features/hours/slots";
import type { TeamMember } from "@/features/team/TeamList";

const actions = vi.hoisted(() => ({
  saveTerms: vi.fn(async () => ({ ok: true as const, data: undefined })),
  setMemberRole: vi.fn(async () => ({ ok: true as const, data: undefined })),
  renameProfessional: vi.fn(async () => ({ ok: true as const, data: undefined })),
  removeProfessional: vi.fn(),
  reactivateProfessional: vi.fn(),
  cancelInvite: vi.fn(),
  inviteMember: vi.fn(),
  savePayout: vi.fn(async () => ({ ok: true as const, data: undefined })),
  setProfessionalPeriod: vi.fn(async () => ({ ok: true as const, data: undefined })),
}));
vi.mock("@/features/team/actions", () => actions);
vi.mock("@/features/hours/actions", () => ({ saveWorkingHours: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const { setGlass } = await import("@/features/glass/useGlass");
const { ProfessionalSheet } = await import("@/features/team/ProfessionalSheet");

const bia: TeamMember = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Bia",
  color: "rosa",
  active: true,
  access: "login",
  role: "professional",
  userId: "u-bia",
  invitedUntil: null,
  inviteId: null,
  hours: DEFAULT_HOURS,
  payroll: { own: null, salon: "monthly" },
  terms: {
    bond: "partner",
    commissionPct: null,
    salaryCents: null,
    salonPct: 30,
    rentCents: null,
    rentPeriod: null,
    payoutTo: "salon",
    canOwnOffers: null,
  },
  month: {
    services: 74,
    receivedCents: 712000,
    professionalCents: 498400,
    salonCents: 213600,
    rentCents: 0,
    salaryCents: null,
    workedDays: 18,
    direction: "pay_professional",
    balanceCents: 498400,
  },
};

function sheet(over: Partial<Parameters<typeof ProfessionalSheet>[0]> = {}) {
  return render(
    <ProfessionalSheet
      pro={bia}
      viewer="owner"
      commissionEnabled
      monthLabel="novembro"
      others={[]}
      onDone={() => {}}
      onChanged={() => {}}
      {...over}
    />,
  );
}

/** Folha da profissional (prancha telas 2, 3 e 4): a dona vê papel, vínculo e o mês; a gerente, só nome, cor e horários. */
describe("ProfessionalSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.matchMedia ??= (q: string) =>
      ({
        matches: false,
        media: q,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
      }) as unknown as MediaQueryList;
  });

  it("dona: Papel, Como trabalha, Cliente paga em e Este mês, com o valor grande", () => {
    sheet();
    expect(screen.getByRole("radiogroup", { name: "Papel" })).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Como trabalha" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Cliente paga em" })).toHaveTextContent("Conta do salão");
    const mes = screen.getByRole("region", { name: "Este mês (novembro)" });
    expect(within(mes).getByText("A pagar a Bia")).toBeInTheDocument();
    expect(within(mes).getByText(/4\.984,00/)).toBeInTheDocument();
    expect(within(mes).getByText("Parte do estabelecimento (30%)")).toBeInTheDocument();
    expect(within(mes).getByText("74")).toBeInTheDocument();
  });

  it("gerente: só nome, cor e horários, sem Papel, Vínculo nem valores", () => {
    const { container } = sheet({ viewer: "admin", pro: { ...bia, terms: null, month: null, userId: null } });
    expect(screen.getByLabelText("Nome")).toHaveValue("Bia");
    expect(screen.getByRole("group", { name: "Cor" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Horários" })).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "Papel" })).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Como trabalha" })).toBeNull();
    expect(screen.queryByText(/Este mês/)).toBeNull();
    expect(container.textContent).not.toMatch(/R\$/);
  });

  it("cada vínculo mostra os próprios campos", () => {
    sheet();
    expect(screen.getByLabelText("Parte do estabelecimento")).toHaveValue("30");
    expect(screen.getByText("Bia fica com 70% do valor recebido de cada atendimento.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: /Aluguel do espaço/ }));
    expect(screen.queryByLabelText("Parte do estabelecimento")).toBeNull();
    expect(screen.getByLabelText("Valor do aluguel")).toBeInTheDocument();
    expect(screen.getByLabelText("Período")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: /Funcionária/ }));
    expect(screen.getByLabelText("Salário")).toBeInTheDocument();
    expect(screen.getByLabelText("Comissão")).toBeInTheDocument();
  });

  it("valor do aluguel com máscara de dinheiro", () => {
    sheet();
    fireEvent.click(screen.getByRole("radio", { name: /Aluguel do espaço/ }));
    const v = screen.getByLabelText("Valor do aluguel");
    fireEvent.change(v, { target: { value: "80000" } });
    expect(v).toHaveValue("800,00");
  });

  it("funcionária: o cliente paga na conta do salão", () => {
    sheet({ pro: { ...bia, terms: { ...bia.terms!, bond: "employee", salonPct: null }, payout: { method: "pix", details: "bia@pix.com" } } });
    const paga = screen.getByRole("region", { name: "Cliente paga em" });
    expect(paga).toHaveTextContent("Conta do salão");
    expect(paga).not.toHaveTextContent("Pix da Bia");
    expect(screen.queryByText(/é só dela/)).toBeNull();
  });

  const rent = { ...bia.terms!, bond: "rent" as const, salonPct: null, rentCents: 15000, rentPeriod: "week" as const };

  it("aluguel com chave: Pix da Bia, aviso de privacidade e sem o recebido no mês", () => {
    sheet({
      pro: { ...bia, terms: rent, payout: { method: "pix", details: "bia@pix.com" }, month: { ...bia.month!, rentCents: 60000, balanceCents: -60000, direction: "receive_from_professional" } },
    });
    expect(screen.getByRole("region", { name: "Cliente paga em" })).toHaveTextContent("Pix da Bia");
    expect(screen.getByRole("radio", { name: /Aluguel do espaço/ })).toHaveAccessibleName(/R\$\s150 por semana/);
    expect(screen.getByText("O que Bia recebe dos clientes é só dela. Você vê a agenda e o aluguel.")).toBeInTheDocument();
    const mes = screen.getByRole("region", { name: "Este mês (novembro)" });
    expect(within(mes).queryByText("Recebido")).toBeNull();
    expect(mes.textContent).not.toMatch(/7\.120/);
  });

  it("aluguel sem chave: cai no salão até ela cadastrar", () => {
    sheet({ pro: { ...bia, terms: rent, payout: null } });
    expect(screen.getByRole("region", { name: "Cliente paga em" })).toHaveTextContent("Conta do salão, até Bia cadastrar o Pix");
  });

  it("Pagar a cada: mostra o padrão do salão e grava o escolhido; voltar ao padrão grava null", async () => {
    const { unmount } = sheet();
    const grupo = screen.getByRole("radiogroup", { name: "Pagar a cada" });
    expect(within(grupo).getByRole("radio", { name: "Mês" })).toBeChecked();
    expect(screen.getByText("Padrão do salão: mensal")).toBeInTheDocument();
    fireEvent.click(within(grupo).getByRole("radio", { name: "Quinzena" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(actions.setProfessionalPeriod).toHaveBeenCalledWith(bia.id, "semimonthly"));
    expect(actions.saveTerms).not.toHaveBeenCalled();
    unmount();

    sheet({ pro: { ...bia, payroll: { own: "weekly", salon: "monthly" } } });
    fireEvent.click(screen.getByRole("radio", { name: "Mês" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(actions.setProfessionalPeriod).toHaveBeenLastCalledWith(bia.id, null));
  });

  it("sem fechamento da equipe (payroll null): sem Pagar a cada", () => {
    sheet({ pro: { ...bia, payroll: null } });
    expect(screen.queryByRole("radiogroup", { name: "Pagar a cada" })).toBeNull();
  });

  it("comissão desligada: Este mês vira o convite para ligar em Recursos, sem valores", () => {
    sheet({ commissionEnabled: false, pro: { ...bia, month: null } });
    const mes = screen.getByRole("region", { name: "Este mês (novembro)" });
    expect(within(mes).getByRole("link", { name: /Recursos/ })).toHaveAttribute("href", "/recursos");
    expect(mes.textContent).not.toMatch(/R\$/);
  });

  it("trocar o vínculo avisa que o mês todo é recalculado e salva pelo vínculo novo", async () => {
    sheet();
    expect(screen.queryByText(/recalcula o mês inteiro/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Parte do estabelecimento"), { target: { value: "40" } });
    expect(screen.getByRole("note")).toHaveTextContent("Trocar o vínculo recalcula o mês inteiro com o novo vínculo.");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(actions.saveTerms).toHaveBeenCalled());
    expect(actions.saveTerms).toHaveBeenCalledWith(
      bia.id,
      expect.objectContaining({ bond: "partner", salonPct: 40, payoutTo: "salon" }),
    );
    expect(actions.setMemberRole).not.toHaveBeenCalled();
  });

  it("período do aluguel: seletor do aparelho sem a chave, lista curta em vidro", async () => {
    const pro = { ...bia, terms: { ...bia.terms!, bond: "rent" as const, salonPct: null, rentCents: 15000, rentPeriod: "week" as const } };
    const { unmount } = sheet({ pro });
    expect(screen.getByRole("combobox", { name: "Período" })).toHaveValue("week");
    unmount();
    setGlass(true);
    sheet({ pro });
    expect(screen.queryByRole("combobox", { name: "Período" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Período:/ }));
    fireEvent.click(screen.getByRole("option", { name: /mês/ }));
    expect(screen.getByRole("button", { name: /^Período: .*mês/ })).toBeInTheDocument();
    act(() => setGlass(false));
  });

  it("trocar o papel para gerente chama setMemberRole com o login dela", async () => {
    sheet();
    fireEvent.click(screen.getByRole("radio", { name: /Gerente/ }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(actions.setMemberRole).toHaveBeenCalledWith("u-bia", "admin", bia.id));
    expect(actions.saveTerms).not.toHaveBeenCalled();
  });

  it("Planos: a chave nasce ligada para parceria, segue o vínculo e é salva quando a dona desliga", async () => {
    sheet();
    const chave = screen.getByRole("switch", { name: "Pode criar os próprios pacotes e promoções" });
    expect(chave).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: /Funcionária/ }));
    expect(chave).not.toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: /Parceira/ }));
    fireEvent.click(chave);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(actions.saveTerms).toHaveBeenCalledWith(bia.id, expect.objectContaining({ canOwnOffers: false })),
    );
  });

  it("a folha da própria dona não tem Papel nem Vínculo", () => {
    sheet({ pro: { ...bia, role: "owner", access: "owner", terms: null, month: null } });
    expect(screen.queryByRole("radiogroup", { name: "Papel" })).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Como trabalha" })).toBeNull();
  });

  it("aberta pelo Editar do perfil: a seção pedida recebe o foco", () => {
    sheet({ focus: "terms" });
    const vinculo = screen.getByRole("radiogroup", { name: "Como trabalha" });
    expect(vinculo).toContainElement(document.activeElement as HTMLElement);
    expect(screen.getByRole("radio", { name: /Parceira/ })).toHaveFocus();
  });

  it("aberta em Horários, o expediente já vem em edição", () => {
    sheet({ focus: "hours" });
    const hours = screen.getByRole("region", { name: "Horários" });
    expect(within(hours).queryByRole("button", { name: /Editar/ })).toBeNull();
    expect(hours).toContainElement(document.activeElement as HTMLElement);
  });
});
