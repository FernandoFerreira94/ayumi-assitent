import { beforeEach, describe, expect, it, vi } from "vitest";

const setPassword = vi.fn();
const getSession = vi.fn(async () => ({ user: { email: "ana@example.com", name: "Ana" } }));
const sendEmail = vi.fn(async (mail: { subject: string }) => Boolean(mail));
vi.mock("@/lib/auth", () => ({
  auth: { api: { setPassword: (...a: unknown[]) => setPassword(...a), getSession: () => getSession() } },
}));
vi.mock("@/lib/email", () => ({ sendEmail }));
vi.mock("@/lib/tenant", () => {
  const t = async () => ({ tenantId: "t", userId: "u", userName: "U", role: "owner", professionalId: null });
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db/client", () => ({ getDb: vi.fn() }));
vi.mock("@/features/google/server", () => ({ syncAppointmentSafe: vi.fn() }));

const { createPassword } = await import("@/features/google/actions");

const form = (password: string, confirm = password) => {
  const fd = new FormData();
  fd.set("password", password);
  fd.set("confirm", confirm);
  return fd;
};

describe("createPassword", () => {
  beforeEach(() => setPassword.mockReset());

  it("cria a senha pelo Better Auth", async () => {
    setPassword.mockResolvedValue({ status: true });
    expect(await createPassword(null, form("Senha-boa-1"))).toEqual({ ok: true, data: undefined });
    expect(setPassword).toHaveBeenCalledWith(expect.objectContaining({ body: { newPassword: "Senha-boa-1" } }));
  });

  it("barra senha curta e senhas diferentes sem chamar o servidor", async () => {
    expect(await createPassword(null, form("curta"))).toMatchObject({ ok: false, field: "password" });
    expect(await createPassword(null, form("Senha-boa-1", "outra-1234"))).toMatchObject({
      ok: false,
      field: "confirm",
    });
    expect(setPassword).not.toHaveBeenCalled();
  });

  it("senha já existente conta como sucesso; outro erro vira UNKNOWN", async () => {
    setPassword.mockRejectedValueOnce({ body: { code: "PASSWORD_ALREADY_SET" } });
    expect(await createPassword(null, form("Senha-boa-1"))).toMatchObject({ ok: true });
    setPassword.mockRejectedValueOnce(new Error("db"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await createPassword(null, form("Senha-boa-1"))).toMatchObject({ ok: false, code: "UNKNOWN" });
  });
});

describe("createPassword (senha fraca)", () => {
  it("recusa senha sem maiúscula, número ou símbolo", async () => {
    for (const weak of ["senha-boa-1", "SenhaBoa123", "Senha-boa-x"]) {
      expect(await createPassword(null, form(weak))).toMatchObject({ ok: false, field: "password" });
    }
  });
});

describe("createPassword (aviso por e-mail)", () => {
  beforeEach(() => {
    setPassword.mockReset();
    sendEmail.mockClear();
  });

  it("avisa quando cria a senha", async () => {
    setPassword.mockResolvedValue({ status: true });
    await createPassword(null, form("Senha-boa-1"));
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0]![0]).toMatchObject({
      to: "ana@example.com",
      subject: "Sua conta Bubbly agora tem senha",
    });
  });

  it("senha que já existia não manda aviso", async () => {
    setPassword.mockRejectedValue({ body: { code: "PASSWORD_ALREADY_SET" } });
    await createPassword(null, form("Senha-boa-1"));
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("falha no aviso não derruba a criação", async () => {
    setPassword.mockResolvedValue({ status: true });
    getSession.mockRejectedValueOnce(new Error("db"));
    expect(await createPassword(null, form("Senha-boa-1"))).toMatchObject({ ok: true });
  });
});
