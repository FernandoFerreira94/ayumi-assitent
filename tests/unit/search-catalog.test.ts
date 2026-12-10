import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOG, POPULAR_IDS } from "@/features/search/catalog";

const APP = join(process.cwd(), "src/app/(app)");

describe("catálogo da busca", () => {
  it("ids únicos", () => {
    const ids = CATALOG.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("todo item tem título, subtítulo e caminho", () => {
    for (const i of CATALOG) {
      expect(i.title.trim(), i.id).not.toBe("");
      expect(i.subtitle.trim(), i.id).not.toBe("");
      expect(i.path.trim(), i.id).not.toBe("");
    }
  });

  it("todo href aponta para uma página que existe", () => {
    for (const i of CATALOG) {
      if (!("href" in i.target)) continue;
      const route = i.target.href.split(/[?#]/)[0]!;
      expect(route.startsWith("/"), i.id).toBe(true);
      expect(existsSync(join(APP, route, "page.tsx")), `${i.id} → ${route}`).toBe(true);
    }
  });

  it("os mais usados existem", () => {
    const ids = new Set(CATALOG.map((i) => i.id));
    for (const id of POPULAR_IDS) expect(ids.has(id), id).toBe(true);
  });
});
