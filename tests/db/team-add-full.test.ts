// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const U = `u-add-${Date.now()}`;
let me = { userId: "", tenantId: "", role: "owner" as "owner" | "admin", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: vi.fn(),
  headers: vi.fn(async () => new Headers({ host: "app.test" })),
}));
let sent: { phone: string; text: string }[] = [];
let nextId = 0;
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => ({
    sendText: async (phone: string, text: string) => {
      sent.push({ phone, text });
      return { id: `conv-${Date.now()}-${++nextId}` };
    },
  }),
}));
const mails: { to: string; subject: string }[] = [];
vi.mock("@/lib/email", () => ({
  sendEmail: async (m: { to: string; subject: string }) => {
    mails.push(m);
    return true;
  },
}));
vi.mock("@/features/messaging/evolution-admin", () => ({
  adminFromEnv: () => ({ number: async () => "+551288887777" }),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("cadastro completo do profissional e convite automático (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, X: string, dona: string;
  let team: typeof import("@/features/team/actions");
  let applyDelivery: typeof import("@/features/messaging/delivery").applyDelivery;
  const sfx = Date.now();
  let phoneSeq = 0;

  const input = (over: Partial<import("@/features/team/actions").AddProfessionalInput> = {}) => ({
    name: `Bia ${++phoneSeq}`,
    fullName: "Beatriz dos Santos",
    birthDate: "1998-05-20",
    instagram: "@bia",
    phone: `(12) 98100-${String(1000 + phoneSeq)}`,
    email: "bia@exemplo.com",
    profession: "Manicure",
    bond: "employee" as const,
    ...over,
  });
  const added = async (over: Parameters<typeof input>[0] = {}) => {
    const res = await team.addProfessionalFull(input(over));
    if (!res.ok) throw new Error(`${res.code} ${res.field}`);
    return res.data;
  };
  const hoursOf = (p: string) =>
    admin`select weekday, opens, closes from working_hours where professional_id = ${p} order by weekday`;

  beforeAll(async () => {
    team = await import("@/features/team/actions");
    ({ applyDelivery } = await import("@/features/messaging/delivery"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    // Empresa: o plano individual tem 1 vaga e a dona já ocupa (limite em billing/seats).
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_instance, business_phone, plan)
      values (${"Salão Cadastro " + sfx}, ${"cad-" + sfx}, '+5512977776666', 'empresa') returning id`;
    [{ id: X }] = await admin`insert into tenants (name, plan) values (${"Sem Zap " + sfx}, 'empresa') returning id`;
    [{ id: dona }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Dona',0) returning id`;
    await admin`insert into working_hours (tenant_id, professional_id, weekday, opens, closes)
      values (${T}, ${dona}, 2, '10:00', '19:00')`;
    await admin`insert into "user" (id, name, email) values (${U}, ${U}, ${U + "@x.com"})`;
    me = { userId: U, tenantId: T, role: "owner", professionalId: dona };
  }, 120_000);
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${X})`;
    await admin`delete from "user" where id = ${U}`;
    await admin.end();
  });

  it("CLT copia os horários do salão, grava o perfil e envia o convite com o e-mail", async () => {
    sent = [];
    const { id, invite } = await added();
    expect(await hoursOf(id)).toEqual([{ weekday: 2, opens: "10:00", closes: "19:00" }]);
    const [p] = await admin`select full_name, phone_e164, email, profession, bond, terms_saved_at
      from professionals where id = ${id}`;
    expect(p).toMatchObject({ full_name: "Beatriz dos Santos", email: "bia@exemplo.com", profession: "Manicure" });
    expect(p!.terms_saved_at).toBeNull();
    expect(invite).toMatchObject({ status: "sent", code: null });
    expect(invite.url).toContain("/convite/");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.phone).toBe(p!.phone_e164);
    expect(sent[0]!.text).toContain("*bia@exemplo.com*");
    const [i] = await admin`select email, delivery, external_id from team_invites where id = ${invite.inviteId}`;
    expect(i).toMatchObject({ email: "bia@exemplo.com", delivery: "sent" });
    expect(i!.external_id).toBeTruthy();
  });

  it("canal 'os dois': grava canal, telefone e e-mail, vale 48 h e manda WhatsApp e e-mail", async () => {
    sent = [];
    mails.length = 0;
    const before = Date.now();
    const { id, invite } = await added({ channel: "both" });
    const [i] = await admin`select channel, phone_e164, email, expires_at from team_invites where id = ${invite.inviteId}`;
    expect(i).toMatchObject({ channel: "both", email: "bia@exemplo.com" });
    expect(i!.phone_e164).toBeTruthy();
    expect(Math.abs(new Date(i!.expires_at).getTime() - (before + 48 * 3_600_000))).toBeLessThan(60_000);
    expect(sent).toHaveLength(1);
    expect(mails).toEqual([expect.objectContaining({ to: "bia@exemplo.com" })]);
    expect(invite).toMatchObject({ channel: "both", email: { status: "sent", masked: "b•••@exemplo.com" } });
    // reenviar sem canal mantém o anterior
    const again = await team.resendInvite(id);
    expect(again).toMatchObject({ ok: true, data: { channel: "both" } });
    const [j] = await admin`select channel from team_invites where professional_id = ${id}`;
    expect(j!.channel).toBe("both");
  });

  it("canal e-mail sem e-mail válido: VALIDATION no campo email", async () => {
    expect(await team.addProfessionalFull(input({ channel: "email", email: "" }))).toMatchObject({
      ok: false,
      code: "VALIDATION",
      field: "email",
    });
  });

  it("canal só e-mail não usa o WhatsApp", async () => {
    sent = [];
    const { invite } = await added({ channel: "email" });
    expect(sent).toHaveLength(0);
    expect(invite).toMatchObject({ status: "sent", channel: "email" });
  });

  it("parceria não cria horários", async () => {
    const { id } = await added({ bond: "partner" });
    expect(await hoursOf(id)).toEqual([]);
  });

  it("telefone de outro profissional ativo ou do salão: erro no campo phone", async () => {
    await added({ phone: "(12) 98200-0001" });
    const bad = { ok: false, field: "phone" };
    expect(await team.addProfessionalFull(input({ phone: "(12) 98200-0001" }))).toMatchObject({ ...bad, code: "PHONE_IN_TEAM" });
    expect(await team.addProfessionalFull(input({ phone: "(12) 97777-6666" }))).toMatchObject({ ...bad, code: "PHONE_IS_SALON" });
    // número conectado no WhatsApp do salão, devolvido sem o nono dígito
    expect(await team.addProfessionalFull(input({ phone: "(12) 98888-7777" }))).toMatchObject({ ...bad, code: "PHONE_IS_SALON" });
  });

  it("salão sem WhatsApp: profissional salvo, convite com falha WHATSAPP_OFFLINE", async () => {
    me = { userId: U, tenantId: X, role: "owner", professionalId: null };
    try {
      const { id, invite } = await added();
      expect(invite).toMatchObject({ status: "failed", code: "WHATSAPP_OFFLINE" });
      expect((await admin`select 1 from professionals where id = ${id}`).length).toBe(1);
      const [i] = await admin`select delivery from team_invites where id = ${invite.inviteId}`;
      expect(i!.delivery).toBe("failed");
    } finally {
      // sem isso, uma falha aqui derruba os testes seguintes no salão errado
      me = { userId: U, tenantId: T, role: "owner", professionalId: dona };
    }
  });

  it("reenviar revoga o anterior, troca o número e não duplica o profissional", async () => {
    const first = await added();
    const token = first.invite.url.split("/convite/")[1]!;
    const res = await team.resendInvite(first.id, "(12) 98300-0002");
    expect(res).toMatchObject({ ok: true, data: { status: "sent" } });
    const { hashInviteToken } = await import("@/features/team/invite");
    expect((await admin`select 1 from team_invites where token_hash = ${hashInviteToken(token)}`).length).toBe(0);
    expect((await admin`select 1 from team_invites where professional_id = ${first.id}`).length).toBe(1);
    const [p] = await admin`select phone_e164 from professionals where id = ${first.id}`;
    expect(p!.phone_e164).toBe("+5512983000002");
    expect(res.ok && res.data.whatsappUrl).toContain("wa.me/5512983000002?text=");
  });

  it("o aviso de entrega do webhook atualiza o convite", async () => {
    const { invite } = await added();
    const [i] = await admin`select external_id from team_invites where id = ${invite.inviteId}`;
    const r = await applyDelivery({ tenantId: T, externalId: i!.external_id, delivery: "delivered" });
    expect(r).toBe("saved");
    expect(await team.inviteDelivery(invite.inviteId)).toEqual({ ok: true, data: { delivery: "delivered" } });
  });
});
