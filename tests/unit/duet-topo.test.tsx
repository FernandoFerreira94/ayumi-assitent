import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let path = "/agenda";
const push = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ push, back: vi.fn(), refresh: vi.fn() }) }));
import { publicar } from "@/features/duet/casca";
import { calar, falar, pensar, repouso } from "@/features/duet/mascote";
import { Topo } from "@/features/duet/Topo";

beforeEach(() => {
  path = "/agenda";
  push.mockReset();
  vi.useFakeTimers();
});
afterEach(() => {
  act(() => {
    pensar(false);
    calar();
    repouso({ mood: "neutral" });
  });
  vi.useRealTimers();
});

const abre = () => render(<Topo role="owner" userName="Ana Nogueira" />);

describe("topo do Duet", () => {
  it("tela da barra abre o menu; tela de dentro volta", () => {
    const r = abre();
    expect(screen.getByRole("button", { name: "Abrir menu" })).toBeVisible();
    path = "/servicos";
    r.rerender(<Topo role="owner" userName="Ana Nogueira" />);
    expect(screen.getByRole("button", { name: "Voltar" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Meu perfil" })).toHaveAttribute("href", "/perfil");
  });

  it("o balão aparece, some sozinho e recomeça com a fala nova", () => {
    abre();
    act(() => falar({ mood: "happy", texto: "Agendado" }));
    expect(screen.getByRole("status")).toHaveTextContent("Agendado");
    act(() => void vi.advanceTimersByTime(2000));
    act(() => falar({ mood: "happy", texto: "Desfeito" }));
    act(() => void vi.advanceTimersByTime(2000));
    expect(screen.getByRole("status")).toHaveTextContent("Desfeito");
    act(() => void vi.advanceTimersByTime(900));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("ação do balão roda uma vez", () => {
    const fazer = vi.fn();
    abre();
    act(() => falar({ mood: "happy", texto: "Cliente salvo", ms: 6000, acao: { rotulo: "Desfazer", fazer } }));
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    expect(fazer).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
  });

  it("pensando avisa quem usa leitor de tela", () => {
    abre();
    act(() => pensar(true));
    expect(screen.getByRole("status")).toHaveTextContent("Pensando");
  });

  it("tocar no mascote leva à conversa", () => {
    abre();
    fireEvent.click(screen.getByRole("button", { name: "Falar com a Bubbly" }));
    expect(push).toHaveBeenCalledWith("/conversa");
  });

  it("o sino mostra o que a página buscou, e dado velho não passa por cima", () => {
    abre();
    const aviso = (n: string) => ({ id: "whatsapp" as const, title: n, hint: "", href: "/", icon: "message" as const, tone: "danger" as const });
    act(() => publicar("avisos", [aviso("a")], 10));
    expect(screen.getByRole("button", { name: "Notificações, 1 novas" })).toBeVisible();
    act(() => publicar("avisos", [], 5));
    expect(screen.getByRole("button", { name: "Notificações, 1 novas" })).toBeVisible();
  });
});
