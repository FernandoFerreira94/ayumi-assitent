// @vitest-environment node
// Liga o guia da IA de suporte às telas do app e à busca interna: tela nova sem ficha reprova aqui.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOG } from "@/features/search/catalog";
import { GUIA, indiceGuia } from "@/features/suporte-ia/guia";
import { SEM_FICHA } from "@/features/suporte-ia/guia/sem-ficha";
import { canOpenPath } from "@/features/team/access";

const RAIZ = process.cwd();
const APP = join(RAIZ, "src/app");
const APP_AUTENTICADO = join(APP, "(app)");

/** Rotas do app autenticado: toda pasta com page.tsx, como "/ajustes/whatsapp". */
function rotasDoApp(pasta = APP_AUTENTICADO): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((e) => {
    const caminho = join(pasta, e.name);
    if (e.isDirectory()) return rotasDoApp(caminho);
    return e.name === "page.tsx" ? [`/${pasta.slice(APP_AUTENTICADO.length + 1).replaceAll("\\", "/")}`] : [];
  });
}

const rotas = rotasDoApp();
const paginaExiste = (rota: string) => existsSync(join(APP_AUTENTICADO, rota, "page.tsx")) || existsSync(join(APP, rota, "page.tsx"));
const rotaDoLink = (link: string) => link.split(/[?#]/)[0]!;
const cobertas = new Set(GUIA.flatMap((f) => [...f.telas, ...f.busca]));
const textoDe = (f: (typeof GUIA)[number]) =>
  [f.titulo, f.resumo, ...f.passos, ...(f.duvidas ?? []).flatMap((d) => [d.p, d.r]), f.naoFaz ?? ""].join("\n");

describe("guia de suporte: cobertura", () => {
  it("toda tela do app está numa ficha ou em SEM_FICHA", () => {
    expect(rotas.filter((r) => !cobertas.has(r) && !(r in SEM_FICHA)), "tela sem ficha: escreva a ficha ou explique em sem-ficha.ts").toEqual([]);
  });

  it("nenhum motivo de SEM_FICHA é pendente", () => {
    const pendentes = Object.entries(SEM_FICHA).filter(([, m]) => /pendente/i.test(m)).map(([k]) => k);
    expect(pendentes, "troque o motivo pendente por um motivo real").toEqual([]);
  });

  it("todo item da busca interna está numa ficha ou em SEM_FICHA", () => {
    expect(CATALOG.map((i) => i.id).filter((id) => !cobertas.has(id) && !(id in SEM_FICHA)), "item da busca sem ficha").toEqual([]);
  });

  it("SEM_FICHA não lista o que já tem ficha, nem o que não existe, e sempre diz o motivo", () => {
    const catalogo = new Set(CATALOG.map((i) => i.id));
    for (const [chave, motivo] of Object.entries(SEM_FICHA)) {
      expect(cobertas.has(chave), `${chave} já tem ficha: tire de SEM_FICHA`).toBe(false);
      expect(chave.startsWith("/") ? rotas.includes(chave) : catalogo.has(chave), `${chave} não existe mais`).toBe(true);
      expect(motivo.trim(), chave).not.toBe("");
    }
  });

  it("telas e itens da busca citados pelas fichas existem", () => {
    const catalogo = new Set(CATALOG.map((i) => i.id));
    for (const f of GUIA) {
      for (const t of f.telas) expect(paginaExiste(t), `${f.id}: tela ${t}`).toBe(true);
      for (const b of f.busca) expect(catalogo.has(b), `${f.id}: item da busca ${b}`).toBe(true);
    }
  });

  it("o link da ficha abre uma tela que existe e que o público da ficha consegue abrir", () => {
    for (const f of GUIA) {
      if (!f.link) continue;
      const rota = rotaDoLink(f.link);
      expect(paginaExiste(rota), `${f.id}: ${f.link}`).toBe(true);
      expect(canOpenPath("owner", rota), `${f.id}: a dona não abre ${rota}`).toBe(true);
      // Profissional da equipe é quem recebe ficha "todos": o link não pode cair numa tela que ela não vê
      if (f.quem === "todos") expect(canOpenPath("professional", rota), `${f.id}: a profissional não abre ${rota}`).toBe(true);
    }
  });
});

describe("guia de suporte: formato e texto", () => {
  it("ids únicos, em kebab-case", () => {
    const ids = GUIA.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("tamanhos: título, resumo, passos, dúvidas e ficha inteira", () => {
    for (const f of GUIA) {
      expect(f.titulo.length, `${f.id}: título`).toBeLessThanOrEqual(60);
      expect(f.resumo.length, `${f.id}: resumo`).toBeLessThanOrEqual(110);
      expect(f.passos.length, `${f.id}: passos`).toBeGreaterThan(0);
      expect(f.passos.length, `${f.id}: passos`).toBeLessThanOrEqual(7);
      expect((f.duvidas ?? []).length, `${f.id}: dúvidas`).toBeLessThanOrEqual(6);
      expect(textoDe(f).length, `${f.id}: ficha inteira`).toBeLessThanOrEqual(2500);
    }
  });

  it("o índice cabe no prompt", () => {
    expect(indiceGuia().length).toBeLessThanOrEqual(8000);
  });

  it("o texto não tem preço, nome de pessoa, mascote, fornecedor interno nem travessão", () => {
    for (const f of GUIA) {
      expect(textoDe(f), f.id).not.toMatch(/R\$|\bbolha\b|fernando|evolution|railway|anthropic|supabase|[—–]/i);
    }
  });

  it("a fonte existe em docs/modulos", () => {
    for (const f of GUIA) expect(existsSync(join(RAIZ, "docs/modulos", f.fonte)), `${f.id}: ${f.fonte}`).toBe(true);
  });
});
