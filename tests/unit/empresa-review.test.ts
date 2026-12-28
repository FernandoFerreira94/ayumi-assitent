// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Revisão da Empresa (PR 441): papel e recorte nas ações, login de desativada e expediente da profissional. */

const me = vi.hoisted(() => ({
  userId: "u1",
  tenantId: "t1",
  userName: "x",
  userEmail: "x@x.com",
  role: "professional" as string,
  professionalId: "p1" as string | null,
}));
const h = vi.hoisted(() => ({
  withTenant: vi.fn(),
  execute: vi.fn(),
  sent: [] as string[],
  token: vi.fn(async () => null),
  may: vi.fn(async () => false),
  inScope: vi.fn(async () => false),
  authorizeUrl: vi.fn(() => "https://mp.test/auth"),
  exchangeCode: vi.fn(),
  cookieSet: vi.fn(),
  sendDeposit: vi.fn(),
  sendBooking: vi.fn(),
  sendConfirm: vi.fn(),
  conclude: vi.fn(),
  packageLink: vi.fn(),
  packageBalance: vi.fn(),
  getHours: vi.fn(async () => Array(7).fill(null)),
  listDay: vi.fn(async () => []),
  listBlocks: vi.fn(async () => []),
  packageList: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: h.cookieSet, delete: vi.fn() }),
  headers: async () => new Headers(),
}));
vi.mock("@/lib/tenant", () => {
  const t = async () => ({ ...me });
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("@/db/client", () => ({ withTenant: h.withTenant, getDb: () => ({ execute: h.execute }) }));
vi.mock("@/features/team/guard", () => ({ mayEditAppointments: h.may, mayEditBlock: h.may, mayEditSlotList: h.may }));
vi.mock("@/features/clients/scope", () => ({
  inClientScope: h.inScope,
  scopeFor: async () => "p1",
  clientScope: () => undefined,
}));
vi.mock("@/features/google/server", () => ({ googleAccessToken: h.token, syncAppointmentSafe: vi.fn() }));
vi.mock("@/features/team/professional-server", () => ({ calendarProfessionalId: async () => "prof-da-dona" }));
vi.mock("@/features/payments/accounts", () => ({
  mpEnabled: () => true,
  connectAccount: vi.fn(),
  disconnectAccount: vi.fn(),
}));
vi.mock("@/features/payments/mercadopago", () => ({
  createMercadoPago: () => ({ authorizeUrl: h.authorizeUrl, exchangeCode: h.exchangeCode }),
}));
vi.mock("@/features/payments/oauth-state", () => ({
  pkcePair: () => ({ verifier: "v", challenge: "c" }),
  signState: () => "s",
  readState: () => ({ tenantId: "t1" }),
}));
vi.mock("@/features/payments/urls", () => ({
  mpRedirectUri: () => "https://app.test/cb",
  settingsUrl: (s: string) => `https://app.test/pagamentos?mp=${s}`,
  payLinkUrl: () => "https://app.test/p/x",
}));
vi.mock("@/features/payments/scheduled-link", () => ({ sendDepositLinkNow: h.sendDeposit }));
vi.mock("@/features/messaging/booking-send", () => ({ sendBookingNow: h.sendBooking }));
vi.mock("@/features/messaging/appointment-messages", () => ({
  loadAppointmentMessages: vi.fn(),
  sendConfirmRequestNow: h.sendConfirm,
}));
vi.mock("@/features/hours/core", () => ({ getHours: h.getHours }));
vi.mock("@/features/appointments/core", async (orig) => ({ ...(await orig<object>()), listDay: h.listDay }));
vi.mock("@/features/blocks/core", async (orig) => ({ ...(await orig<object>()), listBlocks: h.listBlocks }));
vi.mock("@/features/wallet/packages", async (orig) => ({ ...(await orig<object>()), clientPackageList: h.packageList }));
vi.mock("@/features/wallet/names", () => ({ professionalNames: async () => ({}) }));
vi.mock("@/features/consumption/conclude", () => ({ concludeWithProducts: h.conclude }));

import { membershipOf } from "@/features/team/membership";

const ID = "11111111-1111-4111-8111-111111111111";
const code = (r: unknown) => (r as { code?: string } | null)?.code;
const as = (role: "owner" | "admin" | "professional") => {
  me.role = role;
  me.professionalId = role === "professional" ? "p1" : null;
};
const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

beforeEach(() => {
  vi.clearAllMocks();
  as("professional");
  h.may.mockResolvedValue(false);
  h.inScope.mockResolvedValue(false);
  h.withTenant.mockImplementation(async (_t: string, fn: (tx: unknown) => unknown) => fn({}));
});

describe("1. conectar o Mercado Pago é só da dona", () => {
  it.each(["professional", "admin"] as const)("%s: connect não manda ao Mercado Pago", async (role) => {
    as(role);
    const { GET } = await import("@/app/api/payments/mercadopago/connect/route");
    expect((await GET()).status).toBe(403);
    expect(h.authorizeUrl).not.toHaveBeenCalled();
    expect(h.cookieSet).not.toHaveBeenCalled();
  });

  it.each(["professional", "admin"] as const)("%s: callback não troca o código", async (role) => {
    as(role);
    const { GET } = await import("@/app/api/payments/mercadopago/callback/route");
    expect((await GET(new Request("https://app.test/cb?code=a&state=s"))).status).toBe(403);
    expect(h.exchangeCode).not.toHaveBeenCalled();
  });
});

describe("3. checagem de contatos do Google usa a profissional, não o salão", () => {
  it("pede o token da profissional do login", async () => {
    as("owner");
    const { checkGoogleContacts } = await import("@/features/contacts/actions");
    await checkGoogleContacts();
    expect(h.token).toHaveBeenCalledWith("prof-da-dona");
  });
});

describe("4. quem entra", () => {
  const row = (role: string, professional_id: string | null, professional_active: boolean | null) => ({
    tenant_id: "t1",
    role,
    professional_id,
    professional_active,
  });

  it.each([
    ["profissional desativada", row("professional", "p1", false)],
    ["papel profissional sem profissional ligada", row("professional", null, null)],
  ])("%s: sem acesso", async (_n, r) => {
    h.execute.mockResolvedValue([r]);
    expect(await membershipOf("u1")).toBeNull();
  });

  it.each([
    ["profissional ativa", row("professional", "p1", true)],
    ["dona que parou de atender", row("owner", "p1", false)],
    ["gerente sem profissional", row("admin", null, null)],
  ])("%s: entra", async (_n, r) => {
    h.execute.mockResolvedValue([r]);
    expect(await membershipOf("u1")).toMatchObject({ tenantId: "t1", role: r.role });
  });
});

describe("5. só a dona", () => {
  const calls: [string, () => Promise<unknown>][] = [
    ["setDepositModeAction", async () => (await import("@/features/payments/actions")).setDepositModeAction("pix_key")],
    ["setAcceptCardAction", async () => (await import("@/features/payments/actions")).setAcceptCardAction(true)],
    ["disconnectMercadoPagoAction", async () => (await import("@/features/payments/actions")).disconnectMercadoPagoAction()],
    ["saveProductAction", async () => (await import("@/features/products/actions")).saveProductAction(null, fd({}))],
    ["deleteProductAction", async () => (await import("@/features/products/actions")).deleteProductAction(null, fd({}))],
    ["stockMoveAction", async () => (await import("@/features/products/actions")).stockMoveAction(null, fd({}))],
    ["addSuggestionsAction", async () => (await import("@/features/products/actions")).addSuggestionsAction(null, fd({}))],
    ["saveMonthlyGoal", async () => (await import("@/features/finance/actions")).saveMonthlyGoal(fd({ goal: "10" }))],
    ["grantBirthdayGift", async () => (await import("@/features/clients/birthday-actions")).grantBirthdayGift(ID)],
    ["saveBirthdayOffer", async () => (await import("@/features/clients/birthday-actions")).saveBirthdayOffer({ on: true, pct: "10", days: "7" })],
    ["saveProfileLink", async () => (await import("@/features/clients/birthday-actions")).saveProfileLink({ on: true })],
    ["saveBirthdayAutoSend", async () => (await import("@/features/clients/birthday-actions")).saveBirthdayAutoSend({ on: true })],
  ];

  describe.each(["professional", "admin"] as const)("%s", (role) => {
    it.each(calls)("%s: FORBIDDEN e nada chega ao banco", async (_n, call) => {
      as(role);
      expect(code(await call())).toBe("FORBIDDEN");
      expect(h.withTenant).not.toHaveBeenCalled();
    });
  });
});

describe("5. restante e cancelar venda: a gerente não; a profissional só com a chave, nas vendas só dela", () => {
  const calls: [string, () => Promise<unknown>][] = [
    ["packageBalanceAction", async () => (await import("@/features/wallet/actions")).packageBalanceAction({ id: ID, op: "send" })],
    ["cancelPackageSaleAction", async () => (await import("@/features/wallet/actions")).cancelPackageSaleAction(ID)],
  ];
  it.each(calls)("gerente: %s", async (_n, call) => {
    as("admin");
    expect(code(await call())).toBe("FORBIDDEN");
    expect(h.withTenant).not.toHaveBeenCalled();
  });
  it.each(calls)("profissional sem a chave ou venda de outra: %s", async (_n, call) => {
    h.withTenant.mockResolvedValueOnce(false);
    expect(code(await call())).toBe("FORBIDDEN");
    expect(h.withTenant).toHaveBeenCalledTimes(1);
  });
});

describe("6 e 7. profissional não age no que é de outra", () => {
  const byAppointment: [string, () => Promise<unknown>][] = [
    ["resendDepositLinkAction", async () => (await import("@/features/payments/charge-actions")).resendDepositLinkAction(ID)],
    ["sendDepositLinkNowAction", async () => (await import("@/features/payments/charge-actions")).sendDepositLinkNowAction(ID)],
    ["setDepositLinkAtAction", async () => (await import("@/features/payments/charge-actions")).setDepositLinkAtAction(ID, "2027-01-01", "10:00")],
    ["sendBalanceLinkAction", async () => (await import("@/features/payments/charge-actions")).sendBalanceLinkAction(ID)],
    ["concludeWithProductsAction", async () => (await import("@/features/consumption/actions")).concludeWithProductsAction(ID, [])],
    ["sendAppointmentMessageAction", async () => (await import("@/features/messaging/actions")).sendAppointmentMessageAction(ID, "booking")],
  ];
  it.each(byAppointment)("atendimento de outra: %s", async (_n, call) => {
    expect(code(await call())).toBe("FORBIDDEN");
    for (const f of [h.sendDeposit, h.sendBooking, h.sendConfirm, h.conclude]) expect(f).not.toHaveBeenCalled();
  });

  it("atendimento de outra: os cartões de cobrança não mostram nada", async () => {
    const c = await import("@/features/payments/charge-actions");
    expect(await c.onlineChargeAction(ID)).toBeNull();
    expect(await c.scheduledLinkAction(ID)).toBeNull();
    expect(await c.balanceOfferAction(ID)).toBeNull();
  });

  const byClient: [string, () => Promise<unknown>][] = [
    ["sendClientPhoto", async () => {
      const f = new FormData();
      f.set("photo", new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], "a.jpg", { type: "image/jpeg" }));
      return (await import("@/features/messaging/actions")).sendClientPhoto(ID, f);
    }],
    ["updateClient", async () => (await import("@/features/clients/actions")).updateClient(ID, null, fd({ name: "Ana" }))],
    ["deleteClient", async () => (await import("@/features/clients/actions")).deleteClient(ID)],
    ["previewDeleteClients", async () => (await import("@/features/clients/actions")).previewDeleteClients([ID])],
    ["deleteClients", async () => (await import("@/features/clients/actions")).deleteClients([ID])],
    ["sellPackageAction", async () => (await import("@/features/wallet/actions")).sellPackageAction({ clientId: ID, templateId: ID, method: "pix" })],
  ];
  it.each(byClient)("cliente fora do recorte: %s", async (_n, call) => {
    // o banco falso não tem tabelas: passar da checagem daria UNKNOWN, não FORBIDDEN
    h.withTenant.mockImplementation(async (_t: string, fn: (tx: unknown) => unknown) =>
      fn({ execute: async () => [] }),
    );
    expect(code(await call())).toBe("FORBIDDEN");
  });
});

