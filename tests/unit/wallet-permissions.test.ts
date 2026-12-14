// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const me = { userId: "u1", tenantId: "t1", role: "owner" as string, professionalId: null as string | null };
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/tenant", () => ({ requireTenant: vi.fn(async () => me), requireWritableTenant: vi.fn(async () => me) }));
// O que passa da checagem chega ao banco; aqui o banco só responde vazio
vi.mock("@/db/client", () => ({ withTenant: vi.fn(async () => []), getDb: vi.fn() }));
vi.mock("@/features/blocks/external-sync", () => ({ syncExternalCalendars: vi.fn() }));

import { withTenant } from "@/db/client";
import * as wallet from "@/features/wallet/actions";
import { skipReturn } from "@/features/returns/actions";

const ID = "11111111-1111-4111-8111-111111111111";
const fd = new FormData();
for (const [k, v] of Object.entries({ depositPct: "30", cancelNoticeHours: "24", packageValidDays: "90" })) fd.set(k, v);

type Calls = [string, () => Promise<{ ok: boolean; code?: string }>][];

/** Cada ação de dinheiro do salão, com uma entrada válida: só a dona. */
const SALON: Calls = [
  ["saveWalletSettingsAction", () => wallet.saveWalletSettingsAction(null, fd)],
  ["refundCreditAction", () => wallet.refundCreditAction({ clientId: ID, amount: "10,00", method: "pix" })],
  ["skipReturn", () => skipReturn(ID)],
];

/** Ações de oferta: a dona, ou a profissional com a chave do contrato (conferida no banco). */
const OFFERS: Calls = [
  [
    "createPackageTemplateAction",
    () =>
      wallet.createPackageTemplateAction({
        kind: "sessions",
        name: "Pacote",
        serviceIds: [ID],
        sessionsPaid: "5",
        sessionsTotal: "6",
        price: "100,00",
      }),
  ],
  ["updatePackageTemplateAction", () => wallet.updatePackageTemplateAction({ id: ID, name: "Pacote" })],
  ["deleteOfferAction", () => wallet.deleteOfferAction({ target: "promotion", id: ID, confirm: "APAGAR" })],
  [
    "updatePromotionAction",
    () => wallet.updatePromotionAction({ id: ID, discountKind: "pct", discountValue: "10", serviceIds: [ID] }),
  ],
  [
    "createPromotionAction",
    () => wallet.createPromotionAction({ discountKind: "pct", discountValue: "10", serviceIds: [ID] }),
  ],
  ["promotionControlAction", () => wallet.promotionControlAction({ target: "promotion", id: ID, action: "pause" })],
];
const CALLS: Calls = [...SALON, ...OFFERS];

/** Link de um pacote já vendido: dona, gerente e a profissional (cliente e pacote no recorte dela). */
const LINKS: Calls = [
  ["sendPackageLinkNowAction", () => wallet.sendPackageLinkNowAction(ID)],
  ["resendPackageLinkAction", () => wallet.resendPackageLinkAction(ID)],
  ["setPackageLinkAtAction", () => wallet.setPackageLinkAtAction(ID, "2031-05-05", "10:00")],
];

/** Restante e cancelar venda: a dona, ou a profissional com a chave no que vale só com ela. */
const SALES: Calls = [
  ["packageBalanceAction", () => wallet.packageBalanceAction({ id: ID, op: "received", method: "pix" })],
  ["cancelPackageSaleAction", () => wallet.cancelPackageSaleAction(ID)],
];

describe("carteira, pacotes, promoções e retorno: só a dona mexe (gerente sem dinheiro do salão, segmento 1)", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(SALON)("profissional recebe FORBIDDEN e nada chega ao banco: %s", async (_name, call) => {
    Object.assign(me, { role: "professional", professionalId: "p1" });
    expect(await call()).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(withTenant).not.toHaveBeenCalled();
  });

  it.each(OFFERS)("profissional sem a chave recebe FORBIDDEN e só a chave é consultada: %s", async (_name, call) => {
    Object.assign(me, { role: "professional", professionalId: "p1" });
    vi.mocked(withTenant).mockResolvedValueOnce(null);
    expect(await call()).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(withTenant).toHaveBeenCalledTimes(1);
  });

  it.each(SALES)("profissional não mexe na cobrança de pacote que não é dela: %s", async (_name, call) => {
    Object.assign(me, { role: "professional", professionalId: "p1" });
    vi.mocked(withTenant).mockResolvedValueOnce(false);
    expect(await call()).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(withTenant).toHaveBeenCalledTimes(1);
  });

  it.each(LINKS)("profissional não envia o link de pacote fora do recorte dela: %s", async (_name, call) => {
    Object.assign(me, { role: "professional", professionalId: "p1" });
    vi.mocked(withTenant).mockResolvedValueOnce(false);
    expect(await call()).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(withTenant).toHaveBeenCalledTimes(1);
  });

  it.each(SALES)("gerente não mexe no restante nem cancela venda: %s", async (_name, call) => {
    Object.assign(me, { role: "admin", professionalId: null });
    expect(await call()).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(withTenant).not.toHaveBeenCalled();
  });

  it.each(CALLS)("dona segue como antes (não é barrada): %s", async (_name, call) => {
    Object.assign(me, { role: "owner", professionalId: null });
    const r = await call();
    expect(r.code).not.toBe("FORBIDDEN");
  });

  it.each(CALLS)("gerente recebe FORBIDDEN e nada chega ao banco: %s", async (_name, call) => {
    Object.assign(me, { role: "admin", professionalId: null });
    expect(await call()).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(withTenant).not.toHaveBeenCalled();
  });
});
