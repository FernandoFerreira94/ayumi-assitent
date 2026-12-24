// tests/unit/next-drawer.test.tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// As folhas (conversa, remarcar, agendar) chamam server actions: aqui só importa o que a gaveta mostra e fecha
vi.mock("@/features/messaging/ChatSheet", () => ({
  CHAT_BUTTON: "",
  ChatGlyph: () => null,
  ChatSheet: ({ children }: { children: React.ReactNode }) => <button type="button">{children}</button>,
}));
vi.mock("@/features/appointments/EditAppointmentSheet", () => ({
  EditAppointmentSheet: () => <button type="button">Remarcar</button>,
}));
const openSheet = vi.hoisted(() => vi.fn());
vi.mock("@/features/appointments/QuickBook", () => ({ openNewAppointment: openSheet }));
const clock = vi.hoisted(() => ({ now: null as Date | null }));
vi.mock("@/features/dashboard/use-now", async (original) => ({ ...(await original<object>()), useNow: () => clock.now }));

import type { DayLine } from "@/features/dashboard/day-line";
import type { DrawerData, DrawerDay, TeamGroup } from "@/features/dashboard/drawer";
import type { NextInfo } from "@/features/dashboard/next";
import { NextDrawer, type LaterItem } from "@/features/dashboard/NextDrawer";

beforeAll(() => {
  // jsdom não tem showModal/close no <dialog>
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});
beforeEach(() => {
  clock.now = null;
  openSheet.mockClear();
});

const at = (h: string, d = "2026-12-24") => new Date(`${d}T${h}:00-03:00`);
const line: DayLine = { closed: false, window: { start: 540, end: 1140 }, items: [], gaps: [] };
const info = (clientName: string, h: string, serviceName = "Escova") =>
  ({
    appointmentId: clientName,
    clientId: clientName,
    clientName,
    serviceName,
    serviceColor: "rosa",
    priceCents: 8000,
    status: "confirmed",
    startsAt: at(h),
    endsAt: at("23:00"),
    current: false,
    visits: 1,
    noShows: 0,
    spentCents: null,
    lastVisit: null,
    clientNotes: null,
    appointmentNotes: null,
  }) as unknown as NextInfo;
const item = (id: string, h: string, clientName: string, extra: Partial<LaterItem> = {}): LaterItem => ({
  id,
  startsAt: at(h),
  clientName,
  serviceName: "Corte",
  serviceColor: null,
  status: "confirmed",
  ...extra,
});
const day = (extra: Partial<DrawerDay> = {}): DrawerDay => ({ date: "2026-12-24", next: null, later: [], count: 0, line, ...extra });
const tomorrow = (extra: Partial<DrawerDay> = {}) => day({ date: "2026-12-25", ...extra });
const data = (first: DrawerDay, second = tomorrow(), extra: Partial<DrawerData> = {}): DrawerData => ({
  days: [first, second],
  count: first.count,
  ...extra,
});

const later = [item("b", "14:00", "Bia Lima"), item("c", "15:30", "Carla Dias", { status: "pending_confirmation" })];
const full = data(
  day({ next: info("Ana Souza", "13:00"), later, count: 3 }),
  tomorrow({ next: info("Nina Alves", "09:00"), count: 1 }),
);

const openDrawer = (n = 3) => fireEvent.click(screen.getByRole("button", { name: `Abrir próximos de hoje (${n})` }));
const drawer = () => document.querySelector("dialog.next-drawer")!;
const tabs = (list: string) =>
  Array.from(screen.getByRole("tablist", { name: list }).querySelectorAll('[role="tab"]')).map((t) => t.textContent);