describe("8. remarcar usa a agenda de quem atende", () => {
  it("expediente, atendimentos e bloqueios da profissional do horário", async () => {
    as("owner");
    const at = new Date("2027-01-04T13:00:00Z");
    const end = new Date(at.getTime() + 3_600_000);
    const row = { professionalId: "prof-2", startsAt: at, endsAt: end, blockedUntil: end };
    // A leitura da oferta de horários encadeia orderBy/limit: sem oferta aberta (lista vazia)
    const noOffer = Object.assign(Promise.resolve([row]), { orderBy: () => ({ limit: async () => [] }) });
    const tx = { select: () => ({ from: () => ({ where: () => noOffer }) }) };
    h.withTenant.mockImplementation(async (_t: string, fn: (tx: unknown) => unknown) => fn(tx));
    // A primeira leitura é a lista de profissionais (nome no resumo): salão sem equipe
    h.withTenant.mockResolvedValueOnce([]);
    const { loadRescheduleOptions } = await import("@/features/appointments/actions");
    expect(await loadRescheduleOptions(ID)).toMatchObject({ ok: true });
    expect(h.getHours).toHaveBeenCalledWith(tx, "prof-2");
    expect(h.listDay).toHaveBeenCalledWith(tx, expect.anything(), "prof-2");
    expect(h.listBlocks).toHaveBeenCalledWith(tx, expect.anything(), "prof-2");
  });
});

