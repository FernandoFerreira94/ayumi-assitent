import { describe, expect, it } from "vitest";
import { ok } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";

describe("orOffline", () => {
  it("passa a resposta e troca a queda de rede por NETWORK", async () => {
    expect(await orOffline(Promise.resolve(ok(1)))).toEqual({ ok: true, data: 1 });
    expect(await orOffline(Promise.reject(new TypeError("Failed to fetch")))).toMatchObject({ ok: false, code: "NETWORK" });
  });

  it("deixa o redirecionamento do Next passar", async () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/login;307;" });
    await expect(orOffline(Promise.reject(redirect))).rejects.toBe(redirect);
  });
});
