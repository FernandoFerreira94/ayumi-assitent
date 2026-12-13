import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/appointments/AppointmentCard", () => ({ AppointmentCard: () => null }));

import { DepositAgenda, type AgendaItem } from "@/features/appointments/DepositAgenda";
import { paymentView } from "@/features/appointments/payment";
import { byProfessional } from "@/features/appointments/deposit-list";
import { ProfessionalColumns } from "@/features/appointments/ProfessionalColumns";

function item(id: string, professionalId: string, clientName: string, paidCents = 0): AgendaItem {
  // Data passada: entra em qualquer período, sem depender do relógio
  const startsAt = new Date("2020-01-03T10:00:00-03:00");
  return {
    id,
    startsAt,
    minutes: 60,
    clientId: `c-${id}`,
    clientName,
    clientPhone: "",
    serviceId: "s",
    serviceName: "Unha",
    professionalId,
    priceCents: 10000,
    status: "confirmed",
    payment: paymentView({
      paidAt: null,
      startsAt,
      status: "confirmed",
      paymentMethod: null,
      priceCents: 10000,
      paidCents,
      depositRequestedCents: null,
    }),
  };
}

const pros = [
  { id: "ana", name: "Ana", color: "lav" },
  { id: "bia", name: "Bia", color: "rosa" },
];
const items = [item("1", "ana", "Marina"), item("2", "ana", "Julia"), item("3", "bia", "Sofia", 3000)];

function agenda(props: Partial<Parameters<typeof DepositAgenda>[0]> = {}) {
  return render(
    <DepositAgenda items={items} initialPeriod="semana" initialGroup={null} pros={pros} initialPro={null} {...props} />,
  );
}

const who = () => screen.getByRole("group", { name: "Quem atende" });
const row = (client: string) => screen.getByRole("button", { name: new RegExp(client) });
const card = (label: string) =>
  within(screen.getByRole("group", { name: "Filtrar pelo sinal" })).getByRole("button", { name: new RegExp(label) });

function screenIs(wide: boolean) {
  window.matchMedia = (q: string) =>
    ({
      matches: wide,
      media: q,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }) as unknown as MediaQueryList;
}

beforeEach(() => {
  screenIs(false);
  window.history.replaceState(null, "", "/agendamentos");
  window.localStorage.clear();
});

describe("DepositAgenda: chips por profissional", () => {
  it("mostra Todos e um chip por profissional com a contagem", () => {
    agenda();
    const names = within(who())
      .getAllByRole("button")
      .map((b) => b.textContent?.replace(/^(AN|BI)/, ""));
    expect(names).toEqual(["Todos", "Ana · 2", "Bia · 1"]);
  });

  it("tocar filtra a lista, os cards e a URL; tocar de novo volta a Todos", () => {
    agenda();
    fireEvent.click(within(who()).getByRole("button", { name: "Bia · 1" }));
    expect(screen.queryByText("Marina")).not.toBeInTheDocument();
    expect(screen.getByText("Sofia")).toBeInTheDocument();
    expect(card("Sinal pago")).toHaveTextContent("R$ 30,00");
    expect(card("Sem sinal")).toHaveTextContent("R$ 0,00");
    expect(window.location.search).toContain("quem=bia");

    fireEvent.click(within(who()).getByRole("button", { name: "Bia · 1" }));
    expect(screen.getByText("Marina")).toBeInTheDocument();
    expect(within(who()).getByRole("button", { name: "Todos" })).toHaveAttribute("aria-pressed", "true");
    expect(window.location.search).not.toContain("quem");
  });

  it("começa na profissional da URL", () => {
    agenda({ initialPro: "bia" });
    expect(screen.queryByText("Marina")).not.toBeInTheDocument();
    expect(screen.getByText("Sofia")).toBeInTheDocument();
  });

  it("em Todos cada linha diz quem atende; filtrada, não", () => {
    agenda();
    expect(row("Sofia")).toHaveTextContent("Bia");
    fireEvent.click(within(who()).getByRole("button", { name: "Bia · 1" }));
    expect(row("Sofia")).not.toHaveTextContent("Bia");
  });

  it("de quem saiu da equipe: a linha continua em Todos, sem nome", () => {
    agenda({ items: [...items, item("4", "inativa", "Rita")] });
    expect(row("Rita")).not.toHaveTextContent(/Ana|Bia/);
    expect(within(who()).getAllByRole("button")).toHaveLength(3);
  });

  it("uma profissional só: sem chips e sem nome na linha", () => {
    agenda({ pros: [pros[0]] });
    expect(screen.queryByRole("group", { name: "Quem atende" })).not.toBeInTheDocument();
    expect(row("Marina")).not.toHaveTextContent("Ana");
  });

  it("intervalo fixo (Ver atendimentos): sem chips", () => {
    agenda({ fixedRange: true, initialPro: "bia" });
    expect(screen.queryByRole("group", { name: "Quem atende" })).not.toBeInTheDocument();
    expect(screen.getByText("Marina")).toBeInTheDocument();
  });
});

