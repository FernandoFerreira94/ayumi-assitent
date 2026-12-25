import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const add = vi.fn();
vi.mock("@/components/ui/vidro-motor", () => ({ GlassLayer: () => <canvas data-testid="vidro" />, followGlass: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/features/waitlist/actions", () => ({ addToWaitlistAction: (...a: unknown[]) => add(...a) }));

import { PendenciasBoard } from "@/features/appointments/PendenciasBoard";
import { setGlass } from "@/features/glass/useGlass";
import { WaitlistSheet } from "@/features/waitlist/WaitlistSheet";

const chip = (name: string) => screen.getByRole("button", { name });
const on = (name: string) => chip(name).getAttribute("aria-pressed");
const espera = (props: object = {}) =>
  render(<WaitlistSheet open onOpenChange={() => {}} clientId="c1" clientName="Maria Souza" serviceIds={["s1"]} serviceNames="Pé e mão" nested={false} {...props} />);
const blocos = [
  { id: "b", name: "Bia", color: "rosa", count: 2, content: <p>da Bia</p> },
  { id: "c", name: "Carla", color: "azul", count: 1, content: <p>da Carla</p> },
];

beforeEach(() => {
  vi.clearAllMocks();
  window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  act(() => setGlass(true));
});
afterEach(() => act(() => setGlass(false)));

describe("lista de espera em vidro", () => {
  it("marca dias com visto, e Qualquer dia desmarca todos", async () => {
    add.mockResolvedValue({ ok: true });
    espera();
    expect(on("Qualquer dia")).toBe("true");
    fireEvent.click(chip("Ter"));
    fireEvent.click(chip("Qui"));
    expect([on("Ter"), on("Qui"), on("Qualquer dia")]).toEqual(["true", "true", "false"]);
    expect(chip("Ter").querySelector("svg")).toBeTruthy();
    expect(chip("Seg").querySelector("svg")).toBeNull();
    expect(chip("Ter").hasAttribute("data-glass-host")).toBe(true);
    fireEvent.click(chip("Tarde"));
    fireEvent.click(chip("Colocar na lista"));
    await waitFor(() => expect(add).toHaveBeenCalledWith({ clientId: "c1", serviceIds: ["s1"], weekdays: [2, 4], shifts: ["tarde"] }));
  });

  it("muitos serviços ficam só com o CSS", () => {
    espera({ serviceChoices: Array.from({ length: 15 }, (_, i) => ({ id: `s${i}`, name: `Serviço ${i}` })) });
    expect(chip("Serviço 1").hasAttribute("data-glass-host")).toBe(false);
    expect(chip("Dom").hasAttribute("data-glass-host")).toBe(true);
  });

  it("sem a chave, como hoje", () => {
    act(() => setGlass(false));
    espera();
    expect(document.querySelector("[data-glass-host]")).toBeNull();
    fireEvent.click(chip("Ter"));
    expect(chip("Ter").querySelector("svg")).toBeNull();
  });
});

describe("pendências por profissional em vidro", () => {
  it("escolher uma pessoa filtra e leva o visto", () => {
    render(<PendenciasBoard total={3} blocks={blocos} />);
    const grupo = within(screen.getByRole("group", { name: "Pendências de qual profissional" }));
    const [todos, , carla] = grupo.getAllByRole("button");
    expect(todos.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(carla);
    expect([todos, carla].map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
    expect(carla.hasAttribute("data-glass-host")).toBe(true);
    expect(carla.textContent).toContain("1");
    expect(screen.queryByText("da Bia")).toBeNull();
    expect(screen.getByText("da Carla")).toBeTruthy();
  });
});
