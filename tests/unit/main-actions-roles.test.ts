// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const me = { userId: "u1", tenantId: "t1", userEmail: "x@x.com", userName: "x", role: "professional" as string, professionalId: "p1" as string | null };
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => me);
  return { requireTenant: t, requireWritableTenant: t };
});
// O que passa da checagem chega ao banco; aqui o banco só responde vazio
vi.mock("@/db/client", () => ({ withTenant: vi.fn(async () => []), getDb: vi.fn() }));
vi.mock("@/features/google/server", () => ({ syncAppointmentSafe: vi.fn() }));

import { withTenant } from "@/db/client";
import * as billing from "@/features/billing/actions";
import * as publicBooking from "@/features/public-booking/actions";
import * as waitlist from "@/features/waitlist/actions";
import { savePackageNudge } from "@/features/wallet/package-nudge-actions";

const ID = "11111111-1111-4111-8111-111111111111";
type Call = () => Promise<unknown>;

/** Ações novas da main que só a dona (e a gerente onde a tela é dela) mexe. */
const OWNER_ONLY: [string, Call][] = [
  ["startSubscriptionAction", () => billing.startSubscriptionAction({} as never)],
  ["cancelSubscriptionAction", () => billing.cancelSubscriptionAction({} as never)],
  ["acceptRetentionOfferAction", () => billing.acceptRetentionOfferAction()],
  ["switchToYearlyAction", () => billing.switchToYearlyAction()],
  ["syncMySubscriptionAction", () => billing.syncMySubscriptionAction()],
  ["changePlanAction", () => billing.changePlanAction({} as never)],
  ["restartAccountAction", () => billing.restartAccountAction()],
  ["savePublicSettingsAction", () => publicBooking.savePublicSettingsAction({})],
  ["togglePublicBookingAction", () => publicBooking.togglePublicBookingAction(true)],
  ["savePackageNudge", () => savePackageNudge({ on: true })],
];

/** Pedidos do agendamento online e lista de espera: dona e gerente; a profissional não abre essas telas. */
const OWNER_OR_ADMIN: [string, Call][] = [
  ["approvePublicBookingAction", () => publicBooking.approvePublicBookingAction(ID)],
  ["refusePublicBookingAction", () => publicBooking.refusePublicBookingAction(ID)],
  ["addToWaitlistAction", () => waitlist.addToWaitlistAction({})],
  ["removeFromWaitlistAction", () => waitlist.removeFromWaitlistAction(ID)],
  ["offerDraftAction", () => waitlist.offerDraftAction({})],
  ["offerWaitlistSlotAction", () => waitlist.offerWaitlistSlotAction({})],
];

const code = (r: unknown) => (r as { code?: string }).code;

describe("ações novas da main: papel", () => {
  beforeEach(() => {
    vi.mocked(withTenant).mockClear();
    me.role = "professional";
    me.professionalId = "p1";
  });

  describe.each(["professional", "admin"])("%s", (role) => {
    it.each(OWNER_ONLY)("só a dona: %s recebe FORBIDDEN e nada chega ao banco", async (_n, call) => {
      me.role = role;
      expect(code(await call())).toBe("FORBIDDEN");
      expect(withTenant).not.toHaveBeenCalled();
    });
  });

  it.each(OWNER_OR_ADMIN)("profissional: %s recebe FORBIDDEN e nada chega ao banco", async (_n, call) => {
    expect(code(await call())).toBe("FORBIDDEN");
    expect(withTenant).not.toHaveBeenCalled();
  });

  it("profissional: approveInfoAction não devolve nada", async () => {
    expect(await publicBooking.approveInfoAction(ID)).toBeNull();
    expect(withTenant).not.toHaveBeenCalled();
  });

  it("gerente: aprova pedido do link e mexe na lista de espera (passa da checagem)", async () => {
    me.role = "admin";
    me.professionalId = null;
    expect(code(await publicBooking.refusePublicBookingAction(ID))).not.toBe("FORBIDDEN");
    expect(code(await waitlist.removeFromWaitlistAction(ID))).not.toBe("FORBIDDEN");
  });

  it("dona segue como antes (não é barrada)", async () => {
    me.role = "owner";
    me.professionalId = null;
    expect(code(await savePackageNudge({ on: true }))).not.toBe("FORBIDDEN");
    expect(code(await publicBooking.togglePublicBookingAction("x" as never))).not.toBe("FORBIDDEN");
  });
});