describe("9. contatos do Google: profissional só nas clientes do recorte dela", () => {
  const local = (id: string) => ({
    id,
    name: "Nome antigo",
    phone: "+5511999990001",
    googleId: `g-${id}`,
    googleName: "Nome antigo",
    googlePhone: "+5511999990001",
  });
  const people = ["minha", "outra"].map((id) => ({ id: `g-${id}`, name: "Nome novo", phones: ["+5511999990001"] }));
  const fakeTx = () => {
    const rows = [[local("minha"), local("outra")], [{ id: "minha" }]];
    const written: unknown[] = [];
    const tx = {
      select: () => ({ from: () => ({ where: async () => rows.shift() }) }),
      update: () => ({ set: (v: unknown) => ({ where: async () => void written.push(v) }) }),
    };
    return { tx: tx as never, written };
  };

  it("checagem: só a cliente dela é atualizada e avisada", async () => {
    const { syncGoogleContacts } = await import("@/features/contacts/google-sync");
    const { tx, written } = fakeTx();
    const r = await syncGoogleContacts(tx, people, true, "p1");
    expect(written).toHaveLength(1);
    expect(r.autoUpdated).toBe(1);
  });

  it("sem recorte (dona e gerente): todas", async () => {
    const { syncGoogleContacts } = await import("@/features/contacts/google-sync");
    const { tx, written } = fakeTx();
    expect((await syncGoogleContacts(tx, people, true)).autoUpdated).toBe(2);
    expect(written).toHaveLength(2);
  });

  it("responder aviso de cliente de outra: FORBIDDEN e nada gravado", async () => {
    const update = vi.fn();
    h.withTenant.mockImplementation(async (_t: string, fn: (tx: unknown) => unknown) => fn({ update }));
    const { resolveGoogleChanges } = await import("@/features/contacts/actions");
    expect(code(await resolveGoogleChanges([{ clientId: ID, accept: true, name: "Ana Nova" }]))).toBe("FORBIDDEN");
    expect(update).not.toHaveBeenCalled();
  });
});

