// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OfficialCard } from "@/features/whatsapp/OfficialCard";
import type { OfficialView } from "@/features/whatsapp/official";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/features/whatsapp/meta-actions", () => ({ connectOfficial: vi.fn(), disconnectOfficial: vi.fn() }));
vi.mock("@/lib/use-media", () => ({ useIsWide: () => false }));
vi.mock("@/features/whatsapp/embedded-signup", () => ({
  loadMetaSdk: () => new Promise(() => {}),
  openEmbeddedSignup: vi.fn(),
}));

afterEach(cleanup);

const view = (extra: Partial<OfficialView> = {}): OfficialView => ({
  paidByBubbly: false,
  status: "connected",
  phone: "+55 11 93333-4444",
  name: "Studio Ana",
  approved: 9,
  total: 9,
  pending: false,
  quality: "Boa",
  downReason: null,
  notices: [],
  signup: { appId: "a", configId: "c", solutionId: null, graphVersion: "v99.0" },
  ...extra,
});

describe("OfficialCard", () => {
  it("não conectado: diz o que ter em mãos e leva a conectar por navegação completa", () => {
    render(<OfficialCard view={view({ status: "off" })} />);
    screen.getByText("Tenha em mãos");
    expect(screen.getByRole("link", { name: "Conectar WhatsApp" }).getAttribute("href")).toBe("/ajustes/whatsapp?conectar=1");
  });

  it("antes de sair para a Meta: quatro avisos, continuar e revisar mensagens", () => {
    render(<OfficialCard view={view({ status: "off" })} autoOpen />);
    screen.getByText("O que muda no seu WhatsApp");
    expect(screen.getAllByRole("listitem").length).toBeGreaterThanOrEqual(4);
    screen.getByRole("button", { name: "Continuar na Meta" });
    expect(screen.getByRole("link", { name: "Revisar mensagens" }).getAttribute("href")).toBe("/ajustes/mensagens");
  });

  it("em análise: contagem real", () => {
    render(<OfficialCard view={view({ approved: 6, pending: true })} />);
    screen.getByText(/6 de 9 aprovados/);
    screen.getByRole("button", { name: "Ver avisos" });
  });

  it("tudo certo: saúde só quando a Meta informa", () => {
    render(<OfficialCard view={view()} />);
    screen.getByText("Saúde do número");
    cleanup();
    render(<OfficialCard view={view({ quality: null })} />);
    expect(screen.queryByText("Saúde do número")).toBeNull();
  });

  it("caído: o motivo muda o texto", () => {
    render(<OfficialCard view={view({ status: "down", downReason: "inactive" })} />);
    screen.getByText(/muitos dias sem uso/);
    cleanup();
    render(<OfficialCard view={view({ status: "down", downReason: "removed" })} />);
    screen.getByText("O número foi desconectado da Meta.");
  });

  it("aviso recusado: explica que o Bubbly corrige", () => {
    render(<OfficialCard view={view({ notices: [{ key: "pacote", label: "Pacote acabando", state: "rejected" }] })} />);
    fireEvent.click(screen.getByRole("button", { name: "Ver avisos" }));
    screen.getByText("Pacote acabando não está saindo");
    screen.getByText(/Você não precisa fazer nada/);
  });

  it("desconectar pede confirmação", () => {
    render(<OfficialCard view={view()} />);
    fireEvent.click(screen.getByRole("button", { name: "Desconectar" }));
    screen.getByRole("heading", { name: "Desconectar o WhatsApp?", hidden: true });
  });
});
