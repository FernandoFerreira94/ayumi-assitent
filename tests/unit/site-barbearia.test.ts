import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync("site/public/barbearia.html", "utf8");
const doc = new DOMParser().parseFromString(html, "text/html");

describe("/barbearia", () => {
  it("as novas entram antes dos três passos e nada sai", () => {
    const ids = [...doc.querySelectorAll("main > section[id]")].map((s) => s.id);
    const i = ids.indexOf("cena");
    expect(ids.slice(i, i + 4)).toEqual(["cena", "sexta", "caderno", "passos"]);
    expect(ids).toEqual(expect.arrayContaining(["hero", "passos", "recursos", "reels", "planos", "duvidas", "fim"]));
  });
  it("o topo e os mascotes de hoje continuam", () => {
    expect(doc.querySelector("h1")!.textContent).toBe("Cadeira cheia. Agenda sem furo.");
    expect(doc.querySelectorAll("h1").length).toBe(1);
    for (const m of ["barba", "topete", "bone", "gorila", "topete2", "bone2"]) expect(html).toContain(`<!--mascot:${m}-->`);
  });
  it("o dia tem o nome certo e o Topete junto", () => {
    expect(doc.querySelector("#sexta h2")!.textContent).toBe("Uma sexta de cadeira cheia");
    expect(doc.querySelector('#sexta [data-r3="topete"] svg')).not.toBeNull();
  });
  it("a cena tem o título do plano e as seções novas não repetem Testar grátis", () => {
    expect(doc.querySelector("#cena h2")!.textContent).toBe("Dia normal ou sexta à noite, a cadeira não para.");
    for (const id of ["cena", "sexta", "caderno"]) expect(doc.getElementById(id)!.textContent).not.toContain("Testar grátis");
  });
  it("ids não se repetem e só há um selo da Play", () => {
    const ids = [...doc.querySelectorAll("[id]")].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(doc.querySelectorAll("a.play").length).toBe(1);
  });
});
