import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SettingsGroupData } from "@/features/settings/summary";

const url = vi.hoisted(() => ({ aba: null as string | null }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(url.aba ? `aba=${url.aba}` : "") }));
vi.mock("@/features/settings/use-live-lines", () => ({ useLiveLines: (l: unknown) => l }));

const { AjustesAbas } = await import("@/features/settings/AjustesAbas");

const groups: SettingsGroupData[] = [
  {
    aba: "conexoes",
    title: "Conexões",
    lines: [{ section: "notificacoes", status: "Avisos desligados", badge: { tone: "warn", label: "Desligada" } }],
  },
  { aba: "atendimento", title: "Atendimento", lines: [{ section: "expediente", status: "Seg a Sex" }] },
  { aba: "conta", title: "Conta", lines: [{ section: "suporte", status: "Fale com a gente" }] },
];

const tela = (g = groups) =>
  render(<AjustesAbas groups={g} bodies={{ notificacoes: <p>cartão de avisos</p> }} device={<p>este aparelho</p>} />);

describe("Ajustes em abas", () => {
  beforeEach(() => {
    url.aba = null;
    window.history.replaceState(null, "", "/ajustes");
    window.matchMedia ??= (q: string) =>
      ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("abre em Conexões, com o que falta no topo", () => {
    tela();
    expect(screen.getByRole("tab", { name: "Conexões" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: "Falta 1 coisa" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Expediente/ })).toBeNull();
  });

  it("tocar numa aba troca as linhas e guarda na URL", () => {
    const { rerender } = tela();
    fireEvent.click(screen.getByRole("tab", { name: "Conta" }));
    expect(window.location.search).toBe("?aba=conta");
    // o Next refaz useSearchParams a partir da URL
    url.aba = "conta";
    rerender(<AjustesAbas groups={groups} bodies={{}} device={<p>este aparelho</p>} />);
    expect(screen.getByText("este aparelho")).toBeVisible();
    expect(screen.getByRole("link", { name: /Ajuda e suporte/ })).toHaveAttribute("href", "/ajustes/suporte");
    fireEvent.click(screen.getByRole("tab", { name: "Conexões" }));
    expect(window.location.search).toBe("");
  });

  it("?aba= já abre na aba", () => {
    url.aba = "atendimento";
    tela();
    expect(screen.getByRole("link", { name: /Expediente/ })).toHaveAttribute("href", "/ajustes/expediente");
  });

  it("o botão do que falta leva à conexão e abre o cartão", () => {
    url.aba = "conta";
    tela();
    fireEvent.click(screen.getByRole("button", { name: "Ligar: Notificações" }));
    expect(window.location.search).toBe("");
    expect(screen.getByText("cartão de avisos")).toBeInTheDocument();
    expect(document.getElementById("ajuste-notificacoes")).toHaveAttribute("aria-expanded", "true");
  });

  it("sem pendência não há cartão; grupo ausente não vira aba", () => {
    tela([groups[1]!, groups[2]!]);
    expect(screen.queryByRole("heading", { name: /Falta/ })).toBeNull();
    expect(screen.queryByRole("tab", { name: "Conexões" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Atendimento" })).toHaveAttribute("aria-selected", "true");
  });
});
