import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProfileCard } from "@/features/salon/profile-card";
import { VisitCard } from "@/features/salon/VisitCard";
import { shareLink } from "@/lib/share-link";

vi.mock("@/lib/share-link", () => ({ shareLink: vi.fn() }));

const full: ProfileCard = {
  ownerName: "Marina",
  name: "Studio Marina",
  segments: ["nail_designer"],
  phone: "(12) 98765-4321",
  address: "Rua das Flores, 120 - Centro",
  instagram: "studiomarina",
  hours: [{ days: "Seg a sáb", time: "09:00 às 18:00" }],
  slug: "studio-marina",
};
const empty: ProfileCard = { ...full, segments: [], phone: null, address: null, instagram: null, slug: null };

describe("cartão de visita", () => {
  beforeEach(() => vi.mocked(shareLink).mockReset());

  it("completo: mostra os dados, compartilha só o link e Editar leva a Ajustes", () => {
    render(<VisitCard card={full} canEdit />);
    expect(screen.getByText("Nail designer")).toBeInTheDocument();
    expect(screen.getByText("@studiomarina")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Editar" })).toHaveAttribute("href", "/ajustes/estabelecimento");
    fireEvent.click(screen.getByRole("button", { name: "Compartilhar" }));
    expect(shareLink).toHaveBeenCalledWith("Studio Marina", `${window.location.origin}/s/studio-marina`);
  });

  it("dados vazios: o responsável vê o que falta e não há Compartilhar", () => {
    render(<VisitCard card={empty} canEdit />);
    expect(screen.getByRole("link", { name: "Adicionar telefone" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Adicionar endereço" })).toHaveAttribute("href", "/ajustes/estabelecimento#endereco");
    expect(screen.getByRole("link", { name: "Adicionar Instagram" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Editar dados" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Compartilhar" })).toBeNull();
  });

  it("quem não edita não vê Editar nem Adicionar", () => {
    render(<VisitCard card={{ ...full, phone: null }} canEdit={false} />);
    expect(screen.queryByRole("link", { name: /Editar|Adicionar/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Compartilhar" })).toBeInTheDocument();
  });

  it("sem nada para mostrar e sem permissão, não é desenhado", () => {
    const { container } = render(<VisitCard card={{ ...empty, hours: [] }} canEdit={false} />);
    expect(container).toBeEmptyDOMElement();
  });
});