describe("10. pacotes no agendar: valor só para a dona (pendente leva o preço da venda)", () => {
  const pkg = (id: string, pending: boolean) => ({
    id,
    name: "Pacote",
    serviceIds: ["s1"],
    sessionsTotal: 4,
    priceCents: 20000,
    expiresOn: null,
    left: 3,
    usable: 3,
    pending,
  });
  const load = async () => {
    h.packageList.mockResolvedValue([pkg("pago", false), pkg("pendente", true)]);
    // O recorte de clientes tem teste próprio (db/conferencia-agendar); aqui só o valor
    h.inScope.mockResolvedValue(true);
    const linhas = () => Object.assign(Promise.resolve([]), { orderBy: async () => [] });
    const vazio = () => ({ from: () => ({ where: linhas }) });
    const tx = { selectDistinct: vazio, select: vazio };
    h.withTenant.mockImplementation(async (_t: string, fn: (tx: unknown) => unknown) => fn(tx));
    const { loadClientPackages } = await import("@/features/wallet/actions");
    const r = await loadClientPackages(ID);
    return r.ok ? r.data.packages.map((p) => p.priceCents) : r.code;
  };

  it.each(["professional", "admin"] as const)("%s", async (role) => {
    as(role);
    expect(await load()).toEqual([0, 20000]);
  });

  it("dona", async () => {
    as("owner");
    expect(await load()).toEqual([20000, 20000]);
  });
});
