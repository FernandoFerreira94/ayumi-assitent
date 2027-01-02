import { describe, expect, it } from "vitest";
import { effectiveLocale, languagesEnabled, syncTarget } from "@/i18n/flag";

describe("chave dos idiomas", () => {
  it("por padrão só a conta do dono", () => {
    expect(languagesEnabled("adm", { ADMIN_USER_IDS: "adm" })).toBe(true);
    expect(languagesEnabled("u1", { ADMIN_USER_IDS: "adm" })).toBe(false);
    expect(languagesEnabled(null, { IDIOMAS: "admin" })).toBe(false);
  });
  it("on libera todos e off desliga até o dono", () => {
    expect(languagesEnabled(null, { IDIOMAS: "on" })).toBe(true);
    expect(languagesEnabled("adm", { IDIOMAS: "off", ADMIN_USER_IDS: "adm" })).toBe(false);
  });
  it("sem escolha ou sem chave é português", () => {
    expect(effectiveLocale(null, true)).toBe("pt-BR");
    expect(effectiveLocale("es", false)).toBe("pt-BR");
    expect(effectiveLocale("es", true)).toBe("es");
    expect(effectiveLocale("xx", true)).toBe("pt-BR");
  });
  it("conta nova sem escolha não é alinhada; as outras sim", () => {
    expect(syncTarget(null, true, true)).toBeNull();
    expect(syncTarget(null, true, false)).toBe("pt-BR");
    expect(syncTarget("en", true, true)).toBe("en");
    expect(syncTarget(null, false, true)).toBe("pt-BR");
  });
});
