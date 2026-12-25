import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Folhas com server actions: aqui só importa o que a tela mostra
vi.mock("@/features/messaging/ChatSheet", () => ({
  CHAT_BUTTON: "",
  ChatGlyph: () => null,
  ChatSheet: ({ children }: { children: React.ReactNode }) => <button type="button">{children}</button>,
}));
vi.mock("@/features/appointments/EditAppointmentSheet", () => ({
  EditAppointmentSheet: () => <button type="button">Remarcar</button>,
}));
const open = vi.hoisted(() => vi.fn());
vi.mock("@/features/appointments/QuickBook", () => ({ openNewAppointment: open }));
const clock = vi.hoisted(() => ({ now: null as Date | null }));
vi.mock("@/features/dashboard/use-now", async (original) => ({ ...(await original<object>()), useNow: () => clock.now }));
const values = vi.hoisted(() => ({ hidden: false }));
vi.mock("@/features/finance/hide-values", () => ({ useValuesHidden: () => values.hidden }));

import { DayBar } from "@/features/dashboard/DayBar";
import type { DayLine } from "@/features/dashboard/day-line";
import { DayTrail } from "@/features/dashboard/DayTrail";
import { EmptyDay } from "@/features/dashboard/EmptyDay";
import type { NextInfo } from "@/features/dashboard/next";
import { NextHero } from "@/features/dashboard/NextHero";
import { appointmentHref } from "@/features/dashboard/rules";
import { todayStr } from "@/lib/dates";

const at = (h: string) => new Date(`2030-12-04T${h}:00-03:00`);
const line = (extra: Partial<DayLine> = {}): DayLine => ({
  closed: false,
  window: { start: 540, end: 1140 },
  items: [{ id: "a", start: 1080, end: 1140, color: "rosa", done: false }],
  gaps: [{ start: 540, end: 1080 }],
  ...extra,
});
const next = (extra: Partial<NextInfo> = {}) =>
  ({
    appointmentId: "a",
    clientId: "c",
    clientName: "Ana Lima",
    phone: "+5511999990000",
    serviceId: "s",
    serviceName: "Escova modelada e hidratação",
    serviceColor: "rosa",
    priceCents: 15000,
    status: "confirmed",
    startsAt: at("14:00"),
    endsAt: at("15:30"),
    current: false,
    visits: 5,
    noShows: 0,
    spentCents: 54000,
    lastVisit: { startsAt: new Date("2030-11-28T10:00:00-03:00"), service: "Escova" },
    clientNotes: "Prefere secador morno.",
    appointmentNotes: null,
    after: null,
    ...extra,
  }) as unknown as NextInfo;

beforeEach(() => {
  clock.now = at("13:35");
  values.hidden = false;
  open.mockClear();
});

