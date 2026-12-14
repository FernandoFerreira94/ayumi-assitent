import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_HOURS } from "@/features/hours/slots";
import type { TeamMember } from "@/features/team/TeamList";
import { DEFAULT_TERMS } from "@/features/team/terms";

vi.mock("@/features/team/actions", () => ({
  addProfessional: vi.fn(),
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
  render(<TeamList team={team} adminInvites={[]} admins={0} canInviteAdmin={false} openId={openId} />);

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

  it("abre a folha da profissional do link (atalho da Gestão)", async () => {
    list("p-lu");
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByLabelText("Nome")).toHaveValue("Lu");
  });

  it("aluguel: a coluna Recebido mostra um traço, sem valor", () => {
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
        admins={0}
        canInviteAdmin
        viewer="owner"
      />,
    );
    const cells = within(screen.getByRole("row", { name: /Lu/ })).getAllByRole("cell");
    expect(cells[4]).toHaveTextContent(/^—$/);
  });

  it("id que não é da equipe não abre nada", () => {
    list("outro");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
