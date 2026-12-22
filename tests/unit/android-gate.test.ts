import { describe, expect, it } from "vitest";
import { shouldOfferStore, showLoginBadge } from "@/features/install/android-gate";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36";

describe("shouldOfferStore (a login mostra a tela da Play Store?)", () => {
  const base = { userAgent: ANDROID, params: {}, hasInvite: false };
  it("Android no navegador vê a loja", () => expect(shouldOfferStore(base)).toBe(true));
  it("navegador do Instagram no Android também", () =>
    expect(shouldOfferStore({ ...base, userAgent: `${ANDROID} Instagram 300.0` })).toBe(true));
  it.each([IPHONE, WINDOWS, `${ANDROID} BubblyApp/0.1`, ""])("não aparece em %s", (userAgent) =>
    expect(shouldOfferStore({ ...base, userAgent })).toBe(false),
  );
  it("quem veio de convite segue no navegador", () =>
    expect(shouldOfferStore({ ...base, hasInvite: true })).toBe(false));
  it.each(["error", "confirmado", "esqueci"])("?%s abre o formulário", (k) =>
    expect(shouldOfferStore({ ...base, params: { [k]: "1" } })).toBe(false),
  );
  it.each(["criar", "plano", "seg", "sessao"])("?%s ainda oferece a loja", (k) =>
    expect(shouldOfferStore({ ...base, params: { [k]: "1" } })).toBe(true),
  );
});

describe("showLoginBadge (selo no fim da login)", () => {
  it.each([ANDROID, WINDOWS, `${ANDROID} Instagram 300.0`])("aparece em %s", (userAgent) =>
    expect(showLoginBadge(userAgent)).toBe(true),
  );
  it.each([IPHONE, `${ANDROID} BubblyApp/0.1`])("não aparece em %s", (userAgent) =>
    expect(showLoginBadge(userAgent)).toBe(false),
  );
});