describe("DepositAgenda: colunas por profissional (tablet e desktop)", () => {
  const team = [...pros, { id: "carla", name: "Carla", color: null }];
  const view = () => screen.getByRole("group", { name: "Visão" });
  const toColumns = () => fireEvent.click(within(view()).getByRole("button", { name: "Por profissional" }));
  const column = (name: string) => screen.getByRole("region", { name });

  beforeEach(() => screenIs(true));

  it("começa em Lista; Por profissional abre uma coluna por pro, some com os chips e grava a escolha", () => {
    agenda({ pros: team });
    expect(within(view()).getByRole("button", { name: "Lista" })).toHaveAttribute("aria-pressed", "true");
    toColumns();
    expect(screen.queryByRole("group", { name: "Quem atende" })).not.toBeInTheDocument();
    for (const name of ["Ana", "Bia", "Carla"])
      expect(screen.getByRole("heading", { name })).toBeInTheDocument();
    expect(column("Ana")).toHaveTextContent("2 atendimentos");
    expect(column("Bia")).toHaveTextContent("1 atendimento");
    expect(column("Carla")).toHaveTextContent("Nenhum no período");
    expect(column("Carla")).toHaveTextContent("Agenda livre");
    expect(column("Carla")).toHaveTextContent("Nada marcado nesse período.");
    expect(window.localStorage.getItem("bubbly.agendamentos.view")).toBe("pros");
  });

  it("topo da coluna: total do período e o que já entrou de sinal", () => {
    agenda({ pros: team });
    toColumns();
    expect(column("Ana")).toHaveTextContent(/R\$\s200(?!\s*de)/);
    expect(column("Bia")).toHaveTextContent(/R\$\s30 de sinal/);
    expect(column("Ana")).not.toHaveTextContent("de sinal");
  });

  it("volta na visão salva no aparelho", () => {
    window.localStorage.setItem("bubbly.agendamentos.view", "pros");
    agenda({ pros: team });
    expect(column("Carla")).toBeInTheDocument();
  });

  it("chip escolhido não esconde as outras colunas, e volta ao voltar para a Lista", () => {
    agenda({ pros: team, initialPro: "bia" });
    toColumns();
    expect(column("Ana")).toHaveTextContent("Marina");
    fireEvent.click(within(view()).getByRole("button", { name: "Lista" }));
    expect(screen.queryByText("Marina")).not.toBeInTheDocument();
  });

  it("cards e busca filtram todas as colunas", () => {
    agenda({ pros: team });
    toColumns();
    fireEvent.click(card("Sinal pago"));
    expect(column("Ana")).toHaveTextContent("Agenda livre");
    expect(column("Bia")).toHaveTextContent("Sofia");
    fireEvent.click(card("Sinal pago"));
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar cliente" }), { target: { value: "julia" } });
    expect(column("Ana")).toHaveTextContent("Julia");
    expect(column("Ana")).not.toHaveTextContent("Marina");
    expect(column("Bia")).toHaveTextContent("Agenda livre");
  });

  it("tocar numa linha abre a folha do atendimento", async () => {
    agenda({ pros: team });
    toColumns();
    fireEvent.click(within(column("Bia")).getByRole("button", { name: /Sofia/ }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Sofia");
  });

  it("no celular não há alternância, mesmo com Por profissional salvo", () => {
    screenIs(false);
    window.localStorage.setItem("bubbly.agendamentos.view", "pros");
    agenda({ pros: team });
    expect(screen.queryByRole("group", { name: "Visão" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Carla" })).not.toBeInTheDocument();
    expect(who()).toBeInTheDocument();
  });

  it("uma profissional só: sem alternância e sem colunas", () => {
    window.localStorage.setItem("bubbly.agendamentos.view", "pros");
    agenda({ pros: [pros[0]] });
    expect(screen.queryByRole("group", { name: "Visão" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Ana" })).not.toBeInTheDocument();
  });

  it("sem dinheiro: colunas sem R$ no topo", () => {
    const { container } = render(
      <ProfessionalColumns columns={byProfessional(items, pros)} now={new Date()} hideMoney renderRow={() => null} />,
    );
    expect(container.textContent).toContain("2 atendimentos");
    expect(container.textContent).not.toMatch(/R\$/);
  });
});
