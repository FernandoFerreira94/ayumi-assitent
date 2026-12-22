import { describe, expect, it } from "vitest";
import { MIN_ANDROID_BUILD, isStoreBuildOutdated } from "@/features/native/store-version";

describe("isStoreBuildOutdated (o app da loja está antigo demais?)", () => {
  it("abaixo da mínima está antigo; igual ou acima, não", () => {
    expect(isStoreBuildOutdated("3", 5)).toBe(true);
    expect(isStoreBuildOutdated("5", 5)).toBe(false);
    expect(isStoreBuildOutdated("12", 5)).toBe(false);
  });
  it("desligado com mínima 0", () => expect(isStoreBuildOutdated("3", 0)).toBe(false));
  it.each([undefined, "", "abc"])("versão ilegível (%s) nunca incomoda", (b) =>
    expect(isStoreBuildOutdated(b, 5)).toBe(false),
  );
  it("APK local (versionCode 1) não conta", () => expect(isStoreBuildOutdated("1", 5)).toBe(false));
  it("a mínima publicada no código está desligada até a versão chegar à loja", () => expect(MIN_ANDROID_BUILD).toBe(0));
});
