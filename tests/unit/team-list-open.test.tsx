import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_HOURS } from "@/features/hours/slots";
import type { TeamMember } from "@/features/team/TeamList";
import { DEFAULT_TERMS } from "@/features/team/terms";

vi.mock("@/features/team/actions", () => ({
  addProfessionalFull: vi.fn(),
  resendInvite: vi.fn(),
  inviteDelivery: vi.fn(),
  cancelInvite: vi.fn(),
  saveTerms: vi.fn(),
  setMemberRole: vi.fn(),
  renameProfessional: vi.fn(),
  removeProfessional: vi.fn(),
  reactivateProfessional: vi.fn(),
  inviteMember: vi.fn(),
}));
vi.mock("@/features/hours/actions", () => ({ saveWorkingHours: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const { TeamList } = await import("@/features/team/TeamList");

const member = (id: string, name: string): TeamMember => ({
  id,
  name,
  color: "lav",
  active: true,
  access: "login",
  role: "professional",
  userId: null,
  invitedUntil: null,
  inviteId: null,
  hours: DEFAULT_HOURS,
  terms: null,
  month: null,
});
const team = [member("p-bia", "Bia"), member("p-lu", "Lu")];
const list = (openId?: string) =>
  render(<TeamList team={team} adminInvites={[]} canInviteAdmin={false} openId={openId} />);

describe("TeamList com ?p=", () => {
  beforeEach(() => {
    window.matchMedia ??= (q: string) =>
      ({
        matches: false,
        media: q,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
      }) as unknown as MediaQueryList;
  });

  it("no celular, abre o perfil do profissional do link (atalho da Gestão)", async () => {
    list("p-lu");
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByRole("region", { name: "Perfil de Lu" })).toBeInTheDocument();
  });

  // Bug: a folha do perfil rolava nela mesma; o vaul põe touch-action: none na folha e o iPhone travava a rolagem
  it("no celular, a rolagem do perfil fica num filho da folha, não na folha", async () => {
    list("p-lu");
    const sheet = await screen.findByRole("dialog");
    expect(sheet.className).not.toMatch(/overflow-y-auto/);
    expect(within(sheet).getByTestId("team-sheet-scroll").className).toMatch(/overflow-y-auto/);
  });

  it("aluguel: o faturamento dela não aparece (valor nulo, sem quebrar a lista)", () => {
    const month = {
      services: 3,
      receivedCents: null,
      professionalCents: null,
      salonCents: null,
      rentCents: 30000,
      salaryCents: null,
      workedDays: 3,
      direction: "receive_from_professional" as const,
      balanceCents: -30000,
    };
    render(
      <TeamList
        team={[{ ...member("p-lu", "Lu"), terms: { ...DEFAULT_TERMS, bond: "rent" }, month }]}
        adminInvites={[]}
        canInviteAdmin
        viewer="owner"
        commissionEnabled
      />,
    );
    expect(screen.getAllByText(/Lu/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Recebido/)).toBeNull();
  });

  it("id que não é da equipe não abre nada", () => {
    list("outro");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
