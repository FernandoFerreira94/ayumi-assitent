import { describe, expect, it } from "vitest";
import { diffGoogle, type LocalClient } from "@/features/contacts/google-sync-rules";

const P1 = "+5511911112222";
const P2 = "+5511922223333";
const P3 = "+5511933334444";

const linked = (over: Partial<LocalClient> = {}): LocalClient => ({
  id: "c1",
  name: "Maria S.",
  phone: P1,
  googleId: "people/1",
  googleName: "Maria S.",
  googlePhone: P1,
  ...over,
});

describe("diffGoogle: cliente vinculada", () => {
  it("nome mudou no Google e o Bubbly não mexeu: atualiza sozinho", () => {
    const r = diffGoogle([linked()], [{ id: "people/1", name: "Maria Silva", phones: [P1] }]);
    expect(r.patches).toEqual([{ clientId: "c1", set: { name: "Maria Silva", googleName: "Maria Silva" } }]);
    expect(r.warnings).toEqual([]);
    expect(r.autoUpdated).toBe(1);
  });

  it("nome editado no Bubbly: só avisa", () => {
    const r = diffGoogle([linked({ name: "Maria do Salão" })], [{ id: "people/1", name: "Maria Silva", phones: [P1] }]);
    expect(r.patches).toEqual([]);
    expect(r.warnings).toEqual([
      { clientId: "c1", client: "Maria do Salão", googleId: "people/1", name: { from: "Maria do Salão", to: "Maria Silva" }, phone: null },
    ]);
    expect(r.autoUpdated).toBe(0);
  });

  it("Bubbly já tem o nome novo: só grava o último visto, sem aviso", () => {
    const r = diffGoogle([linked({ name: "Maria Silva" })], [{ id: "people/1", name: "Maria Silva", phones: [P1] }]);
    expect(r.patches).toEqual([{ clientId: "c1", set: { googleName: "Maria Silva" } }]);
    expect(r.warnings).toEqual([]);
    expect(r.autoUpdated).toBe(0);
  });

  it("nada mudou no Google (mesmo com edição no Bubbly): nada", () => {
    const r = diffGoogle([linked({ name: "Outra" })], [{ id: "people/1", name: "Maria S.", phones: [P1] }]);
    expect(r).toEqual({ patches: [], warnings: [], autoUpdated: 0 });
  });

  it("telefone trocado no Google e o Bubbly não mexeu: atualiza sozinho", () => {
    const r = diffGoogle([linked()], [{ id: "people/1", name: "Maria S.", phones: [P2] }]);
    expect(r.patches).toEqual([{ clientId: "c1", set: { phone: P2, googlePhone: P2 } }]);
    expect(r.autoUpdated).toBe(1);
  });

  it("telefone editado no Bubbly: avisa", () => {
    const r = diffGoogle([linked({ phone: P3 })], [{ id: "people/1", name: "Maria S.", phones: [P2] }]);
    expect(r.warnings).toEqual([{ clientId: "c1", client: "Maria S.", googleId: "people/1", name: null, phone: { from: P3, to: P2 } }]);
  });

  it("telefone novo já é de outra cliente: não troca nem avisa", () => {
    const other: LocalClient = { id: "c2", name: "Bia", phone: P2, googleId: null, googleName: null, googlePhone: null };
    const r = diffGoogle([linked(), other], [{ id: "people/1", name: "Maria S.", phones: [P2] }]);
    expect(r).toEqual({ patches: [], warnings: [], autoUpdated: 0 });
  });

  it("contato com vários telefones, um igual ao da cliente: telefone fica", () => {
    const r = diffGoogle([linked()], [{ id: "people/1", name: "Maria S.", phones: [P2, P1] }]);
    expect(r).toEqual({ patches: [], warnings: [], autoUpdated: 0 });
  });

  it("contato apagado no Google: nada", () => {
    expect(diffGoogle([linked()], [])).toEqual({ patches: [], warnings: [], autoUpdated: 0 });
  });
});

describe("diffGoogle: cliente antiga sem vínculo", () => {
  const legacy = (over: Partial<LocalClient> = {}): LocalClient => ({
    id: "c1",
    name: "Maria S.",
    phone: P1,
    googleId: null,
    googleName: null,
    googlePhone: null,
    ...over,
  });

  it("mesmo nome: liga em silêncio", () => {
    const r = diffGoogle([legacy()], [{ id: "people/1", name: "Maria S.", phones: [P1] }]);
    expect(r.patches).toEqual([
      { clientId: "c1", set: { googleId: "people/1", googlePhone: P1, googleName: "Maria S." } },
    ]);
    expect(r.warnings).toEqual([]);
  });

  it("nome diferente: liga e avisa", () => {
    const r = diffGoogle([legacy()], [{ id: "people/1", name: "Maria Silva", phones: [P1] }]);
    expect(r.patches).toEqual([{ clientId: "c1", set: { googleId: "people/1", googlePhone: P1 } }]);
    expect(r.warnings).toEqual([
      { clientId: "c1", client: "Maria S.", googleId: "people/1", name: { from: "Maria S.", to: "Maria Silva" }, phone: null },
    ]);
    expect(r.autoUpdated).toBe(0);
  });

  it("contato já ligado a outra cliente não liga de novo", () => {
    const owner = linked({ id: "c0", phone: P2, googlePhone: P2 });
    const r = diffGoogle([owner, legacy()], [{ id: "people/1", name: "Maria S.", phones: [P2, P1] }]);
    expect(r.patches).toEqual([]);
  });

  it("sem telefone ou sem contato com o telefone: nada", () => {
    const r = diffGoogle([legacy({ phone: null }), legacy({ id: "c2", phone: P3 })], [
      { id: "people/1", name: "X", phones: [P1] },
    ]);
    expect(r).toEqual({ patches: [], warnings: [], autoUpdated: 0 });
  });
});

describe("fetchGooglePeople", () => {
  it("devolve id, nome limpo e telefones em E.164 sem repetir; ignora sem id ou sem nome", async () => {
    const { fetchGooglePeople } = await import("@/features/contacts/google");
    const f = (async (url: URL) => {
      expect(url.searchParams.get("personFields")).toBe("names,phoneNumbers");
      return new Response(
        JSON.stringify({
          connections: [
            {
              resourceName: "people/1",
              names: [{ displayName: "  Maria   Silva " }],
              phoneNumbers: [{ value: "(11) 91111-2222" }, { value: "+55 11 91111-2222" }, { value: "123" }],
            },
            { names: [{ displayName: "Sem Id" }], phoneNumbers: [{ value: "11 92222-3333" }] },
            { resourceName: "people/3", names: [{ displayName: "" }] },
          ],
        }),
      );
    }) as unknown as typeof fetch;
    expect(await fetchGooglePeople("tok", f)).toEqual([{ id: "people/1", name: "Maria Silva", phones: [P1] }]);
  });
});
