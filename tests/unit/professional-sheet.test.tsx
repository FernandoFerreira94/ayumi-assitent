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
      focus="terms"
      {...over}
    />,
  );
}

/* "Editar Como recebe" pode abrir antes de a tela receber o vínculo recém-salvo: a folha não pode gravar o antigo por cima. */
describe("ProfessionalSheet: cada assunto grava só o seu", () => {
  it("salvar Como recebe não regrava o vínculo que chegou depois de a folha abrir", async () => {
    vi.clearAllMocks();
    const props = { viewer: "owner", commissionEnabled: true, monthLabel: "novembro", others: [] as TeamMember[], onDone: () => {}, onChanged: () => {}, focus: "payout" } as const;
    const velha: TeamMember = { ...bia, terms: { ...bia.terms!, bond: "employee", salonPct: null }, payout: { method: "cash", details: null } };
    const tela = render(<ProfessionalSheet {...props} pro={velha} />);
    tela.rerender(<ProfessionalSheet {...props} pro={{ ...velha, terms: bia.terms }} />);
    fireEvent.click(screen.getByRole("radio", { name: "Pix" }));
    fireEvent.change(screen.getByLabelText("Chave Pix"), { target: { value: "bia@e2e.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(actions.savePayout).toHaveBeenCalled());
    expect(actions.saveTerms).not.toHaveBeenCalled();
  });
});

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

  it("dona: cada assunto traz o seu: Papel, Vínculo com o mês grande e Cliente paga em", () => {
    const papel = sheet({ focus: "role" });
    expect(screen.getByRole("radiogroup", { name: "Papel" })).toBeInTheDocument();
    papel.unmount();
    const paga = sheet({ focus: "payout" });
    expect(screen.getByRole("region", { name: "Cliente paga em" })).toHaveTextContent("Conta do salão");
    paga.unmount();
    sheet();
    expect(screen.getByRole("radiogroup", { name: "Como trabalha" })).toBeInTheDocument();
    const mes = screen.getByRole("region", { name: "Este mês (novembro)" });
    expect(within(mes).getByText("A pagar a Bia")).toBeInTheDocument();
    expect(within(mes).getByText(/4\.984,00/)).toBeInTheDocument();
    expect(within(mes).getByText("Parte do estabelecimento (30%)")).toBeInTheDocument();
    expect(within(mes).getByText("74")).toBeInTheDocument();
  });

  it("gerente: só nome, cor e horários, sem Papel, Vínculo nem valores", () => {
    const { container } = sheet({ focus: "name", viewer: "admin", pro: { ...bia, terms: null, month: null, userId: null } });
    expect(screen.getByLabelText("Nome")).toHaveValue("Bia");
    expect(screen.getByRole("group", { name: "Cor" })).toBeInTheDocument();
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
    sheet({ focus: "payout", pro: { ...bia, terms: { ...bia.terms!, bond: "employee", salonPct: null }, payout: { method: "pix", details: "bia@pix.com" } } });
    const paga = screen.getByRole("region", { name: "Cliente paga em" });
    expect(paga).toHaveTextContent("Conta do salão");
    expect(paga).not.toHaveTextContent("Pix da Bia");
    expect(screen.queryByText(/é só dela/)).toBeNull();
  });

  const rent = { ...bia.terms!, bond: "rent" as const, salonPct: null, rentCents: 15000, rentPeriod: "week" as const };

  it("aluguel com chave: Pix da Bia, aviso de privacidade e sem o recebido no mês", () => {
    const over = {
      pro: { ...bia, terms: rent, payout: { method: "pix" as const, details: "bia@pix.com" }, month: { ...bia.month!, rentCents: 60000, balanceCents: -60000, direction: "receive_from_professional" as const } },
    };
    const paga = sheet({ ...over, focus: "payout" });
    expect(screen.getByRole("region", { name: "Cliente paga em" })).toHaveTextContent("Pix da Bia");
    paga.unmount();
    sheet(over);
    expect(screen.getByRole("radio", { name: /Aluguel do espaço/ })).toHaveAccessibleName(/R\$\s150 por semana/);
    expect(screen.getByText("O que Bia recebe dos clientes é só dela. Você vê a agenda e o aluguel.")).toBeInTheDocument();
    const mes = screen.getByRole("region", { name: "Este mês (novembro)" });
    expect(within(mes).queryByText("Recebido")).toBeNull();
    expect(mes.textContent).not.toMatch(/7\.120/);
  });

  it("aluguel sem chave: cai no salão até ela cadastrar", () => {
    sheet({ focus: "payout", pro: { ...bia, terms: rent, payout: null } });
    expect(screen.getByRole("region", { name: "Cliente paga em" })).toHaveTextContent("Conta do salão, até Bia cadastrar o Pix");
  });

  it("Pagar a cada: mostra o padrão do salão e grava o escolhido; voltar ao padrão grava null", async () => {
    const { unmount } = sheet({ focus: "payout" });
    const grupo = screen.getByRole("radiogroup", { name: "Pagar a cada" });
    expect(within(grupo).getByRole("radio", { name: "Mês" })).toBeChecked();
    expect(screen.getByText("Padrão do salão: mensal")).toBeInTheDocument();
    fireEvent.click(within(grupo).getByRole("radio", { name: "Quinzena" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(actions.setProfessionalPeriod).toHaveBeenCalledWith(bia.id, "semimonthly"));
    expect(actions.saveTerms).not.toHaveBeenCalled();
    unmount();

    sheet({ focus: "payout", pro: { ...bia, payroll: { own: "weekly", salon: "monthly" } } });
    fireEvent.click(screen.getByRole("radio", { name: "Mês" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(actions.setProfessionalPeriod).toHaveBeenLastCalledWith(bia.id, null));
  });

  it("sem fechamento da equipe (payroll null): sem Pagar a cada", () => {
    sheet({ focus: "payout", pro: { ...bia, payroll: null } });
    expect(screen.queryByRole("radiogroup", { name: "Pagar a cada" })).toBeNull();
  });

  it("comissão desligada: Este mês vira o convite para ligar nas Regras da equipe, sem valores", () => {
    sheet({ commissionEnabled: false, pro: { ...bia, month: null } });
    const mes = screen.getByRole("region", { name: "Este mês (novembro)" });
    expect(within(mes).getByRole("link", { name: /Regras da equipe/ })).toHaveAttribute("href", "/equipe?regras=1");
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
    sheet({ focus: "role" });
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
    sheet({ focus: "role", pro: { ...bia, role: "owner", access: "owner", terms: null, month: null } });
    expect(screen.queryByRole("radiogroup", { name: "Papel" })).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Como trabalha" })).toBeNull();
  });

  it.each([
    ["name", ["Nome"], ["Como trabalha", "Como recebe", "Papel"]],
    ["terms", ["Como trabalha"], ["Papel", "Como recebe"]],
    ["payout", ["Como recebe"], ["Papel", "Como trabalha"]],
  ] as const)("focus %s mostra só o próprio assunto", (focus, sim, nao) => {
    sheet({ focus });
    for (const n of sim)
      expect(screen.queryByRole("radiogroup", { name: n }) ?? screen.queryByLabelText(n)).not.toBeNull();
    for (const n of nao) expect(screen.queryByRole("radiogroup", { name: n })).toBeNull();
    expect(screen.queryByRole("button", { name: /Desativar/ })).toBeNull();
  });

  it("em Horários, o expediente já vem em edição, sem o Salvar da folha", () => {
    sheet({ focus: "hours" });
    const hours = screen.getByRole("region", { name: "Horários" });
    expect(within(hours).queryByRole("button", { name: /Editar/ })).toBeNull();
    expect(screen.queryByLabelText("Nome")).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancelar" })).toBeNull();
  });

  it("active: só Desativar, sem Salvar", () => {
    sheet({ focus: "active" });
    expect(screen.getByRole("button", { name: "Desativar profissional" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull();
    expect(screen.queryByLabelText("Nome")).toBeNull();
  });

  it("sem login: o acesso abre com o convite e sem Salvar", () => {
    sheet({
      focus: "role",
      pro: { ...bia, access: null, userId: null, role: null, invitedUntil: "2026-12-28T12:00:00Z", inviteId: "i1" },
    });
    expect(screen.getByRole("region", { name: "Acesso ao app" })).toHaveTextContent("Convite pendente");
    expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull();
  });

  it("com o vidro, as escolhas continuam sendo radios", () => {
    setGlass(true);
    sheet({ focus: "payout" });
    const pix = screen.getByRole("radio", { name: "Pix" });
    expect(pix).toBeChecked();
    expect(pix.className).toContain("chip-vidro");
    act(() => setGlass(false));
  });

  it("Cancelar não grava", () => {
    const onDone = vi.fn();
    sheet({ focus: "name", onDone });
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Outra" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onDone).toHaveBeenCalled();
    expect(actions.renameProfessional).not.toHaveBeenCalled();
  });

  it("erro do servidor mantém o assunto e o digitado", async () => {
    actions.renameProfessional.mockResolvedValueOnce({ ok: false, code: "NAME_TAKEN" } as never);
    const onDone = vi.fn();
    sheet({ focus: "name", onDone });
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Ana" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByLabelText("Nome")).toHaveValue("Ana");
    expect(onDone).not.toHaveBeenCalled();
  });

});
