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
    expect(screen.getByRole("heading", { name: "Amanhã" })).toBeInTheDocument();
    expect(screen.getByText("Nenhum agendamento amanhã.")).toBeInTheDocument();
    rerender(<NextDrawer next={null} later={[]} tomorrow={later} count={0} />);
    expect(screen.getByText("Bia Lima")).toBeInTheDocument();
    expect(screen.queryByText("Nenhum agendamento amanhã.")).toBeNull();
  });

  it("em outro dia traz o dia e o dia seguinte", () => {
    render(<NextDrawer next={null} later={[]} tomorrow={[]} isToday={false} count={0} />);
    expect(screen.getByRole("button", { name: "Abrir próximos do dia, nenhum agendamento" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Dia seguinte" })).toBeInTheDocument();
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
