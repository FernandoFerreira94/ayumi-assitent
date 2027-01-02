import { readdirSync, readFileSync } from "node:fs";
import { createTranslator } from "use-intl/core";
import { describe, expect, it } from "vitest";
import { LOCALES } from "@/i18n/locales";
import { translatorFor } from "@/i18n/translator";

type Tree = { [k: string]: string | Tree };

const flat = (t: Tree, prefix = ""): [string, string][] =>
  Object.entries(t).flatMap(([k, v]) => (typeof v === "string" ? [[prefix + k, v]] : flat(v, `${prefix}${k}.`)));
const load = (locale: string, file: string) => JSON.parse(readFileSync(`messages/${locale}/${file}`, "utf8")) as Tree;
const vars = (text: string) => [...new Set([...text.matchAll(/\{\s*(\w+)/g)].map((m) => m[1]!))].sort();
const modules = readdirSync("messages/pt-BR").filter((f) => f.endsWith(".json"));

describe("mensagens", () => {
  it.each(LOCALES)("%s tem os mesmos módulos e o índice exporta todos", (locale) => {
    const files = readdirSync(`messages/${locale}`).filter((f) => f.endsWith(".json"));
    expect(files.sort()).toEqual([...modules].sort());
    const index = readFileSync(`messages/${locale}/index.ts`, "utf8");
    for (const f of modules) expect(index).toContain(`./${f}`);
  });

  it.each(LOCALES)("%s tem as mesmas chaves e variáveis de pt-BR, sem texto vazio e com ICU válido", (locale) => {
    for (const file of modules) {
      const base = new Map(flat(load("pt-BR", file)));
      const other = new Map(flat(load(locale, file)));
      expect([...other.keys()].sort(), file).toEqual([...base.keys()].sort());
      for (const [key, text] of other) {
        expect(text.trim(), `${file} ${key}`).not.toBe("");
        expect(vars(text), `${file} ${key}`).toEqual(vars(base.get(key)!));
        const errors: string[] = [];
        const t = createTranslator({ locale, messages: { m: text }, onError: (e) => errors.push(e.message) });
        // `markup` aceita os trechos marcados (<b>, <email>) que as telas montam com `t.rich`
        const tags = [...text.matchAll(/<(\w+)>/g)].map((m) => [m[1]!, (c: string) => c] as const);
        const values = Object.fromEntries([...vars(text).map((v) => [v, 1] as const), ...tags]);
        (t.markup as (k: string, v: object) => string)("m", values);
        expect(errors, `${file} ${key}`).toEqual([]);
      }
    }
  });

  it("o tradutor sem React atende ao worker", () => {
    expect(translatorFor("es")("comum.continuar")).toBe("Continuar");
    expect(translatorFor("en")("comum.continuar")).toBe("Continue");
  });
});
