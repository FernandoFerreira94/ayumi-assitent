import { describe, expect, it } from "vitest";
import { DEFAULT_SUPPORT_PHONE, parseSupportPhone, supportWhatsappUrl } from "@/features/support/contact-rules";

describe("número do suporte", () => {
  it("padrão é o número novo", () => expect(DEFAULT_SUPPORT_PHONE).toBe("+5512992184940"));
  it.each(["12992184940", "(12) 99218-4940", "+55 12 99218-4940", "5512992184940"])("aceita %s", (v) =>
    expect(parseSupportPhone(v)).toBe("+5512992184940"),
  );
  it("aceita fixo (WhatsApp Business)", () => expect(parseSupportPhone("(12) 3456-7890")).toBe("+551234567890"));
  it.each(["", "99218-4940", "(00) 99218-4940", "(12) 89218-4940", "(12) 9218-4940", "+1 415 555 2671", "abc"])(
    "recusa %j",
    (v) => expect(parseSupportPhone(v)).toBeNull(),
  );
  it("monta o link com o texto codificado", () =>
    expect(supportWhatsappUrl("+5512992184940", "Olá! Preciso")).toBe(
      "https://wa.me/5512992184940?text=Ol%C3%A1!%20Preciso",
    ));
});