describe("NextDrawer", () => {
  it("sem ninguém para hoje a lingueta continua e a gaveta avisa que não há agendamento", () => {
    render(<NextDrawer data={data(day())} isToday />);
    const tab = screen.getByRole("button", { name: "Abrir próximos de hoje, nenhum agendamento" });
    expect(tab).not.toHaveTextContent(/\d/);
    fireEvent.click(tab);
    expect(screen.getByText("Ninguém mais para hoje")).toBeInTheDocument();
    expect(tabs("Dia")).toEqual(["Hoje", "Amanhã"]);
  });

  it("abas Hoje e Amanhã: trocar muda a data do topo e mostra só aquele dia", () => {
    render(<NextDrawer data={full} isToday />);
    openDrawer();
    expect(tabs("Dia")).toEqual(["Hoje · 3", "Amanhã · 1"]);
    expect(screen.getByText("Quinta, 24 de dezembro")).toBeInTheDocument();
    expect(screen.queryByText("Nina Alves")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Amanhã · 1" }));
    expect(screen.getByText("Sexta, 25 de dezembro")).toBeInTheDocument();
    expect(screen.getByText("Nina Alves")).toBeInTheDocument();
    expect(screen.queryByText("Ana Souza")).toBeNull();
    expect(screen.queryByText("Bia Lima")).toBeNull();
    expect(drawer()).toHaveAttribute("open");
  });

  it("setas do teclado trocam de aba", () => {
    render(<NextDrawer data={full} isToday />);
    openDrawer();
    fireEvent.keyDown(screen.getByRole("tab", { name: "Hoje · 3" }), { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Amanhã · 1" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Amanhã · 1" })).toHaveFocus();
  });

  it("reabrir a gaveta volta à primeira aba", () => {
    render(<NextDrawer data={full} isToday />);
    openDrawer();
    fireEvent.click(screen.getByRole("tab", { name: "Amanhã · 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    openDrawer();
    expect(screen.getByRole("tab", { name: "Hoje · 3" })).toHaveAttribute("aria-selected", "true");
  });

  it("em outro dia traz o dia e o dia seguinte", () => {
    render(
      <NextDrawer data={data(day({ date: "2026-12-26", next: info("Ana Souza", "09:00"), count: 1 }), day({ date: "2026-12-27" }))} isToday={false} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Abrir próximos do dia (1)" }));
    expect(tabs("Dia")).toEqual(["Sáb 26 · 1", "Dom 27"]);
    expect(screen.getByRole("dialog", { name: "Próximos do dia" })).toBeInTheDocument();
  });

  it("lingueta mostra quantos faltam", () => {
    render(<NextDrawer data={full} isToday />);
    const tab = screen.getByRole("button", { name: "Abrir próximos de hoje (3)" });
    expect(tab).toHaveTextContent("3");
    expect(tab).toHaveAttribute("aria-haspopup", "dialog");
  });

  it("tocar na lingueta abre a gaveta com a próxima e quem vem depois", () => {
    render(<NextDrawer data={full} isToday />);
    openDrawer();
    expect(drawer()).toHaveAttribute("open");
    expect(screen.getByRole("dialog", { name: "Próximos de hoje" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Próximos" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Próximo cliente" })).toHaveTextContent("Ana Souza");
    expect(screen.getByText("Bia Lima")).toBeInTheDocument();
    expect(screen.getByText("Carla Dias")).toBeInTheDocument();
    expect(screen.getAllByText("Confirmou")).toHaveLength(2);
    expect(screen.getByText("Sem resposta ainda")).toBeInTheDocument();
  });

  it("Fechar fecha a gaveta", () => {
    render(<NextDrawer data={full} isToday />);
    openDrawer();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(drawer()).not.toHaveAttribute("open");
  });

  it("ação da próxima (Remarcar, Conversa) fecha a gaveta para a folha abrir por cima", () => {
    // A folha (vaul) vai para o body; com a gaveta modal aberta ela ficaria por baixo e sem responder ao toque
    render(<NextDrawer data={full} isToday />);
    for (const name of ["Remarcar", "Conversa"]) {
      openDrawer();
      fireEvent.click(screen.getByRole("button", { name }));
      expect(drawer()).not.toHaveAttribute("open");
    }
  });

  it("Agendar de um horário livre fecha a gaveta e abre o agendar naquela hora", () => {
    const withGap = data(day({ next: info("Ana Souza", "13:00"), count: 1, line: { ...line, gaps: [{ start: 1380, end: 1440 }] } }));
    render(<NextDrawer data={withGap} isToday />);
    openDrawer(1);
    fireEvent.click(screen.getByRole("button", { name: /Agendar/ }));
    expect(openSheet).toHaveBeenCalledWith({ date: "2026-12-24", time: "23:00", professionalId: undefined });
    expect(drawer()).not.toHaveAttribute("open");
  });
});

describe("NextDrawer no Empresa (chips por profissional)", () => {
  const group = (professionalId: string, label: string, color: string | null, extra: Partial<TeamGroup> = {}): TeamGroup => ({
    professionalId,
    label,
    color,
    next: null,
    later: [],
    count: 0,
    line,
    ...extra,
  });
  const groups = [
    group("bia", "Bia", "rosa", { count: 2, next: info("Ana Costa", "11:20", "Unhas em gel"), later: [item("m", "14:00", "Mariana Souza")] }),
    group("carla", "Carla", "lav", { count: 1, next: info("Lívia Prado", "11:20") }),
    group("duda", "Duda", null),
  ];
  const amanha = [
    group("bia", "Bia", "rosa", { count: 1, next: info("Nina Alves", "09:00") }),
    group("carla", "Carla", "lav", { count: 1, next: info("Olga Reis", "10:00") }),
    group("duda", "Duda", null),
  ];
  const team = (initial = "all") => data(day({ count: 3, groups }), tomorrow({ count: 2, groups: amanha }), { initial });
  const open = (initial = "all") => {
    render(<NextDrawer data={team(initial)} isToday />);
    openDrawer();
  };

  it("sem equipe não há chips", () => {
    render(<NextDrawer data={full} isToday />);
    openDrawer();
    expect(screen.queryByRole("tablist", { name: "Profissional" })).toBeNull();
  });

  it("chips Todas · N e um por profissional com a contagem; Todas começa marcada", () => {
    open();
    expect(tabs("Profissional")).toEqual(["Todas · 3", "Bia · 2", "Carla · 1", "Duda · 0"]);
    expect(screen.getByRole("tab", { name: "Todas · 3" })).toHaveAttribute("aria-selected", "true");
  });

  it("Todas: um bloco por profissional com gente hoje e o aviso de mesmo horário", () => {
    open();
    expect(screen.getByText("2 atendimentos às 11:20")).toBeInTheDocument();
    const blocks = screen.getAllByRole("region", { name: /^Próximos da/ });
    expect(blocks.map((b) => b.getAttribute("aria-label"))).toEqual(["Próximos da Bia", "Próximos da Carla"]);
    expect(screen.getByText("Ana Costa")).toBeInTheDocument();
    expect(screen.getByText("Mariana Souza")).toBeInTheDocument();
    expect(screen.getByText("Lívia Prado")).toBeInTheDocument();
    // Nada de dinheiro nos blocos (gerente e dona veem igual; o "já gastou" fica na vista do cliente)
    expect(screen.queryByText(/já gastou|R\$/i)).toBeNull();
  });

  it("Todas mostra no máximo 3 depois da próxima", () => {
    const many = [1, 2, 3, 4].map((n) => item(`x${n}`, `1${n}:00`, `Extra ${n}`));
    render(<NextDrawer data={data(day({ count: 5, groups: [group("bia", "Bia", null, { count: 5, next: info("Ana Costa", "10:00"), later: many })] }), tomorrow(), { initial: "all" })} isToday />);
    expect(screen.getByText("Extra 3")).toBeInTheDocument();
    expect(screen.queryByText("Extra 4")).toBeNull();
  });

  it("chip Bia mostra só ela, na vista do Individual", () => {
    open();
    fireEvent.click(screen.getByRole("tab", { name: "Bia · 2" }));
    expect(screen.getByRole("tab", { name: "Bia · 2" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "Próximo cliente" })).toHaveTextContent("Ana Costa");
    expect(screen.getByText("Mariana Souza")).toBeInTheDocument();
    expect(screen.queryByText("Lívia Prado")).toBeNull();
    expect(screen.queryByText("2 atendimentos às 11:20")).toBeNull();
    expect(drawer()).toHaveAttribute("open");
  });

  it("tocar na próxima de um bloco abre a vista dela", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /Lívia Prado/ }));
    expect(screen.getByRole("tab", { name: "Carla · 1" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "Próximo cliente" })).toHaveTextContent("Lívia Prado");
    expect(drawer()).toHaveAttribute("open");
  });

  it("o chip escolhido continua ao trocar de aba: só os atendimentos dela", () => {
    open();
    fireEvent.click(screen.getByRole("tab", { name: "Amanhã · 2" }));
    expect(screen.getByText("Nina Alves")).toBeInTheDocument();
    expect(screen.getByText("Olga Reis")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Carla · 1" }));
    expect(screen.queryByText("Nina Alves")).toBeNull();
    expect(screen.getByText("Olga Reis")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Hoje · 3" }));
    expect(screen.getByRole("tab", { name: "Carla · 1" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Lívia Prado")).toBeInTheDocument();
    expect(screen.queryByText("Ana Costa")).toBeNull();
  });

  it("abre já na profissional do filtro do Painel", () => {
    open("carla");
    expect(screen.getByRole("tab", { name: "Carla · 1" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "Próximo cliente" })).toHaveTextContent("Lívia Prado");
  });

  it("profissional sem ninguém hoje: Ninguém mais para hoje", () => {
    open();
    fireEvent.click(screen.getByRole("tab", { name: "Duda · 0" }));
    expect(screen.getByText("Ninguém mais para hoje")).toBeInTheDocument();
  });
});
