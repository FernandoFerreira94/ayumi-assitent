import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Motor simulado: só interessa onde o vidro entra
vi.mock("@/components/liquid-glass/glass-layer", () => ({
  GlassLayer: ({ material, pull }: { material: string; pull?: boolean }) => (
    <canvas data-testid="vidro" data-material={material} data-pull={String(pull)} />
  ),
}));
vi.mock("@/components/liquid-glass/glass-lens", () => ({ GlassLens: () => <canvas data-testid="lente" /> }));
vi.mock("@/features/messaging/ChatSheet", () => ({
  CHAT_BUTTON: "",
  ChatGlyph: () => null,
  ChatSheet: ({ children, triggerClassName }: { children: React.ReactNode; triggerClassName: string }) => (
    <button type="button" className={triggerClassName}>
      {children}
    </button>
  ),
}));
vi.mock("@/features/appointments/EditAppointmentSheet", () => ({
  EditAppointmentSheet: ({ triggerClassName }: { triggerClassName: string }) => (
    <button type="button" className={triggerClassName}>
      Remarcar
    </button>
  ),
}));
vi.mock("@/features/appointments/QuickBook", () => ({ openNewAppointment: vi.fn() }));
const clock = vi.hoisted(() => ({ now: null as Date | null }));
vi.mock("@/features/dashboard/use-now", async (original) => ({ ...(await original<object>()), useNow: () => clock.now }));

import type { DayLine } from "@/features/dashboard/day-line";
import type { DrawerData, DrawerDay, TeamGroup } from "@/features/dashboard/drawer";
import type { NextInfo } from "@/features/dashboard/next";
import { NextDrawer } from "@/features/dashboard/NextDrawer";
import { setGlass } from "@/features/glass/useGlass";

