import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setGlass } from "@/features/glass/useGlass";

vi.mock("@/features/team/ProfileGlass", () => ({
  GlassActions: ({ whatsapp, gestao }: { whatsapp: string | null; gestao: boolean }) => (
    <p>{`vidro ${whatsapp ? "com" : "sem"} whatsapp ${gestao ? "com" : "sem"} gestão`}</p>
  ),
}));

const { ProfileActions } = await import("@/features/team/ProfileActions");

const t = { id: "p1", name: "Bia Torres", role: "professional", active: true, phone: null } as never;
const actions = (active = true) =>
  render(
    <ProfileActions
      t={{ ...(t as object), active } as never}
      activeCount={2}
      onBook={() => {}}
      onDeactivate={() => {}}
    />,
  );

describe("ficha no Liquid Glass", () => {
  window.matchMedia = () =>
    ({ matches: false, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;
  afterEach(() => act(() => setGlass(false)));

  it("sem a chave, as ações de sempre", () => {
    actions();
    expect(screen.getByRole("button", { name: "Agendar" })).toBeInTheDocument();
    expect(screen.queryByText(/vidro/)).toBeNull();
  });

  it("com a chave, as ações de vidro", async () => {
    act(() => setGlass(true));
    actions();
    expect(await screen.findByText("vidro sem whatsapp com gestão")).toBeInTheDocument();
  });

  it("desativado continua só com Reativar, mesmo com a chave", () => {
    act(() => setGlass(true));
    actions(false);
    expect(screen.getByRole("button", { name: "Reativar Bia" })).toBeInTheDocument();
  });
});
