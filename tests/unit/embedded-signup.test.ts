// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadMetaSdk, openEmbeddedSignup } from "@/features/whatsapp/embedded-signup";

const cfg = { appId: "app-1", configId: "cfg-1", solutionId: null, graphVersion: "v99.0" };
type LoginCb = (r: { authResponse?: { code?: string } | null }) => void;
let login: ReturnType<typeof vi.fn>;
let reply: LoginCb;

beforeEach(() => {
  vi.useFakeTimers();
  login = vi.fn((cb: LoginCb) => (reply = cb));
  window.FB = { init: vi.fn(), login: login as never };
});
afterEach(() => {
  vi.useRealTimers();
  delete window.FB;
});

const finish = (data: unknown, origin = "https://www.facebook.com") =>
  window.dispatchEvent(new MessageEvent("message", { origin, data: typeof data === "string" ? data : JSON.stringify(data) }));
const event = (name: string) => ({ type: "WA_EMBEDDED_SIGNUP", event: name, data: { waba_id: "111", phone_number_id: "222" } });
const code = () => reply({ authResponse: { code: "abc" } });
const expected = { code: "abc", wabaId: "111", phoneNumberId: "222" };

describe("openEmbeddedSignup", () => {
  it("abre a janela no mesmo clique, com o fluxo de quem já usa o app", () => {
    void openEmbeddedSignup({ ...cfg, solutionId: "sol-1" });
    expect(login).toHaveBeenCalledWith(expect.any(Function), {
      config_id: "cfg-1",
      response_type: "code",
      override_default_response_type: true,
      extras: { setup: { solutionID: "sol-1" }, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
    });
  });

  it.each(["FINISH", "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING"])("%s: code antes do evento e evento antes do code", async (name) => {
    const a = openEmbeddedSignup(cfg);
    code();
    finish(event(name));
    expect(await a).toEqual(expected);
    const b = openEmbeddedSignup(cfg);
    finish(event(name));
    code();
    expect(await b).toEqual(expected);
  });

  it.each(["CANCEL", "ERROR"])("%s: não terminou", async (name) => {
    const p = openEmbeddedSignup(cfg);
    finish(event(name));
    expect(await p).toBeNull();
  });

  it("janela fechada sem code: não terminou", async () => {
    const p = openEmbeddedSignup(cfg);
    reply({ authResponse: null });
    expect(await p).toBeNull();
  });

  it("um sem o outro em 5 segundos: não terminou", async () => {
    const p = openEmbeddedSignup(cfg);
    code();
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toBeNull();
  });

  it("ignora origem que não é o Facebook e JSON inválido", async () => {
    const p = openEmbeddedSignup(cfg);
    finish(event("FINISH"), "https://evilfacebook.com");
    finish(event("FINISH"), "http://www.facebook.com");
    finish("{não é json");
    code();
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toBeNull();
  });

  it("para de escutar ao terminar", async () => {
    const remove = vi.spyOn(window, "removeEventListener");
    const p = openEmbeddedSignup(cfg);
    finish(event("CANCEL"));
    await p;
    expect(remove).toHaveBeenCalledWith("message", expect.any(Function));
  });

  it("SDK não carregado: não terminou", async () => {
    delete window.FB;
    expect(await openEmbeddedSignup(cfg)).toBeNull();
  });
});

describe("loadMetaSdk", () => {
  it("inclui o script uma vez e inicia com o app", async () => {
    delete window.FB;
    const a = loadMetaSdk(cfg);
    const b = loadMetaSdk(cfg);
    const scripts = document.querySelectorAll('script[src^="https://connect.facebook.net/"]');
    expect(scripts).toHaveLength(1);
    const init = vi.fn();
    window.FB = { init, login: login as never };
    window.fbAsyncInit!();
    await Promise.all([a, b]);
    expect(init).toHaveBeenCalledWith({ appId: "app-1", autoLogAppEvents: false, xfbml: false, version: "v99.0" });
  });
});
