import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/appointments/AppointmentCard", () => ({ AppointmentCard: () => null }));

import { DepositAgenda, type AgendaItem } from "@/features/appointments/DepositAgenda";
import { paymentView } from "@/features/appointments/payment";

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

beforeEach(() => {
  window.matchMedia ??= (q: string) =>
    ({
      matches: false,
      media: q,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }) as unknown as MediaQueryList;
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
