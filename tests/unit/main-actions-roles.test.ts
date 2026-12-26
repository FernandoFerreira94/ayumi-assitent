// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const me = { userId: "u1", tenantId: "t1", userEmail: "x@x.com", userName: "x", role: "professional" as string, professionalId: "p1" as string | null };
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => me);
  return { requireTenant: t, requireWritableTenant: t };
});
// O que passa da checagem chega ao banco; aqui o banco só responde vazio.
// A conferência de acesso da profissional roda de verdade: ver `ownedBy`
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
  ["cancelSubscriptionAction", () => billing.cancelSubscriptionAction()],
  ["saveCancelFeedbackAction", () => billing.saveCancelFeedbackAction({} as never)],
  ["acceptRetentionOfferAction", () => billing.acceptRetentionOfferAction()],
  ["switchToYearlyAction", () => billing.switchToYearlyAction()],
  ["syncMySubscriptionAction", () => billing.syncMySubscriptionAction()],
  ["changePlanAction", () => billing.changePlanAction({} as never)],
  ["restartAccountAction", () => billing.restartAccountAction()],
  ["savePublicSettingsAction", () => publicBooking.savePublicSettingsAction({})],
  ["togglePublicBookingAction", () => publicBooking.togglePublicBookingAction(true)],
  ["savePackageNudge", () => savePackageNudge({ on: true })],
];

/** Lista de espera: a profissional não abre essa tela. */
const WAITLIST: [string, Call][] = [
  ["addToWaitlistAction", () => waitlist.addToWaitlistAction({})],
  ["removeFromWaitlistAction", () => waitlist.removeFromWaitlistAction(ID)],
  ["offerDraftAction", () => waitlist.offerDraftAction({})],
  ["offerWaitlistSlotAction", () => waitlist.offerWaitlistSlotAction({})],
];

/** Pedidos do link: a profissional decide só os da agenda dela. */
const REQUEST_DECISIONS: [string, Call][] = [
  ["approvePublicBookingAction", () => publicBooking.approvePublicBookingAction(ID)],
  ["refusePublicBookingAction", () => publicBooking.refusePublicBookingAction(ID)],
];

const code = (r: unknown) => (r as { code?: string }).code;

/** O que o banco devolve quando a ação, já liberada, abre a transação dela. */
const PASSED = { ok: false, code: "NOT_FOUND" };

/**
 * A primeira transação é a conferência de acesso: lê de quem é o horário. A transação falsa só sabe ler, e a
 * segunda (a que grava) nem roda o código: devolve `PASSED`.
 */
function ownedBy(professionalId: string | null) {
  const readOnlyTx = { select: () => ({ from: () => ({ where: async () => [{ owner: professionalId }] }) }) };
  vi.mocked(withTenant)
    .mockImplementationOnce(async (_tenant, run) => run(readOnlyTx as never))
    .mockResolvedValueOnce(PASSED as never);
}

describe("ações novas da main: papel", () => {
  beforeEach(() => {
    vi.mocked(withTenant).mockReset().mockResolvedValue([] as never);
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

  it.each(WAITLIST)("profissional: %s recebe FORBIDDEN e nada chega ao banco", async (_n, call) => {
    expect(code(await call())).toBe("FORBIDDEN");
    expect(withTenant).not.toHaveBeenCalled();
  });

  describe.each([
    ["de outra profissional", "p2", "p1"],
    ["sem profissional", null, "p1"],
    ["com o login sem profissional ligada", "p1", null],
    ["sem profissional, com o login também sem", null, null],
  ])("profissional, pedido %s", (_caso, owner, mine) => {
    beforeEach(() => {
      me.professionalId = mine;
      ownedBy(owner);
    });

    it.each(REQUEST_DECISIONS)("%s recebe FORBIDDEN e nada muda", async (_n, call) => {
      expect(code(await call())).toBe("FORBIDDEN");
      expect(withTenant).toHaveBeenCalledOnce();
    });

    it("approveInfoAction não devolve nada", async () => {
      expect(await publicBooking.approveInfoAction(ID)).toBeNull();
      expect(withTenant).toHaveBeenCalledOnce();
    });
  });

  describe("profissional, pedido da própria agenda", () => {
    beforeEach(() => ownedBy("p1"));

    it.each(REQUEST_DECISIONS)("%s passa da checagem", async (_n, call) => {
      expect(await call()).toEqual(PASSED);
      expect(withTenant).toHaveBeenCalledTimes(2);
    });

    it("approveInfoAction lê o pedido", async () => {
      expect(await publicBooking.approveInfoAction(ID)).toEqual(PASSED);
      expect(withTenant).toHaveBeenCalledTimes(2);
    });
  });

  it.each(REQUEST_DECISIONS)("recepção: %s passa da checagem sem ler de quem é o horário", async (_n, call) => {
    me.role = "reception";
    me.professionalId = null;
    vi.mocked(withTenant).mockResolvedValueOnce(PASSED as never);
    expect(await call()).toEqual(PASSED);
    expect(withTenant).toHaveBeenCalledOnce();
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