const media = { opaque: false };

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});
beforeEach(() => {
  clock.now = null;
  media.opaque = false;
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: media.opaque && q.includes("reduced-transparency"),
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => {
  setGlass(false);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const at = (h: string) => new Date(`2026-12-24T${h}:00-03:00`);
const line: DayLine = { closed: false, window: { start: 540, end: 1140 }, items: [], gaps: [] };
const info = (clientName: string, extra: Partial<NextInfo> = {}) =>
  ({
    appointmentId: clientName,
    clientId: clientName,
    clientName,
    serviceName: "Escova",
    serviceColor: "rosa",
    priceCents: 8000,
    status: "confirmed",
    startsAt: at("13:00"),
    endsAt: at("23:00"),
    current: false,
    visits: 1,
    noShows: 0,
    spentCents: null,
    lastVisit: null,
    clientNotes: null,
    appointmentNotes: null,
    ...extra,
  }) as unknown as NextInfo;
const day = (extra: Partial<DrawerDay> = {}): DrawerDay => ({ date: "2026-12-24", next: null, later: [], count: 0, line, ...extra });
const data = (first: DrawerDay, extra: Partial<DrawerData> = {}): DrawerData => ({
  days: [first, day({ date: "2026-12-25" })],
  count: first.count,
  ...extra,
});
const one = data(day({ next: info("Ana Souza"), count: 1 }));
const group = (professionalId: string, label: string): TeamGroup => ({
  professionalId,
  label,
  color: "rosa",
  next: info(`Cliente ${label}`),
  later: [],
  count: 1,
  line,
});
const team = data(day({ count: 2, groups: [group("bia", "Bia"), group("carla", "Carla")] }), { initial: "bia" });

const open = () => fireEvent.click(screen.getByRole("button", { name: /^Abrir próximos/ }));
const dialog = () => document.querySelector<HTMLDialogElement>("dialog.next-drawer")!;
const hosts = () => dialog().querySelectorAll("[data-glass-host]");
const controls = () =>
  Array.from(dialog().querySelectorAll("button, a")).map((e) => e.getAttribute("aria-label") ?? e.textContent);

describe("gaveta dos Próximos em vidro", () => {
  it("sem a chave não há vidro nenhum e o HTML é o de hoje", () => {
    render(<NextDrawer data={team} isToday />);
    open();
    expect(hosts()).toHaveLength(0);
    expect(screen.queryByTestId("vidro")).toBeNull();
    expect(screen.queryByTestId("lente")).toBeNull();
    expect(screen.getByRole("button", { name: "Fechar" }).className).toBe("btn-glass next-x");
    expect(screen.getByRole("tablist", { name: "Dia" }).className).toBe("next-tabs");
    expect(screen.queryByRole("group", { name: "Ações do atendimento" })).toBeNull();
  });

  it("com a chave e a gaveta fechada o motor não entra", () => {
    setGlass(true);
    render(<NextDrawer data={team} isToday />);
    expect(hosts()).toHaveLength(0);
    expect(screen.queryByTestId("vidro")).toBeNull();
    expect(screen.queryByTestId("lente")).toBeNull();
  });

  it("com a chave: abas, X, grupo de ações e chips em vidro, com os mesmos botões", async () => {
    const { unmount } = render(<NextDrawer data={team} isToday />);
    open();
    const before = controls();
    unmount();

    setGlass(true);
    render(<NextDrawer data={team} isToday />);
    open();
    await screen.findAllByTestId("lente");
    await screen.findAllByTestId("vidro");
    expect(controls()).toEqual(before);

    const tabs = screen.getByRole("tablist", { name: "Dia" });
    expect(tabs).toHaveAttribute("data-glass-host");
    expect(tabs.querySelector('[aria-selected="true"] [data-glass-highlight]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Fechar" })).toHaveAttribute("data-glass-host");
    const acoes = screen.getByRole("group", { name: "Ações do atendimento" });
    expect(acoes).toHaveAttribute("data-glass-host");
    expect(within(acoes).getByRole("link", { name: "Ficha" })).toBeInTheDocument();
    expect(within(acoes).getByRole("button", { name: "Remarcar" })).toBeInTheDocument();

    // Profissionais: o mesmo tablet com gota das abas do dia; a marcada leva o visto
    const pros = screen.getByRole("tablist", { name: "Profissional" });
    expect(pros).toHaveAttribute("data-glass-host");
    const marcado = screen.getByRole("tab", { name: "Bia · 1" });
    expect(marcado.querySelector("[data-glass-highlight]")).not.toBeNull();
    expect(marcado.querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("tab", { name: "Carla · 1" })).not.toHaveAttribute("data-glass-host");
    // Só as camadas da prancha: os 2 tablets (cada um com a lente), X e ações
    expect(hosts()).toHaveLength(4);
    expect(screen.getAllByTestId("lente")).toHaveLength(2);
    expect(screen.getAllByTestId("vidro")).toHaveLength(2);
    // Nada de puxar o vidro: o gesto é da gaveta (fechar) e da rolagem
    for (const v of screen.getAllByTestId("vidro")) expect(v).toHaveAttribute("data-pull", "false");
  });

  it("equipe maior que o tablet: pílulas que rolam, as não marcadas em vidro claro", async () => {
    setGlass(true);
    const groups = ["Bia", "Carla", "Duda", "Eva"].map((n) => group(n.toLowerCase(), n));
    render(<NextDrawer data={data(day({ count: 4, groups }), { initial: "bia" })} isToday />);
    open();
    await screen.findAllByTestId("vidro");
    expect(screen.getByRole("tablist", { name: "Profissional" })).not.toHaveAttribute("data-glass-host");
    expect(screen.getByRole("tab", { name: "Bia · 1" })).not.toHaveAttribute("data-glass-host");
    expect(screen.getByRole("tab", { name: "Eva · 1" })).toHaveAttribute("data-glass-host");
  });

  it("Concluir e Agendar são vidro colorido", async () => {
    setGlass(true);
    clock.now = at("14:00");
    const { unmount } = render(<NextDrawer data={one} isToday />);
    open();
    const concluir = screen.getByRole("link", { name: "Concluir" });
    expect(concluir).toHaveAttribute("data-glass-host");
    expect(concluir).not.toHaveClass("btn-tint");
    expect((await within(concluir).findByTestId("vidro")).dataset.material).toBe("tinted");
    unmount();

    render(<NextDrawer data={data(day())} isToday />);
    open();
    const agendar = screen.getByRole("button", { name: "Agendar" });
    expect(agendar).toHaveAttribute("data-glass-host");
    expect((await within(agendar).findByTestId("vidro")).dataset.material).toBe("tinted");
  });

  it("transparência reduzida: sem motor e com o visual sólido de hoje", () => {
    setGlass(true);
    media.opaque = true;
    render(<NextDrawer data={team} isToday />);
    open();
    expect(hosts()).toHaveLength(0);
    expect(screen.queryByTestId("vidro")).toBeNull();
    expect(screen.queryByTestId("lente")).toBeNull();
    expect(screen.getByRole("button", { name: "Fechar" }).className).toBe("btn-glass next-x");
  });

  it("fechada, o motor sai depois da animação, sem remontar os botões (a folha aberta continua)", async () => {
    setGlass(true);
    render(<NextDrawer data={one} isToday />);
    open();
    await screen.findAllByTestId("vidro");
    const remarcar = screen.getByRole("button", { name: "Remarcar" });
    vi.useFakeTimers();
    fireEvent.click(remarcar);
    expect(dialog()).not.toHaveAttribute("open");
    // Ainda desliza para fora: o vidro continua
    expect(hosts().length).toBeGreaterThan(0);
    act(() => void vi.advanceTimersByTime(600));
    expect(hosts()).toHaveLength(0);
    expect(document.querySelectorAll("canvas")).toHaveLength(0);
    expect(remarcar).toBeInTheDocument();
  });

  it("reabrir antes do fim da animação mantém o vidro", async () => {
    setGlass(true);
    render(<NextDrawer data={one} isToday />);
    open();
    await screen.findAllByTestId("vidro");
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    open();
    act(() => void vi.advanceTimersByTime(600));
    expect(hosts().length).toBeGreaterThan(0);
  });
});
