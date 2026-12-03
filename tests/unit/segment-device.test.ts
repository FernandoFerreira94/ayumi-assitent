import { describe, expect, it } from "vitest";
import { isDeviceSegment, loginMascot, segCookieDomain, segmentOf } from "@/lib/segment-device";

describe("aparelho de barbearia", () => {
  it("barbearia vê o Topete no login; o resto, a Bolha", () => {
    expect(loginMascot("barbearia")).toBe("topete");
    expect(loginMascot("salao")).toBe("bolha");
    expect(loginMascot(undefined)).toBe("bolha");
    expect(loginMascot("qualquer")).toBe("bolha");
  });

  it("salão com barbeiro entre os segmentos conta como barbearia", () => {
    expect(segmentOf(["colorista", "barbeiro"])).toBe("barbearia");
    expect(segmentOf(["nail_designer"])).toBe("salao");
    expect(segmentOf(null)).toBe("salao");
  });

  it("o cookie vale para o site e o app em bubbly.app.br; fora dele, só no host", () => {
    expect(segCookieDomain("app.bubbly.app.br")).toBe(".bubbly.app.br");
    expect(segCookieDomain("bubbly.app.br:443")).toBe(".bubbly.app.br");
    expect(segCookieDomain("localhost:3000")).toBeUndefined();
    expect(segCookieDomain("evilbubbly.app.br")).toBeUndefined();
  });

  it("só aceita os dois valores", () => {
    expect(isDeviceSegment("barbearia")).toBe(true);
    expect(isDeviceSegment("salao")).toBe(true);
    expect(isDeviceSegment("x")).toBe(false);
  });
});
