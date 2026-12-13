import { describe, expect, it } from "vitest";
import {
  CODE_MAX_TRIES,
  CODE_MINUTES,
  MAX_CODES_PER_IP_HOUR,
  MAX_CODES_PER_PHONE_HOUR,
  checkCode,
  hashCode,
  newCode,
} from "@/features/public-booking/otp-rules";

const NOW = new Date("2031-03-05T12:00:00Z");
const live = { expiresAt: new Date(NOW.getTime() + 60_000), tries: 0 };

describe("regras do código de confirmação", () => {
  it("usa os limites combinados", () => {
    expect([CODE_MINUTES, CODE_MAX_TRIES, MAX_CODES_PER_PHONE_HOUR, MAX_CODES_PER_IP_HOUR]).toEqual([10, 5, 3, 10]);
  });

  it("gera 6 dígitos", () => {
    for (let i = 0; i < 50; i++) expect(newCode()).toMatch(/^\d{6}$/);
  });

  it("código certo dentro do prazo vale", () => {
    expect(checkCode(live, NOW, true)).toEqual({ outcome: "ok", invalidate: false });
  });

  it("código expirado falha, mesmo certo", () => {
    const exp = { expiresAt: new Date(NOW.getTime() - 1), tries: 0 };
    expect(checkCode(exp, NOW, true).outcome).toBe("expired");
    expect(checkCode({ expiresAt: NOW, tries: 0 }, NOW, true).outcome).toBe("expired");
  });

  it("errado soma tentativa; a 5ª errada invalida o código", () => {
    expect(checkCode({ ...live, tries: 3 }, NOW, false)).toEqual({ outcome: "wrong", invalidate: false });
    expect(checkCode({ ...live, tries: 4 }, NOW, false)).toEqual({ outcome: "wrong", invalidate: true });
  });

  it("depois de 5 tentativas nem o código certo vale", () => {
    expect(checkCode({ ...live, tries: 5 }, NOW, true).outcome).toBe("locked");
  });

  it("hash depende de estabelecimento, telefone e código", () => {
    const a = hashCode("t1", "+5511987654321", "123456");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(hashCode("t1", "+5511987654321", "123456"));
    expect(a).not.toBe(hashCode("t2", "+5511987654321", "123456"));
    expect(a).not.toBe(hashCode("t1", "+5511987654322", "123456"));
    expect(a).not.toBe(hashCode("t1", "+5511987654321", "123457"));
  });
});
