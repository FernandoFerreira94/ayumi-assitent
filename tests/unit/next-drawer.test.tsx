// tests/unit/next-drawer.test.tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

// O NextClient tem folhas (conversa, remarcar) com server actions: aqui só importa que ele aparece dentro da gaveta
vi.mock("@/features/dashboard/NextClient", () => ({
  NextClient: ({ next }: { next: { clientName: string } | null }) => (
    <section>
      {next ? `próxima: ${next.clientName}` : "ninguém"}
      <button type="button">Remarcar</button>
    </section>
  ),
}));

import { NextDrawer, type LaterItem } from "@/features/dashboard/NextDrawer";
import type { NextInfo } from "@/features/dashboard/next";

beforeAll(() => {
  // jsdom não tem showModal/close no <dialog>
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

const next = { clientName: "Ana Souza" } as NextInfo;
const later: LaterItem[] = [
  { id: "b", startsAt: new Date("2026-12-04T14:00:00-03:00"), clientName: "Bia Lima", serviceName: "Unhas", serviceColor: "rosa", status: "confirmed" },
  { id: "c", startsAt: new Date("2026-12-04T15:30:00-03:00"), clientName: "Carla Dias", serviceName: "Cílios", serviceColor: null, status: "pending_confirmation" },
];

describe("NextDrawer", () => {
  it("sem ninguém para hoje a lingueta continua e a gaveta avisa que não há agendamento", () => {
    render(<NextDrawer next={null} later={[]} count={0} />);
    const tab = screen.getByRole("button", { name: "Abrir próximos de hoje, nenhum agendamento" });
    expect(tab).not.toHaveTextContent(/\d/);
    expect(screen.getByText("ninguém", { exact: false })).toBeInTheDocument();
  });

  it("mostra Amanhã separado, com aviso quando não há agendamento", () => {
    const { rerender } = render(<NextDrawer next={null} later={[]} tomorrow={[]} count={0} />);
    expect(screen.getByText("Amanhã", { selector: "h3" })).toBeInTheDocument();
    expect(screen.getByText("Nenhum agendamento amanhã.")).toBeInTheDocument();
    rerender(<NextDrawer next={null} later={[]} tomorrow={later} count={0} />);
    expect(screen.getByText("Bia Lima")).toBeInTheDocument();
    expect(screen.queryByText("Nenhum agendamento amanhã.")).toBeNull();
  });

  it("em outro dia traz o dia e o dia seguinte", () => {
    render(<NextDrawer next={null} later={[]} tomorrow={[]} isToday={false} count={0} />);
    expect(screen.getByRole("button", { name: "Abrir próximos do dia, nenhum agendamento" })).toBeInTheDocument();
    expect(screen.getByText("Dia seguinte", { selector: "h3" })).toBeInTheDocument();
  });

  it("lingueta mostra quantos faltam", () => {
    render(<NextDrawer next={next} later={later} count={3} />);
    const tab = screen.getByRole("button", { name: "Abrir próximos de hoje (3)" });
    expect(tab).toHaveTextContent("3");
    expect(tab).toHaveAttribute("aria-haspopup", "dialog");
  });

  it("tocar na lingueta abre a gaveta com a próxima e quem vem depois", () => {
    const { container } = render(<NextDrawer next={next} later={later} count={3} />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir próximos de hoje (3)" }));
    const dialog = container.querySelector("dialog.next-drawer")!;
    expect(dialog).toHaveAttribute("open");
    expect(screen.getByRole("heading", { name: "Próximos de hoje" })).toBeInTheDocument();
    expect(screen.getByText("próxima: Ana Souza")).toBeInTheDocument();
    expect(screen.getByText("Bia Lima")).toBeInTheDocument();
    expect(screen.getByText("Carla Dias")).toBeInTheDocument();
    expect(screen.getByText("Confirmou")).toBeInTheDocument();
    expect(screen.getByText("Sem resposta ainda")).toBeInTheDocument();
  });

  it("Fechar fecha a gaveta", () => {
    const { container } = render(<NextDrawer next={next} later={later} count={3} />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir próximos de hoje (3)" }));
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(container.querySelector("dialog.next-drawer")).not.toHaveAttribute("open");
  });

  it("ação da próxima (Remarcar, Conversa) fecha a gaveta para a folha abrir por cima", () => {
    // A folha (vaul) vai para o body; com a gaveta modal aberta ela ficaria por baixo e sem responder ao toque
    const { container } = render(<NextDrawer next={next} later={later} count={3} />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir próximos de hoje (3)" }));
    fireEvent.click(screen.getByRole("button", { name: "Remarcar" }));
    expect(container.querySelector("dialog.next-drawer")).not.toHaveAttribute("open");
  });
});

describe("NextDrawer no Empresa (chips por profissional)", () => {
  const at = (h: string) => new Date(`2030-12-04T${h}:00-03:00`);
  const info = (clientName: string, h: string, serviceName: string) =>
    ({ appointmentId: clientName, clientName, startsAt: at(h), serviceName, serviceColor: "rosa", current: false, spentCents: null }) as unknown as NextInfo;
  const item = (id: string, h: string, clientName: string): LaterItem => ({
    id,
    startsAt: at(h),
    clientName,
    serviceName: "Corte",
    serviceColor: null,
    status: "confirmed",
  });
  const groups = [
    { professionalId: "bia", label: "Bia", color: "rosa", count: 2, next: info("Ana Costa", "11:20", "Unhas em gel"), later: [item("m", "14:00", "Mariana Souza")] },
    { professionalId: "carla", label: "Carla", color: "lav", count: 1, next: info("Lívia Prado", "11:20", "Escova"), later: [] },
    { professionalId: "duda", label: "Duda", color: null, count: 0, next: null, later: [] },
  ];
  const open = (initial = "all") => {
    render(<NextDrawer next={null} later={[]} count={3} team={{ initial, groups }} />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir próximos de hoje (3)" }));
  };

  it("sem equipe não há chips", () => {
    render(<NextDrawer next={next} later={later} count={3} />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir próximos de hoje (3)" }));
    expect(screen.queryByRole("tablist")).toBeNull();
  });

  it("chips Todas · N e um por profissional; Todas começa marcada", () => {
    open();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Todas · 3", "Bia", "Carla", "Duda"]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
  });

  it("Todas: um bloco por profissional com gente hoje e o aviso de mesmo horário", () => {
    open();
    expect(screen.getByText("2 atendimentos às 11:20")).toBeInTheDocument();
    const blocks = screen.getAllByRole("region", { name: /^Próximos da/ });
    expect(blocks.map((b) => b.getAttribute("aria-label"))).toEqual(["Próximos da Bia", "Próximos da Carla"]);
    expect(screen.getByText("Ana Costa")).toBeInTheDocument();
    expect(screen.getByText("Mariana Souza")).toBeInTheDocument();
    expect(screen.getByText("Lívia Prado")).toBeInTheDocument();
    expect(screen.getByText("2 hoje")).toBeInTheDocument();
    // Nada de dinheiro nos blocos (gerente e dona veem igual; o "Já gastou" fica na vista da cliente)
    expect(screen.queryByText(/Já gastou/)).toBeNull();
  });

  it("chip Bia mostra só ela, na vista do Individual", () => {
    open();
    fireEvent.click(screen.getByRole("tab", { name: "Bia" }));
    expect(screen.getByRole("tab", { name: "Bia" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("próxima: Ana Costa")).toBeInTheDocument();
    expect(screen.getByText("Mariana Souza")).toBeInTheDocument();
    expect(screen.queryByText("Lívia Prado")).toBeNull();
    expect(screen.queryByText("2 atendimentos às 11:20")).toBeNull();
  });

  it("tocar na próxima de um bloco abre a vista dela", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /Lívia Prado/ }));
    expect(screen.getByRole("tab", { name: "Carla" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("próxima: Lívia Prado")).toBeInTheDocument();
  });

  it("Amanhã acompanha o chip: na vista de uma profissional, só os atendimentos dela", () => {
    const amanha = [
      { ...item("t1", "09:00", "Nina Alves"), professionalId: "bia" },
      { ...item("t2", "10:00", "Olga Reis"), professionalId: "carla" },
    ];
    render(<NextDrawer next={null} later={[]} tomorrow={amanha} count={3} team={{ initial: "all", groups }} />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir próximos de hoje (3)" }));
    expect(screen.getByText("Nina Alves")).toBeInTheDocument();
    expect(screen.getByText("Olga Reis")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Carla" }));
    expect(screen.queryByText("Nina Alves")).toBeNull();
    expect(screen.getByText("Olga Reis")).toBeInTheDocument();
  });

  it("abre já na profissional do filtro do Painel", () => {
    open("carla");
    expect(screen.getByRole("tab", { name: "Carla" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("próxima: Lívia Prado")).toBeInTheDocument();
  });

  it("profissional sem ninguém hoje: Ninguém mais para hoje", () => {
    open();
    fireEvent.click(screen.getByRole("tab", { name: "Duda" }));
    expect(screen.getByText("Ninguém mais para hoje")).toBeInTheDocument();
  });
});
