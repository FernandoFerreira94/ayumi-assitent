import { describe, expect, it } from "vitest";
import { APP_STORE_LIVE, APP_STORE_URL, storeFor } from "@/features/install/store";
import { loginBadges, storeToOffer } from "@/features/install/store-gate";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36";

describe("a chave da App Store", () => {
  it("está desligada e aponta para a loja", () => {
    expect(APP_STORE_LIVE).toBe(false);
    expect(APP_STORE_URL).toBe("https://apps.apple.com/br/app/id6851317208");
  });
  it.each([true, false])("Android é Google com a chave em %s", (live) => expect(storeFor("android", live)).toBe("google"));
  it("iPhone só é Apple com a chave ligada", () => {
    expect(storeFor("ios", true)).toBe("apple");
    expect(storeFor("ios", false)).toBeNull();
  });
  it("computador não tem loja própria", () => expect(storeFor("other", true)).toBeNull());
});

describe("storeToOffer (a login mostra a tela da loja?)", () => {
  const base = { userAgent: ANDROID, params: {}, hasInvite: false };
  const iphone = { ...base, userAgent: IPHONE, live: true };
  it.each([true, false])("Android no navegador vê a loja (chave em %s)", (live) =>
    expect(storeToOffer({ ...base, live })).toBe("google"),
  );
  it("navegador do Instagram no Android também", () =>
    expect(storeToOffer({ ...base, userAgent: `${ANDROID} Instagram 300.0` })).toBe("google"));
  it.each([IPHONE, WINDOWS, `${ANDROID} BubblyApp/0.1`, ""])("não aparece em %s", (userAgent) =>
    expect(storeToOffer({ ...base, userAgent })).toBeNull(),
  );
  it.each([IPHONE, `${IPHONE} Instagram 300.0`])("chave ligada, vê a App Store: %s", (userAgent) =>
    expect(storeToOffer({ ...iphone, userAgent })).toBe("apple"),
  );
  it.each([`${IPHONE} BubblyApp/0.1`, WINDOWS])("chave ligada, não aparece em %s", (userAgent) =>
    expect(storeToOffer({ ...iphone, userAgent })).toBeNull(),
  );
  it("quem veio de convite segue no navegador", () => {
    expect(storeToOffer({ ...base, hasInvite: true })).toBeNull();
    expect(storeToOffer({ ...iphone, hasInvite: true })).toBeNull();
  });
  it.each(["error", "confirmado", "esqueci"])("?%s abre o formulário", (k) => {
    expect(storeToOffer({ ...base, params: { [k]: "1" } })).toBeNull();
    expect(storeToOffer({ ...iphone, params: { [k]: "1" } })).toBeNull();
  });
  it.each(["criar", "plano", "seg", "sessao"])("?%s ainda oferece a loja", (k) =>
    expect(storeToOffer({ ...base, params: { [k]: "1" } })).toBe("google"),
  );
});

describe("loginBadges (selos no fim da login)", () => {
  it.each([
    [IPHONE, ["apple"], []],
    [WINDOWS, ["apple", "google"], ["google"]],
    [ANDROID, ["google"], ["google"]],
    [`${ANDROID} Instagram 300.0`, ["google"], ["google"]],
    [`${ANDROID} BubblyApp/0.1`, [], []],
    [`${IPHONE} BubblyApp/0.1`, [], []],
  ])("%s", (userAgent, on, off) => {
    expect(loginBadges(userAgent, true)).toEqual(on);
    expect(loginBadges(userAgent, false)).toEqual(off);
  });
});
