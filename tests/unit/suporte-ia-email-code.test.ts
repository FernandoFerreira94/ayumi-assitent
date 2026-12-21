import { describe, expect, it, vi } from "vitest";
import {
  CODE_MAX_ATTEMPTS,
  confirmEmailCode,
  hashCode,
  startEmailLink,
  type CodeRow,
  type CodeStore,
  type EmailCodeDeps,
} from "@/features/suporte-ia/email-code";

const PHONE = "+5512992184940";
const TENANT = "t-1";

function memoryCodes(): CodeStore & { rows: Map<string, CodeRow> } {
  const rows = new Map<string, CodeRow>();
  return {
    rows,
    async get(key) {
      return rows.get(key) ?? null;
    },
    async put(key, row) {
      rows.set(key, { ...row });
    },
    async addAttempt(key) {
      const r = rows.get(key);
      if (!r) return 0;
      r.attempts += 1;
      return r.attempts;
    },
    async remove(key) {
      rows.delete(key);
    },
  };
}

function setup(codes = ["123456", "654321"]) {
  let clock = new Date("2026-12-21T12:00:00Z");
  const queue = [...codes];
  const deps = {
    findTenantByEmail: vi.fn(async (email: string) => (email === "carla@bella.com" ? TENANT : null)),
    sendEmail: vi.fn(async () => true),
    linkContact: vi.fn(async () => {}),
    codes: memoryCodes(),
    now: () => clock,
    random: () => queue.shift() ?? "000000",
  } satisfies EmailCodeDeps;
  return { deps, advance: (ms: number) => (clock = new Date(clock.getTime() + ms)) };
}

describe("código de vínculo por e-mail", () => {
  it("e-mail inexistente: não envia nada nem guarda código", async () => {
    const { deps } = setup();
    expect(await startEmailLink(PHONE, "ninguem@x.com", deps)).toBe("email_nao_encontrado");
    expect(deps.sendEmail).not.toHaveBeenCalled();
    expect(deps.codes.rows.size).toBe(0);
  });

  it("guarda só o hash do código e manda o código no e-mail", async () => {
    const { deps } = setup();
    expect(await startEmailLink(PHONE, "  Carla@Bella.com ", deps)).toBe("enviado");
    expect(deps.sendEmail).toHaveBeenCalledWith("carla@bella.com", "123456");
    const [row] = [...deps.codes.rows.values()];
    expect(row.codeHash).not.toContain("123456");
    expect(row.codeHash).toBe(hashCode(PHONE, "123456"));
  });

  it("código certo vincula o número ao estúdio e apaga o código", async () => {
    const { deps } = setup();
    await startEmailLink(PHONE, "carla@bella.com", deps);
    expect(await confirmEmailCode("5512992184940", " 123 456 ", deps)).toEqual({ status: "ok", tenantId: TENANT });
    expect(deps.linkContact).toHaveBeenCalledWith("5512992184940", TENANT);
    expect(deps.codes.rows.size).toBe(0);
    expect((await confirmEmailCode(PHONE, "123456", deps)).status).toBe("vencido");
  });

  it("errou 5 vezes: a 6ª é bloqueada mesmo com o código certo", async () => {
    const { deps } = setup();
    await startEmailLink(PHONE, "carla@bella.com", deps);
    for (let i = 0; i < CODE_MAX_ATTEMPTS; i++) {
      expect((await confirmEmailCode(PHONE, "999999", deps)).status).toBe("errado");
    }
    expect((await confirmEmailCode(PHONE, "123456", deps)).status).toBe("bloqueado");
    expect(deps.linkContact).not.toHaveBeenCalled();
  });

  it("depois de 10 minutos o código vence", async () => {
    const { deps, advance } = setup();
    await startEmailLink(PHONE, "carla@bella.com", deps);
    advance(10 * 60_000 + 1);
    expect((await confirmEmailCode(PHONE, "123456", deps)).status).toBe("vencido");
    expect(deps.linkContact).not.toHaveBeenCalled();
  });

  it("pedir de novo troca o código mas mantém as tentativas do código ainda vivo", async () => {
    const { deps } = setup(["123456", "654321", "111111"]);
    await startEmailLink(PHONE, "carla@bella.com", deps);
    for (let i = 0; i < CODE_MAX_ATTEMPTS - 1; i++) await confirmEmailCode(PHONE, "999999", deps);
    await startEmailLink(PHONE, "carla@bella.com", deps);
    expect((await confirmEmailCode(PHONE, "123456", deps)).status).toBe("errado");
    expect((await confirmEmailCode(PHONE, "654321", deps)).status).toBe("bloqueado");
  });

  it("bloqueado: pedir de novo não manda e-mail até o código vencer; depois volta a funcionar", async () => {
    const { deps, advance } = setup();
    await startEmailLink(PHONE, "carla@bella.com", deps);
    for (let i = 0; i < CODE_MAX_ATTEMPTS; i++) await confirmEmailCode(PHONE, "999999", deps);
    expect(await startEmailLink(PHONE, "carla@bella.com", deps)).toBe("enviado");
    expect(deps.sendEmail).toHaveBeenCalledTimes(1);
    advance(10 * 60_000 + 1);
    await startEmailLink(PHONE, "carla@bella.com", deps);
    expect(deps.sendEmail).toHaveBeenCalledTimes(2);
    expect(await confirmEmailCode(PHONE, "654321", deps)).toEqual({ status: "ok", tenantId: TENANT });
  });

  it("sem código pedido → vencido; e-mail que sumiu depois do pedido não vincula", async () => {
    const { deps } = setup();
    expect((await confirmEmailCode(PHONE, "123456", deps)).status).toBe("vencido");
    await startEmailLink(PHONE, "carla@bella.com", deps);
    deps.findTenantByEmail.mockResolvedValueOnce(null);
    expect((await confirmEmailCode(PHONE, "123456", deps)).status).toBe("vencido");
    expect(deps.linkContact).not.toHaveBeenCalled();
  });

  it("código com formato errado conta como tentativa", async () => {
    const { deps } = setup();
    await startEmailLink(PHONE, "carla@bella.com", deps);
    expect((await confirmEmailCode(PHONE, "abc", deps)).status).toBe("errado");
    expect([...deps.codes.rows.values()][0].attempts).toBe(1);
  });
});
