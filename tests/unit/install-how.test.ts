import { describe, expect, it } from "vitest";
import { installHowFor } from "@/features/onboarding/steps";

const android = "Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile";
const iphone = "Mozilla/5.0 (iPhone) Version/17 Mobile/15E148 Safari/604.1";

describe("o que a tela final ensina sobre a tela do celular", () => {
  it("app Android com widget: ensina o widget", () => {
    expect(installHowFor({ hasWidget: true, platform: null, ua: `${android} BubblyApp/4` })).toBe("widget");
  });
  it("app sem widget (iPhone, Android antigo): nada", () => {
    expect(installHowFor({ hasWidget: false, platform: null, ua: `${iphone} BubblyApp/4` })).toBeNull();
  });
  it("navegador: loja no Android, ícone no iPhone, nada no computador", () => {
    expect(installHowFor({ hasWidget: false, platform: "android", ua: android })).toBe("android");
    expect(installHowFor({ hasWidget: false, platform: "ios", ua: iphone })).toBe("safari-ios");
    expect(installHowFor({ hasWidget: false, platform: "other", ua: "Mozilla/5.0 (Windows)" })).toBeNull();
  });
});
