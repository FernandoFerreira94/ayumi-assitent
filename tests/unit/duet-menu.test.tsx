import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MenuData } from "@/components/nav/menu-data";

let path = "/agenda";
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/components/nav/SignOutButton", () => ({ SignOutButton: () => <button type="button">Sair da conta</button> }));
vi.mock("@/features/install/InstallGuide", () => ({ InstallSheet: () => null }));
vi.mock("@/features/install/useInstall", () => ({ useInstall: () => null }));
import { navFor } from "@/components/nav/nav-items";
import { abrirMenu, decide, fecharMenu } from "@/features/duet/menu";
import { Menu } from "@/features/duet/Menu";
import { Palco } from "@/features/duet/Palco";
import { setDuet } from "@/features/duet/useDuet";

const base = {
  role: "owner",
  userName: "Ana Nogueira",
  userEmail: null,
  studioName: "Estúdio",
  whatsapp: "open",
  calendar: false,
  locationOn: false,
  pendencias: 0,
  supportUnread: 0,
  activePros: 1,
  ownsOffers: false,
  isAdmin: false,
  duet: true,
} as unknown as MenuData;

const tela = (d: Partial<MenuData> = {}) => (
  <>
    <Menu inicial={{ ...base, ...d }} version="1.0.0" />
    <Palco casca={<button type="button" className="duet-esq">Abrir menu</button>}>
      <p data-testid="pagina">página</p>
    </Palco>
  </>
);
const menu = () => screen.getByRole("dialog", { name: "Menu", hidden: true });
const nomes = () => within(menu()).getAllByRole("link", { hidden: true }).map((a) => a.getAttribute("href"));

beforeEach(() => {
  path = "/agenda";
  vi.useFakeTimers();
  window.scrollTo = vi.fn() as never;
  act(() => setDuet(true));
});
afterEach(() => {
  act(() => {
    fecharMenu();
    setDuet(false);
  });
  act(() => void vi.runAllTimers());
  vi.useRealTimers();
});
const abre = () => {
  act(() => void vi.runAllTimers());
  act(() => abrirMenu());
};

describe("soltar o dedo no menu", () => {
  it("longe ou rápido o bastante decide", () => {
    expect(decide(100, 400, false)).toBe(true);
    expect(decide(40, 60, false)).toBe(true);
    expect(decide(30, 400, false)).toBe(false);
    expect(decide(-100, 400, true)).toBe(false);
  });
});

describe("menu do Duet", () => {
  it("aberto: página inerte, foco no menu; Esc fecha", () => {
    render(tela());
    expect(menu()).toHaveAttribute("inert");
    abre();
    expect(menu()).not.toHaveAttribute("inert");
    expect(screen.getByTestId("pagina").closest(".palco")).toHaveAttribute("inert");
    expect(menu()).toContainElement(document.activeElement as HTMLElement);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(menu()).toHaveAttribute("inert");
  });

  it("a página guarda a rolagem e a devolve à janela no fim da volta", () => {
    Object.defineProperty(window, "scrollY", { value: 600, configurable: true });
    const { container } = render(tela());
    abre();
    expect(container.querySelector(".palco-rolagem")!.scrollTop).toBe(600);
    expect(document.documentElement.dataset.palco).toBe("longe");
    act(() => fecharMenu());
    expect(window.scrollTo).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(600));
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 600, behavior: "instant" });
    expect(document.documentElement.dataset.palco).toBeUndefined();
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });

  it.each(["owner", "admin", "professional", "reception"] as const)("%s vê as mesmas telas do menu de sempre", (role) => {
    render(tela({ role, activePros: 3 }));
    const certas = navFor(role, 3).flatMap((g) => g.items.map((i) => i.href));
    expect(nomes()).toEqual(expect.arrayContaining(certas));
    expect(nomes()).not.toContain("/admin");
  });

  it("admin da plataforma tem o atalho; pendências mostra o número", () => {
    render(tela({ isAdmin: true, pendencias: 12 }));
    expect(nomes()).toContain("/admin");
    expect(within(menu()).getByRole("link", { name: /Pendências/, hidden: true })).toHaveTextContent("9+");
  });

  it("fecha quando a tela escolhida aparece", () => {
    const r = render(tela());
    abre();
    path = "/servicos";
    r.rerender(tela());
    act(() => void vi.advanceTimersByTime(100));
    expect(menu()).toHaveAttribute("inert");
  });

  it("tocar na página recuada fecha", () => {
    render(tela());
    abre();
    fireEvent.pointerDown(menu(), { clientX: 350, pointerId: 1 });
    fireEvent.pointerUp(menu(), { clientX: 350, pointerId: 1 });
    expect(menu()).toHaveAttribute("inert");
  });
});