describe("DayBar", () => {
  it("hoje conta quantos faltam e diz quando termina", () => {
    const { rerender } = render(<DayBar line={line()} count={3} isToday />);
    expect(screen.getByText("Faltam 3")).toBeInTheDocument();
    expect(screen.getByText("termina às 19:00")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Horários ocupados entre 09:00 e 19:00" })).toBeInTheDocument();
    rerender(<DayBar line={line()} count={1} isToday />);
    expect(screen.getByText("Falta 1")).toBeInTheDocument();
    rerender(<DayBar line={line()} count={1} isToday={false} />);
    expect(screen.getByText("1 atendimento")).toBeInTheDocument();
  });
});

describe("NextHero", () => {
  it("hoje, antes da hora: próximo cliente e quanto falta", () => {
    render(<NextHero next={next()} isToday />);
    expect(screen.getByRole("region", { name: "Próximo cliente" })).toBeInTheDocument();
    expect(screen.getByText("em 25 min")).toBeInTheDocument();
    expect(screen.getByText(/14:00 às 15:30/)).toBeInTheDocument();
    expect(screen.getByText("Escova modelada e hidratação")).toBeInTheDocument();
    expect(screen.getByText("Confirmou")).toBeInTheDocument();
    expect(screen.getByText("6ª visita")).toBeInTheDocument();
    expect(screen.getByText(/Última em 28 nov · já gastou/)).toHaveTextContent("540,00");
    expect(screen.getByRole("link", { name: "Ficha" })).toHaveAttribute("href", "/clientes?q=Ana%20Lima");
    expect(screen.queryByRole("link", { name: "Concluir" })).toBeNull();
  });

  it("outro dia: o horário uma vez só e até quando vai", () => {
    render(<NextHero next={next()} isToday={false} />);
    expect(screen.getByRole("region", { name: "Primeiro do dia" })).toBeInTheDocument();
    expect(screen.getAllByText(/14:00/)).toHaveLength(1);
    expect(screen.getByText(/até 15:30/)).toBeInTheDocument();
  });

  it("em atendimento: quanto falta, andamento e Concluir", () => {
    clock.now = at("14:40");
    render(<NextHero next={next({ current: true })} isToday />);
    expect(screen.getByRole("region", { name: "Atendendo agora" })).toBeInTheDocument();
    expect(screen.getByText("faltam 50 min")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "44");
    expect(screen.getByRole("link", { name: "Concluir" })).toHaveAttribute("href", appointmentHref(at("14:00"), "a", todayStr()));
  });

  it("passou do horário sem concluir: agora, sem número negativo", () => {
    clock.now = at("16:10");
    render(<NextHero next={next({ current: true })} isToday />);
    expect(screen.getByText("agora")).toBeInTheDocument();
    expect(screen.queryByText(/-\d/)).toBeNull();
  });

  it("gerente sem 'já gastou'; valores escondidos viram pontinhos; faltas e primeira visita", () => {
    const { rerender } = render(<NextHero next={next({ spentCents: null })} isToday />);
    expect(screen.queryByText(/já gastou/)).toBeNull();
    values.hidden = true;
    rerender(<NextHero next={next({ noShows: 2 })} isToday />);
    expect(screen.getByText(/já gastou R\$ •••••/)).toBeInTheDocument();
    expect(screen.queryByText(/540,00|150,00/)).toBeNull();
    expect(screen.getByText("2 faltas")).toBeInTheDocument();
    rerender(<NextHero next={next({ visits: 0, lastVisit: null })} isToday />);
    expect(screen.getByText("Primeira visita")).toBeInTheDocument();
    expect(screen.queryByText(/Última em/)).toBeNull();
  });
});

describe("DayTrail", () => {
  const later = [
    { id: "j", startsAt: at("16:00"), clientName: "Júlia Prado", serviceName: "Manicure", serviceColor: "mel", status: "pending_confirmation" as const },
  ];

  it("linha do cliente leva ao atendimento com a situação; horário livre agenda naquela hora", () => {
    render(<DayTrail later={later} gaps={[{ start: 930, end: 960 }]} after={at("15:30")} date="2030-12-04" professionalId="bia" />);
    expect(screen.getByRole("heading", { name: "Depois" })).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Júlia Prado/ });
    expect(link).toHaveAttribute("href", appointmentHref(at("16:00"), "j", todayStr()));
    expect(link).toHaveTextContent("Sem resposta ainda");
    expect(screen.getByText("30 min livres")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Agendar/ }));
    expect(open).toHaveBeenCalledWith({ date: "2030-12-04", time: "15:30", professionalId: "bia" });
  });

  it("uma hora exata fica no singular; sem nada depois, a seção some", () => {
    const { container, rerender } = render(<DayTrail later={[]} gaps={[{ start: 960, end: 1020 }]} after={at("15:30")} date="2030-12-04" />);
    expect(screen.getByText("1h livre")).toBeInTheDocument();
    rerender(<DayTrail later={[]} gaps={[]} after={at("15:30")} date="2030-12-04" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("EmptyDay", () => {
  // 2030-12-08 é domingo
  const date = "2030-12-08";

  it("hoje: ninguém mais, com Agendar e Ver horários vagos", () => {
    render(<EmptyDay date={date} isToday line={line()} professionalId="bia" />);
    expect(screen.getByText("Ninguém mais para hoje")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver horários vagos" })).toHaveAttribute("href", "/vagas");
    fireEvent.click(screen.getByRole("button", { name: "Agendar" }));
    expect(open).toHaveBeenCalledWith({ date, professionalId: "bia" });
  });

  it("outro dia livre, fechado e sem vaga", () => {
    const { rerender } = render(<EmptyDay date={date} isToday={false} line={line()} />);
    expect(screen.getByText("Domingo está livre")).toBeInTheDocument();
    rerender(<EmptyDay date={date} isToday={false} line={line({ closed: true, gaps: [] })} />);
    expect(screen.getByText("Fechado no domingo")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ver horários vagos" })).toBeNull();
    // Férias: não está fechado pelo expediente, mas também não está livre
    rerender(<EmptyDay date={date} isToday={false} line={line({ gaps: [] })} />);
    expect(screen.getByText("Nenhum atendimento no domingo")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ver horários vagos" })).toBeNull();
  });
});
