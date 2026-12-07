import { describe, expect, it } from "vitest";
import { birthdayOn, parseBirthday } from "@/features/clients/birthday";
import { clientInput } from "@/features/clients/schema";

describe("parseBirthday", () => {
  it("aceita dd/mm", () => expect(parseBirthday("05/03")).toEqual({ day: 5, month: 3 }));
  it("aceita 29/02", () => expect(parseBirthday("29/02")).toEqual({ day: 29, month: 2 }));
  it("vazio = undefined", () => {
    expect(parseBirthday("")).toBeUndefined();
    expect(parseBirthday("  ")).toBeUndefined();
  });
  it("inválido = null", () => {
    expect(parseBirthday("31/02")).toBeNull();
    expect(parseBirthday("32/01")).toBeNull();
    expect(parseBirthday("10/13")).toBeNull();
    expect(parseBirthday("00/05")).toBeNull();
    expect(parseBirthday("lixo")).toBeNull();
  });
});

describe("birthdayOn", () => {
  const leap = { day: 29, month: 2 };
  it("29/02 vale em 28/02 de ano não bissexto", () => expect(birthdayOn(leap, "2027-02-28")).toBe(true));
  it("29/02 não vale em 28/02 de ano bissexto", () => expect(birthdayOn(leap, "2028-02-28")).toBe(false));
  it("29/02 vale em 29/02 de ano bissexto", () => expect(birthdayOn(leap, "2028-02-29")).toBe(true));
  it("data comum", () => {
    expect(birthdayOn({ day: 5, month: 3 }, "2027-03-05")).toBe(true);
    expect(birthdayOn({ day: 5, month: 3 }, "2027-03-06")).toBe(false);
  });
});

describe("clientInput.birthday", () => {
  const base = { name: "Ana Souza" };
  it("converte dd/mm", () => {
    const r = clientInput.safeParse({ ...base, birthday: "05/03" });
    expect(r.success && r.data.birthday).toEqual({ day: 5, month: 3 });
  });
  it("vazio ou ausente = sem aniversário", () => {
    const a = clientInput.safeParse({ ...base, birthday: "" });
    const b = clientInput.safeParse(base);
    expect(a.success && a.data.birthday).toBeUndefined();
    expect(b.success && b.data.birthday).toBeUndefined();
  });
  it("inválido = Data inválida", () => {
    const r = clientInput.safeParse({ ...base, birthday: "31/02" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]).toMatchObject({ path: ["birthday"], message: "Data inválida" });
  });
});
