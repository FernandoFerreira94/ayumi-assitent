// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { hashInviteToken, newInviteToken } from "@/features/team/invite";

vi.mock("server-only", () => ({}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Pedir e conferir o código no servidor, com portas de envio falsas (Postgres real). */
d("convite por código: servidor (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let mod: typeof import("@/features/team/invite-code");
  let A = "";
  let token = "";
  const texts: string[] = [];
  const mails: string[] = [];
  let waOk = true;
  let mailOk = true;
  const ports = () => ({
    whatsapp: async (_t: string, _p: string, text: string) => {
      texts.push(text);
      return waOk;
    },
    email: async (m: { text: string }) => {
      mails.push(m.text);
      return mailOk;
    },
  });

  const row = async () =>
    (await admin`select code_sends, code_sent_at, code_hash from team_invites where token_hash = ${hashInviteToken(token)}`)[0]!;

  beforeAll(async () => {
    mod = await import("@/features/team/invite-code");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name) values ('Studio Código') returning id`;
    await admin`insert into "user" (id, name, email) values ('ic-u1', 'Bia', 'ic-u1@x.com') on conflict do nothing`;
  });
  afterAll(async () => {
    await admin`delete from "user" where id = 'ic-u1'`;
    await admin`truncate tenants cascade`;
    await admin.end();
  });
  beforeEach(async () => {
    texts.length = 0;
    mails.length = 0;
    waOk = true;
    mailOk = true;
    token = newInviteToken();
    await admin`insert into team_invites (tenant_id, token_hash, role, expires_at, phone_e164, email, channel)
      values (${A}, ${hashInviteToken(token)}, 'admin', now() + interval '48 hours', '+5511987651234', 'bia.souza@gmail.com', 'both')`;
  });

  it("canal both: WhatsApp falha e o e-mail sai, sentTo só com o e-mail mascarado", async () => {
    waOk = false;
    const r = await mod.issueInviteCode(token, ports());
    expect(r).toEqual({ ok: true, data: { sentTo: ["b•••@gmail.com"] } });
    expect(mails).toHaveLength(1);
  });

  it("os dois canais saem: sentTo lista os dois", async () => {
    const r = await mod.issueInviteCode(token, ports());
    expect(r).toEqual({ ok: true, data: { sentTo: ["WhatsApp (11) •••••-1234", "b•••@gmail.com"] } });
  });

  it("os dois falham: erro claro, envio desfeito e novo pedido não cai em INVITE_CODE_WAIT", async () => {
    waOk = false;
    mailOk = false;
    expect(await mod.issueInviteCode(token, ports())).toMatchObject({ ok: false, code: "INVITE_CODE_SEND_FAILED" });
    expect(await row()).toMatchObject({ code_sends: 0, code_sent_at: null, code_hash: null });
    waOk = true;
    expect(await mod.issueInviteCode(token, ports())).toMatchObject({ ok: true });
  });

  it("segundo pedido antes de 60 s volta INVITE_CODE_WAIT", async () => {
    await mod.issueInviteCode(token, ports());
    expect(await mod.issueInviteCode(token, ports())).toMatchObject({ ok: false, code: "INVITE_CODE_WAIT" });
  });

  it("o código enviado é o mesmo cujo hash ficou no banco", async () => {
    await mod.issueInviteCode(token, ports());
    const code = /\*(\d{6})\*/.exec(texts[0]!)![1]!;
    expect(await mod.verifyInviteCode(token, code, "ic-u1")).toEqual({ ok: true, data: undefined });
  });

  it("código errado volta INVITE_CODE_WRONG", async () => {
    await mod.issueInviteCode(token, ports());
    const code = /\*(\d{6})\*/.exec(texts[0]!)![1]!;
    const wrong = code === "000000" ? "111111" : "000000";
    expect(await mod.verifyInviteCode(token, wrong, "ic-u1")).toMatchObject({ ok: false, code: "INVITE_CODE_WRONG" });
  });

  it("código fora do formato não chega ao banco", async () => {
    expect(await mod.verifyInviteCode(token, "12ab", "ic-u1")).toMatchObject({ ok: false, code: "INVITE_CODE_REQUIRED" });
  });
});
